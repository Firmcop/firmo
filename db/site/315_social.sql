-- Social posting: drafts made in admin (or automatically when a project is published), approved by staff,
-- then published by the social-publish edge function: Facebook and Instagram directly through Meta,
-- TikTok, LinkedIn and Pinterest through Buffer. Nothing is sent until someone approves it.

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,                                  -- internal name in the queue
  source_kind text check (source_kind in ('project', 'design', 'blog', 'manual')) default 'manual',
  source_slug text,
  link_path text,                                        -- page on the site the post points to, e.g. /projects/x
  media text[] not null default '{}',                    -- image URLs, first one leads
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected', 'done', 'partial', 'failed')),
  scheduled_at timestamptz,
  notes text,
  created_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  channel text not null check (channel in ('facebook', 'instagram', 'tiktok', 'linkedin', 'pinterest')),
  caption text not null default '',
  status text not null default 'draft' check (status in ('draft', 'queued', 'sending', 'handed_off', 'published', 'failed', 'skipped')),
  external_id text,                                      -- Meta post id or Buffer post id
  external_url text,
  error text,
  attempts int not null default 0,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (post_id, channel)
);
create index if not exists social_targets_due_idx on public.social_targets(status) where status in ('queued', 'handed_off', 'sending');
create index if not exists social_posts_sched_idx on public.social_posts(status, scheduled_at);

alter table public.social_posts enable row level security;
alter table public.social_targets enable row level security;
drop policy if exists "staff manage social posts" on public.social_posts;
create policy "staff manage social posts" on public.social_posts for all using (ds_is_staff()) with check (ds_is_staff());
drop policy if exists "staff manage social targets" on public.social_targets;
create policy "staff manage social targets" on public.social_targets for all using (ds_is_staff()) with check (ds_is_staff());

create or replace function public.social_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists social_posts_touch on public.social_posts;
create trigger social_posts_touch before update on public.social_posts for each row execute function public.social_touch();
drop trigger if exists social_targets_touch on public.social_targets;
create trigger social_targets_touch before update on public.social_targets for each row execute function public.social_touch();

-- wake the publisher (used after approval and by the 5-minute schedule)
create or replace function public.social_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'media_optimize_secret';
  if secret is null then return; end if;
  perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/social-publish',
    body := jsonb_build_object('action', 'dispatch'),
    headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', secret), timeout_milliseconds := 60000);
end $$;
revoke all on function public.social_kick() from public, anon, authenticated;

-- approve: lock the captions, queue every channel that has one, hand off to the publisher
create or replace function public.social_approve(_post uuid, _at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.social_posts; n int;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can approve posts'; end if;
  select * into p from public.social_posts where id = _post for update;
  if not found then raise exception 'That post is gone'; end if;
  if p.status in ('done') then raise exception 'This post has already been published'; end if;
  update public.social_targets set status = 'skipped' where post_id = _post and status = 'draft' and trim(caption) = '';
  update public.social_targets set status = 'queued', error = null where post_id = _post and status in ('draft', 'failed') and trim(caption) <> '';
  get diagnostics n = row_count;
  if n = 0 and not exists (select 1 from public.social_targets where post_id = _post and status in ('queued', 'handed_off', 'published')) then
    raise exception 'Write a caption for at least one channel first';
  end if;
  update public.social_posts set status = 'approved', scheduled_at = coalesce(_at, scheduled_at, now()), approved_by = auth.uid(), approved_at = now() where id = _post;
  perform public.social_kick();
  return jsonb_build_object('queued', n);
end $$;
revoke all on function public.social_approve(uuid, timestamptz) from public, anon;
grant execute on function public.social_approve(uuid, timestamptz) to authenticated;

-- take back an approval before it goes out (channels already handed to Buffer or published are not touched)
create or replace function public.social_unapprove(_post uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can change posts'; end if;
  update public.social_targets set status = 'draft' where post_id = _post and status = 'queued';
  get diagnostics n = row_count;
  update public.social_posts set status = 'draft', approved_by = null, approved_at = null
    where id = _post and not exists (select 1 from public.social_targets where post_id = _post and status in ('handed_off', 'published', 'sending'));
  return jsonb_build_object('returned', n);
end $$;
revoke all on function public.social_unapprove(uuid) from public, anon;
grant execute on function public.social_unapprove(uuid) to authenticated;

-- a project going live becomes a draft post (photos and link filled in; captions are written in admin)
create or replace function public.social_draft_from_work() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.published and (tg_op = 'INSERT' or not coalesce(old.published, false))
     and not exists (select 1 from public.social_posts where source_kind = 'project' and source_slug = new.slug) then
    with p as (
      insert into public.social_posts(title, source_kind, source_slug, link_path, media, created_by)
      values ('Project: ' || new.title, 'project', new.slug, '/projects/' || new.slug, coalesce((new.images)[1:4], '{}'), null)
      returning id)
    insert into public.social_targets(post_id, channel) select p.id, c from p, unnest(array['facebook', 'instagram', 'tiktok', 'linkedin', 'pinterest']) c;
  end if;
  return new;
end $$;
drop trigger if exists works_social_draft on public.works;
create trigger works_social_draft after insert or update of published on public.works for each row execute function public.social_draft_from_work();

-- every 5 minutes: only wake the publisher when something is due or waiting on Buffer
create extension if not exists pg_cron;
create or replace function public.social_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.social_targets t join public.social_posts p on p.id = t.post_id
             where (t.status = 'queued' and (t.channel in ('tiktok', 'linkedin', 'pinterest') or coalesce(p.scheduled_at, now()) <= now() + interval '2 minutes'))
                or (t.status = 'handed_off' and t.updated_at < now() - interval '4 minutes')
                or (t.status = 'sending' and t.updated_at < now() - interval '15 minutes')) then
    perform public.social_kick();
  end if;
end $$;
revoke all on function public.social_tick() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'social-publish';
select cron.schedule('social-publish', '*/5 * * * *', 'select public.social_tick()');
