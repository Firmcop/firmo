-- 321: newsletter. Builds on the existing newsletter_subscribers table (email, active, source) and Admin › Subscribers.
-- Visitors sign up in the site footer; staff write and send issues from Admin › Subscribers › Send a newsletter.
-- Each issue is queued per subscriber through the email outbox (marketing, so unsubscribed addresses are skipped).
alter table public.newsletter_subscribers add column if not exists name text;
alter table public.newsletter_subscribers add column if not exists unsubscribed_at timestamptz;

create table if not exists public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(subject) between 1 and 200),
  body text not null check (length(body) between 1 and 20000),
  link_url text, link_label text,
  recipients int not null default 0,
  sent_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.newsletter_issues enable row level security;
drop policy if exists "staff read newsletter_issues" on public.newsletter_issues;
create policy "staff read newsletter_issues" on public.newsletter_issues for select to authenticated using (public.ds_is_staff());

drop function if exists public.site_newsletter_subscribe(text, text, text);
-- the site's sign-up (FC.subscribe): saves the address and sends a welcome email
create or replace function public.site_subscribe(_email text, _source text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(_email, ''))); was boolean;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 254 then raise exception 'email: Please check the email address'; end if;
  if (select count(*) from newsletter_subscribers where created_at > now() - interval '10 minutes') > 30 then raise exception 'email: Please try again in a few minutes'; end if;
  select active into was from newsletter_subscribers where email = e;
  if was then return jsonb_build_object('ok', true, 'already', true); end if;
  insert into newsletter_subscribers(email, source, active) values (e, left(_source, 100), true)
    on conflict (email) do update set active = true, unsubscribed_at = null;
  delete from email_suppressed where email = e and reason = 'unsubscribe link';   -- signing up again means they want it
  perform email_queue('newsletter_welcome', e, '{}'::jsonb, 'newsletter', null, true);
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.site_subscribe(text, text) to anon, authenticated;

create or replace function public.site_email_unsubscribe(_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text;
begin
  select email into e from email_tokens where token = _token;
  if e is null then raise exception 'token: This unsubscribe link is not valid'; end if;
  insert into email_suppressed(email, reason) values (e, 'unsubscribe link') on conflict (email) do nothing;
  update newsletter_subscribers set active = false, unsubscribed_at = now() where email = e;
  return jsonb_build_object('email', regexp_replace(e, '^(.).*(@.*)$', '\1…\2'));
end $$;
grant execute on function public.site_email_unsubscribe(text) to anon, authenticated;

-- staff: send an issue to everyone subscribed (or to one address first, as a test)
create or replace function public.newsletter_send(_subject text, _body text, _link_url text default null, _link_label text default null, _test_to text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int := 0; iss uuid; d jsonb;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can send the newsletter'; end if;
  if coalesce(length(trim(_subject)), 0) = 0 or coalesce(length(trim(_body)), 0) = 0 then raise exception 'Write a subject and the message'; end if;
  d := jsonb_build_object('subject', trim(_subject), 'body', _body, 'link_url', nullif(trim(coalesce(_link_url, '')), ''), 'link_label', nullif(trim(coalesce(_link_label, '')), ''));
  if nullif(trim(coalesce(_test_to, '')), '') is not null then
    perform email_queue('newsletter', _test_to, d || '{"test":true}', 'newsletter test', null, false);
    return jsonb_build_object('test', true);
  end if;
  insert into newsletter_issues(subject, body, link_url, link_label) values (trim(_subject), _body, d->>'link_url', d->>'link_label') returning id into iss;
  insert into email_tokens(email) select email from newsletter_subscribers where active on conflict do nothing;
  insert into email_outbox(template, to_email, data, ref, marketing)
    select 'newsletter', s.email, d || jsonb_build_object('name', s.name), 'newsletter ' || to_char(now() at time zone 'Africa/Nairobi', 'YYYY-MM-DD'), true
    from newsletter_subscribers s where s.active and not exists (select 1 from email_suppressed x where x.email = s.email);
  get diagnostics n = row_count;
  update newsletter_issues set recipients = n where id = iss;
  perform email_kick();
  return jsonb_build_object('recipients', n);
end $$;
grant execute on function public.newsletter_send(text, text, text, text, text) to authenticated;

-- the old firmcop.com site's subscribers (imported once; no email is sent to them by the import)
insert into public.newsletter_subscribers(email, source, active, created_at) values
  ('firmcop@gmail.com', 'old firmcop.com site', true, '2026-04-26 19:58:23+00'), ('dennisraymond714@gmail.com', 'old firmcop.com site', true, '2026-04-26 19:57:47+00'),
  ('saxkonj@gmail.com', 'old firmcop.com site', true, '2026-08-15 13:24:45+00'), ('jacksondebbie32@gmail.com', 'old firmcop.com site', true, '2026-10-29 03:37:48+00')
on conflict (email) do nothing;
