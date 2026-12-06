-- One quote workflow for the public site: general brief, "Quote this design", "Quote a similar project".
-- Stored as leads of kind 'quote'; the design or project the buyer started from travels in leads.context.
-- After saving, the lead-notify edge function emails the team (it skips quietly until Resend is configured).

alter table public.leads drop constraint if exists leads_kind_check;
alter table public.leads add constraint leads_kind_check check (kind = any (array[
  'visit','survey','feasibility','delivery_quote','reservation','waitlist','info_pack','contact','callback','other','quote']));

create or replace function public.site_submit_quote_request(
  _name text, _phone text, _email text default null,
  _site text default null, _site_undecided boolean default false,
  _brief text default null, _source text default 'general', _ref_slug text default null,
  _budget text default null, _timing text default null, _page text default null, _context jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.leads; dup public.leads; digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
  ref_name text; ctx jsonb; secret text;
begin
  _source := coalesce(nullif(trim(_source), ''), 'general');
  if _source not in ('general', 'design', 'project') then _source := 'general'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(trim(_name)) > 200 then raise exception 'name: Please shorten your name'; end if;
  if length(digits) < 9 or length(digits) > 15 then raise exception 'phone: Please give a phone or WhatsApp number we can call'; end if;
  if nullif(trim(coalesce(_email, '')), '') is not null and trim(_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if not coalesce(_site_undecided, false) and coalesce(length(trim(_site)), 0) < 2 then raise exception 'site: Tell us the town or county, or tick "Site not decided yet"'; end if;
  if _source = 'general' and coalesce(length(trim(_brief)), 0) < 10 then raise exception 'brief: Tell us a little about what you want to build'; end if;
  if length(coalesce(_brief, '')) > 4000 then raise exception 'brief: Please keep the brief under 4,000 characters'; end if;

  -- the design or project the buyer started from (only published records count)
  if _source = 'design' and _ref_slug is not null then
    select name into ref_name from public.catalog_products where slug = _ref_slug and published and kind in ('building', 'design');
  elsif _source = 'project' and _ref_slug is not null then
    select title into ref_name from public.works where slug = _ref_slug and published;
  end if;
  if ref_name is null then _ref_slug := null; if _source <> 'general' then _source := 'general'; end if; end if;

  -- a second click or a resubmitted form within two minutes returns the first request
  select * into dup from public.leads where kind = 'quote' and created_at > now() - interval '2 minutes'
    and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = digits and coalesce(context->>'ref_slug', '') = coalesce(_ref_slug, '')
    order by created_at desc limit 1;
  if found then return jsonb_build_object('code', dup.code, 'id', dup.id, 'duplicate', true); end if;

  if (select count(*) from public.leads where created_at > now() - interval '1 hour'
      and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = digits) >= 8 then
    raise exception 'phone: Too many requests from this number. Please WhatsApp us instead.';
  end if;

  ctx := coalesce(_context, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'source', _source, 'ref_slug', _ref_slug, 'ref_name', ref_name,
    'site', nullif(left(trim(coalesce(_site, '')), 200), ''), 'site_undecided', coalesce(_site_undecided, false),
    'budget', nullif(left(trim(coalesce(_budget, '')), 120), ''), 'timing', nullif(left(trim(coalesce(_timing, '')), 120), '')));

  insert into public.leads(kind, name, phone, email, message, page, context, user_id)
  values ('quote', left(trim(_name), 200), left(trim(_phone), 40), nullif(left(trim(coalesce(_email, '')), 254), ''),
          nullif(left(trim(coalesce(_brief, '')), 4000), ''), left(_page, 200), ctx, auth.uid())
  returning * into r;
  insert into public.lead_events(lead_id, kind, note)
  values (r.id, 'created', 'Quote request' || coalesce(' for ' || ref_name, '') || ' from ' || coalesce(_page, 'website'));

  -- email the team; never let a notification problem lose the request
  begin
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'media_optimize_secret';
    if secret is not null then
      perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/lead-notify',
        body := jsonb_build_object('lead_id', r.id),
        headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', secret), timeout_milliseconds := 20000);
    end if;
  exception when others then
    insert into public.lead_events(lead_id, kind, note) values (r.id, 'notify_failed', left(sqlerrm, 300));
  end;
  return jsonb_build_object('code', r.code, 'id', r.id);
end $$;

revoke all on function public.site_submit_quote_request(text, text, text, text, boolean, text, text, text, text, text, text, jsonb) from public;
grant execute on function public.site_submit_quote_request(text, text, text, text, boolean, text, text, text, text, text, text, jsonb) to anon, authenticated;
