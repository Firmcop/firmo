-- 326: category catalogues (downloadable PDFs, one per category, laid out like the café catalogue).
-- Staff edit the wording, tables and photos in Admin › Catalogues; /api/catalogue builds the PDF and saves it to
-- media/catalogues/<slug>.pdf, which the site serves as /catalogues/<slug>.pdf. Seed text: 326_catalogues_seed.sql.
create table if not exists public.catalogues (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  sort int not null default 0,
  title text not null check (length(title) between 2 and 80),        -- "Kitchen, Café + Bar"
  cover_title text,                                                  -- big words on the cover
  tagline text,                                                      -- "Cook · Serve · Grow"
  categories text[] not null default '{}',                           -- catalog_categories slugs whose designs go in
  photos text[] not null default '{}',                               -- chosen photos, cover first; empty = picked automatically
  sections jsonb not null default '{}'::jsonb,                       -- the text and tables of each section
  checked_at timestamptz,                                            -- someone confirmed the facts
  published boolean not null default false,
  pdf_path text, pdf_bytes int, pdf_pages int, built_at timestamptz,
  cover_path text,                                                   -- cover photo of the last published build (for /catalogues)
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.catalogues enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'catalogues' and policyname = 'public reads published catalogues') then
    create policy "public reads published catalogues" on public.catalogues for select to anon, authenticated using (published and pdf_path is not null); end if;
  if not exists (select 1 from pg_policies where tablename = 'catalogues' and policyname = 'staff manage catalogues') then
    create policy "staff manage catalogues" on public.catalogues for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff()); end if;
  if not exists (select 1 from pg_constraint where conname = 'catalogues_checked_before_publish') then
    alter table public.catalogues add constraint catalogues_checked_before_publish check (not published or checked_at is not null); end if;
end $$;
grant select on public.catalogues to anon, authenticated;
grant insert, update, delete on public.catalogues to authenticated;

-- asking for a catalogue: saves a lead (kind info_pack, source catalogue) and emails the link if an email address is given
create or replace function public.site_catalogue_request(_slug text, _name text, _phone text default null, _email text default null, _page text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g'); e text := lower(nullif(trim(coalesce(_email, '')), '')); lid uuid; url text; site text; c record;
begin
  select * into c from catalogues where slug = _slug and published and pdf_path is not null;
  if not found then raise exception 'slug: That catalogue is not available'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(digits) < 9 and e is null then raise exception 'phone: Give a phone number or an email address'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if length(digits) > 0 and (length(digits) < 9 or length(digits) > 15) then raise exception 'phone: Please check the phone number'; end if;
  if (select count(*) from leads where context->>'source' = 'catalogue' and created_at > now() - interval '10 minutes') > 40 then raise exception 'name: Please try again in a few minutes'; end if;
  select rtrim(coalesce(nullif(value, ''), 'https://firmcop2-studio.vercel.app'), '/') into site from site_settings where key = 'email_site_url';
  url := coalesce(site, 'https://firmcop2-studio.vercel.app') || '/catalogues/' || c.slug || '.pdf?v=' || extract(epoch from c.built_at)::bigint;
  insert into leads(kind, name, phone, email, message, page, context)
  values ('info_pack', left(trim(_name), 200), nullif(left(trim(coalesce(_phone, '')), 40), ''), e, 'Downloaded the ' || c.title || ' catalogue', left(_page, 200),
          jsonb_build_object('source', 'catalogue', 'catalogue', c.slug, 'ref_name', c.title || ' catalogue'))
  returning id into lid;
  insert into lead_events(lead_id, kind, note) values (lid, 'created', 'Catalogue download · ' || c.title);
  if e is not null then perform email_queue('brochure', e, jsonb_build_object('name', trim(_name), 'brand', c.title, 'url', url), c.title || ' catalogue', lid, false); end if;
  return jsonb_build_object('url', url);
end $$;
grant execute on function public.site_catalogue_request(text, text, text, text, text) to anon, authenticated;

-- catalogue and brochure leads get their own email from the functions above, not the general "we have your request" one
create or replace function public.email_on_lead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or coalesce(new.context->>'source', '') in ('stock', 'brochure', 'catalogue') then return new; end if;
  perform email_queue('request_received', new.email, jsonb_build_object('code', new.code, 'name', new.name, 'kind', new.kind,
    'ref_name', new.context->>'ref_name', 'brand', new.context->>'brand', 'message', left(coalesce(new.message, ''), 600)), new.code, new.id);
  return new;
end $$;
