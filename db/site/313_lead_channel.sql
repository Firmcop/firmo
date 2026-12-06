-- Where a lead came from: facebook, instagram, whatsapp, walk-in ...
-- Website forms fill it automatically from the link tags (utm_source) or the referring site;
-- staff pick it by hand when they log a DM, call or visit in admin.
alter table public.leads add column if not exists channel text;
alter table public.leads drop constraint if exists leads_channel_check;
alter table public.leads add constraint leads_channel_check check (channel is null or channel in
  ('website', 'facebook', 'instagram', 'tiktok', 'linkedin', 'youtube', 'whatsapp', 'google', 'phone', 'walk_in', 'referral', 'email', 'other'));
create index if not exists leads_channel_idx on public.leads(channel);

create or replace function public.lead_channel_guess(ctx jsonb, page text) returns text
language plpgsql immutable set search_path = public as $$
declare
  s text := lower(coalesce(ctx #>> '{utm,source}', ctx ->> 'utm_source', ''));
  r text := lower(coalesce(ctx ->> 'referrer', ''));
  x text := s || ' ' || r;
begin
  if x ~ '(^|[^a-z])(fb|facebook)|facebook\.com|fb\.(com|me)' then return 'facebook'; end if;
  if x ~ '(^|[^a-z])(ig|instagram)|instagram\.com' then return 'instagram'; end if;
  if x ~ 'tiktok' then return 'tiktok'; end if;
  if x ~ 'linkedin|lnkd\.in' then return 'linkedin'; end if;
  if x ~ 'youtube|youtu\.be' then return 'youtube'; end if;
  if x ~ 'whatsapp|wa\.me' then return 'whatsapp'; end if;
  if x ~ '(^|[^a-z])google' then return 'google'; end if;
  if s <> '' then return 'other'; end if;
  if page is not null then return 'website'; end if;
  return null;
end $$;

create or replace function public.leads_set_channel() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.channel is null then new.channel := public.lead_channel_guess(new.context, new.page); end if;
  -- keep visitor-supplied tags short
  if jsonb_typeof(new.context -> 'utm') = 'object' then
    new.context := jsonb_set(new.context, '{utm}', (select coalesce(jsonb_object_agg(k, left(v, 120)), '{}'::jsonb)
      from jsonb_each_text(new.context -> 'utm') as t(k, v) where k in ('source', 'medium', 'campaign', 'content', 'term')));
  end if;
  return new;
end $$;

drop trigger if exists leads_set_channel on public.leads;
create trigger leads_set_channel before insert on public.leads for each row execute function public.leads_set_channel();

update public.leads set channel = public.lead_channel_guess(context, page) where channel is null;

-- profile links shown in the site footer and on /links; empty until filled in admin > Settings
insert into public.site_settings(key, label, value) values
  ('social_facebook', 'Facebook page link', ''), ('social_instagram', 'Instagram profile link', ''),
  ('social_tiktok', 'TikTok profile link', ''), ('social_linkedin', 'LinkedIn page link', ''),
  ('social_youtube', 'YouTube channel link', ''), ('social_pinterest', 'Pinterest profile link', ''), ('google_business_url', 'Google Business Profile link', '')
on conflict (key) do nothing;
