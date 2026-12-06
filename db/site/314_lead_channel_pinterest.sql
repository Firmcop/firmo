-- Pinterest as a lead source (profile: pinterest.com/Firmcop)
alter table public.leads drop constraint if exists leads_channel_check;
alter table public.leads add constraint leads_channel_check check (channel is null or channel in
  ('website', 'facebook', 'instagram', 'tiktok', 'pinterest', 'linkedin', 'youtube', 'whatsapp', 'google', 'phone', 'walk_in', 'referral', 'email', 'other'));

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
  if x ~ 'pinterest|pin\.it' then return 'pinterest'; end if;
  if x ~ 'linkedin|lnkd\.in' then return 'linkedin'; end if;
  if x ~ 'youtube|youtu\.be' then return 'youtube'; end if;
  if x ~ 'whatsapp|wa\.me' then return 'whatsapp'; end if;
  if x ~ '(^|[^a-z])google' then return 'google'; end if;
  if s <> '' then return 'other'; end if;
  if page is not null then return 'website'; end if;
  return null;
end $$;
