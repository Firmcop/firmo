-- 327: clients shown in the "Trusted by" logo strip (home page, Projects, the Containers and Steel pages, Quote).
-- Staff add them in Admin › Website › Clients. A client shows on the site only when it is switched on AND someone
-- has confirmed the client agreed to be shown (permission_at), so no logo goes up without permission.
create table if not exists public.site_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),        -- "Kenya Power" or "Private home"
  place text,                                                        -- shown under a name with no logo: "Nanyuki"
  logo_url text,                                                     -- see-through PNG or SVG; none = the name is shown as text
  link text,                                                         -- a project slug (/projects/<slug>) or a full https link
  tags text[] not null default '{}',                                 -- containers, aframes, cabins, steel: which brand pages show it
  sort int not null default 100,
  published boolean not null default false,
  permission_at timestamptz,                                         -- someone confirmed the client agreed to be shown
  permission_by text,                                                -- who confirmed it
  permission_note text,                                              -- how: "email from J. Mwangi, 3 Dec"
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.site_clients enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'site_clients' and policyname = 'public reads shown clients') then
    create policy "public reads shown clients" on public.site_clients for select to anon, authenticated using (published and permission_at is not null); end if;
  if not exists (select 1 from pg_policies where tablename = 'site_clients' and policyname = 'staff manage clients') then
    create policy "staff manage clients" on public.site_clients for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff()); end if;
  if not exists (select 1 from pg_constraint where conname = 'site_clients_permission_before_publish') then
    alter table public.site_clients add constraint site_clients_permission_before_publish check (not published or permission_at is not null); end if;
  if not exists (select 1 from pg_constraint where conname = 'site_clients_link_ok') then
    alter table public.site_clients add constraint site_clients_link_ok check (link is null or link ~ '^(https://[^\s"''<>]+|[a-z0-9][a-z0-9-]{0,120})$'); end if;
  if not exists (select 1 from pg_constraint where conname = 'site_clients_logo_ok') then
    alter table public.site_clients add constraint site_clients_logo_ok check (logo_url is null or logo_url ~ '^https://[^\s"''<>]+$'); end if;
end $$;
grant select on public.site_clients to anon, authenticated;
grant insert, update, delete on public.site_clients to authenticated;
create index if not exists site_clients_sort on public.site_clients (sort, name);

-- 327b: where each logo came from (the link staff pasted in Admin › Clients; /api/logo keeps our own PNG copy)
alter table public.site_clients add column if not exists logo_source text;
