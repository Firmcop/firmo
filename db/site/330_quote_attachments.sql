-- Quote attachments: drawings, BoQs, tender documents and photos sent with a quote request.
-- A private bucket. Anyone may upload under q/ (up to 10 MB a file, documents and images only); nobody can list,
-- overwrite or read them back except staff, who open them from the lead in /admin with a short-lived signed link.
-- site_submit_quote_request takes the uploaded paths, checks each one really is in the bucket, and keeps them in
-- leads.context.files as [{path, name, size}].

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quote-files', 'quote-files', false, 10485760, array[
  'application/pdf',
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'])
on conflict (id) do nothing;

do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quote-files: anyone uploads') then
    create policy "quote-files: anyone uploads" on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'quote-files' and name ~ '^q/[A-Za-z0-9._-]{4,160}$'); end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'quote-files: staff read') then
    create policy "quote-files: staff read" on storage.objects for select to authenticated
      using (bucket_id = 'quote-files' and public.ds_is_staff()); end if;
end $p$;

-- Replace the function with one that also takes _files. The old 12-argument version is dropped first so the
-- REST API never sees two candidates; calls without _files keep working through the default.
drop function if exists public.site_submit_quote_request(text, text, text, text, boolean, text, text, text, text, text, text, jsonb);

create or replace function public.site_submit_quote_request(
  _name text, _phone text, _email text default null,
  _site text default null, _site_undecided boolean default false,
  _brief text default null, _source text default 'general', _ref_slug text default null,
  _budget text default null, _timing text default null, _page text default null, _context jsonb default '{}'::jsonb,
  _files jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.leads; dup public.leads; digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
  ref_name text; ctx jsonb; secret text; files jsonb := '[]'::jsonb; f jsonb; p text; sz bigint;
begin
  _source := coalesce(nullif(trim(_source), ''), 'general');
  if _source not in ('general', 'design', 'project') then _source := 'general'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(trim(_name)) > 200 then raise exception 'name: Please shorten your name'; end if;
  if length(digits) < 9 or length(digits) > 15 then raise exception 'phone: Please give a phone or WhatsApp number we can call'; end if;
  if nullif(trim(coalesce(_email, '')), '') is not null and trim(_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if not coalesce(_site_undecided, false) and coalesce(length(trim(_site)), 0) < 2 then raise exception 'site: Tell us the town or county, or tick "Site not decided yet"'; end if;
  if _source = 'general' and coalesce(length(trim(_brief)), 0) < 10 and coalesce(jsonb_array_length(case when jsonb_typeof(_files) = 'array' then _files end), 0) = 0 then
    raise exception 'brief: Tell us a little about what you want to build'; end if;
  if length(coalesce(_brief, '')) > 4000 then raise exception 'brief: Please keep the brief under 4,000 characters'; end if;

  -- attachments: at most 5, each must be an object this visitor uploaded to the quote-files bucket
  if _files is not null and jsonb_typeof(_files) = 'array' then
    if jsonb_array_length(_files) > 5 then raise exception 'files: Please attach up to 5 files'; end if;
    for f in select * from jsonb_array_elements(_files) loop
      p := f->>'path';
      if p is null or p !~ '^q/[A-Za-z0-9._-]{4,160}$' then raise exception 'files: Please attach the files again'; end if;
      select coalesce((metadata->>'size')::bigint, 0) into sz from storage.objects where bucket_id = 'quote-files' and name = p;
      if not found then raise exception 'files: A file did not finish uploading. Please attach it again'; end if;
      files := files || jsonb_build_array(jsonb_build_object('path', p, 'name', left(coalesce(nullif(trim(f->>'name'), ''), p), 160), 'size', sz));
    end loop;
  end if;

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
    'budget', nullif(left(trim(coalesce(_budget, '')), 120), ''), 'timing', nullif(left(trim(coalesce(_timing, '')), 120), ''),
    'files', case when jsonb_array_length(files) > 0 then files end));

  insert into public.leads(kind, name, phone, email, message, page, context, user_id)
  values ('quote', left(trim(_name), 200), left(trim(_phone), 40), nullif(left(trim(coalesce(_email, '')), 254), ''),
          nullif(left(trim(coalesce(_brief, '')), 4000), ''), left(_page, 200), ctx, auth.uid())
  returning * into r;
  insert into public.lead_events(lead_id, kind, note)
  values (r.id, 'created', 'Quote request' || coalesce(' for ' || ref_name, '') || ' from ' || coalesce(_page, 'website')
    || case when jsonb_array_length(files) > 0 then ' with ' || jsonb_array_length(files) || ' file' || case when jsonb_array_length(files) > 1 then 's' else '' end else '' end);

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

revoke all on function public.site_submit_quote_request(text, text, text, text, boolean, text, text, text, text, text, text, jsonb, jsonb) from public;
grant execute on function public.site_submit_quote_request(text, text, text, text, boolean, text, text, text, text, text, text, jsonb, jsonb) to anon, authenticated;
