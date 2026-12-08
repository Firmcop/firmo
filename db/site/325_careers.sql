-- 325: careers. Open roles on /careers, applications with a CV upload, an AI first read for staff, status updates and
-- interview invitations by email, and reminders the day before. Also the website's leasing enquiry (leases stay in Portal).
create table if not exists public.job_postings (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  title text not null check (length(title) between 2 and 120),
  department text, employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'contract', 'casual', 'internship')),
  location text default 'Utawala, Nairobi', summary text, description text,
  responsibilities text[] not null default '{}', requirements text[] not null default '{}', benefits text[] not null default '{}',
  salary_min numeric, salary_max numeric, salary_visible boolean not null default false,
  closes_on date, status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  published_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('APP-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6))),
  posting_id uuid not null references public.job_postings(id) on delete cascade,
  name text not null, email text not null, phone text, location text, cover_note text, links text, cv_path text,
  status text not null default 'new' check (status in ('new', 'reviewing', 'shortlisted', 'interview', 'offer', 'hired', 'rejected', 'withdrawn')),
  ai_score int check (ai_score between 0 and 100), ai_summary text, ai_at timestamptz, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists job_applications_posting on public.job_applications(posting_id, created_at desc);
create table if not exists public.job_interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications(id) on delete cascade,
  starts_at timestamptz not null, minutes int not null default 45 check (minutes between 10 and 480),
  mode text not null default 'in_person' check (mode in ('in_person', 'phone', 'video')),
  place text, interviewer text, agenda text,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  reminded boolean not null default false, created_at timestamptz not null default now()
);
alter table public.job_postings enable row level security;
alter table public.job_applications enable row level security;
alter table public.job_interviews enable row level security;
do $p$ begin
  if not exists (select 1 from pg_policies where tablename = 'job_postings' and policyname = 'public read open roles') then
    create policy "public read open roles" on public.job_postings for select to anon, authenticated using (status = 'open'); end if;
  if not exists (select 1 from pg_policies where tablename = 'job_postings' and policyname = 'staff manage job_postings') then
    create policy "staff manage job_postings" on public.job_postings for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff()); end if;
  if not exists (select 1 from pg_policies where tablename = 'job_applications' and policyname = 'staff manage job_applications') then
    create policy "staff manage job_applications" on public.job_applications for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff()); end if;
  if not exists (select 1 from pg_policies where tablename = 'job_interviews' and policyname = 'staff manage job_interviews') then
    create policy "staff manage job_interviews" on public.job_interviews for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff()); end if;
end $p$;

-- CVs: a private bucket; anyone may upload a CV (PDF or Word, up to 5 MB) under cv/, only staff can open them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('careers', 'careers', false, 5242880, array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'careers: anyone uploads a CV') then
    create policy "careers: anyone uploads a CV" on storage.objects for insert to anon, authenticated with check (bucket_id = 'careers' and name like 'cv/%'); end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'careers: staff read CVs') then
    create policy "careers: staff read CVs" on storage.objects for select to authenticated using (bucket_id = 'careers' and public.ds_is_staff()); end if;
end $p$;

insert into public.site_settings(key, label, value) values ('careers_email', 'Careers: new applications are emailed to', 'info@firmcop.com') on conflict (key) do nothing;

create or replace function public.site_job_apply(_slug text, _name text, _email text, _phone text default null, _location text default null,
  _note text default null, _links text default null, _cv_path text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j job_postings; e text := lower(trim(coalesce(_email, ''))); a job_applications; staff text; site text;
begin
  select * into j from job_postings where slug = _slug and status = 'open';
  if not found then raise exception 'role: This role is no longer open'; end if;
  if j.closes_on is not null and j.closes_on < (now() at time zone 'Africa/Nairobi')::date then raise exception 'role: Applications for this role have closed'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if _cv_path is not null and _cv_path !~ '^cv/[A-Za-z0-9._-]{4,160}$' then raise exception 'cv: Please upload the CV again'; end if;
  if coalesce(length(trim(_note)), 0) = 0 and _cv_path is null then raise exception 'cv: Add your CV or tell us about yourself'; end if;
  if exists (select 1 from job_applications where posting_id = j.id and email = e and created_at > now() - interval '1 day') then raise exception 'email: You have already applied for this role. Thank you.'; end if;
  if (select count(*) from job_applications where created_at > now() - interval '10 minutes') > 30 then raise exception 'name: Please try again in a few minutes'; end if;
  insert into job_applications(posting_id, name, email, phone, location, cover_note, links, cv_path)
  values (j.id, left(trim(_name), 200), e, nullif(left(trim(coalesce(_phone, '')), 40), ''), nullif(left(trim(coalesce(_location, '')), 120), ''),
          nullif(left(trim(coalesce(_note, '')), 5000), ''), nullif(left(trim(coalesce(_links, '')), 500), ''), _cv_path)
  returning * into a;
  perform email_queue('career_received', e, jsonb_build_object('name', a.name, 'title', j.title, 'code', a.code), a.code, null, false);
  select value into staff from site_settings where key = 'careers_email';
  select rtrim(coalesce(nullif(value, ''), 'https://firmcop2-studio.vercel.app'), '/') into site from site_settings where key = 'email_site_url';
  if coalesce(staff, '') <> '' then
    perform email_queue('career_alert', staff, jsonb_build_object('name', a.name, 'email', a.email, 'phone', a.phone, 'title', j.title, 'code', a.code,
      'note', left(coalesce(a.cover_note, ''), 1200), 'cv', a.cv_path is not null, 'admin', coalesce(site, '') || '/admin.html#careers'), a.code, null, false);
  end if;
  return jsonb_build_object('code', a.code);
end $$;
grant execute on function public.site_job_apply(text, text, text, text, text, text, text, text) to anon, authenticated;

-- staff: move an application on, and tell the candidate if they choose to
create or replace function public.career_set_status(_id uuid, _status text, _message text default null, _notify boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare a job_applications; t text;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can do this'; end if;
  update job_applications set status = _status, updated_at = now() where id = _id returning * into a;
  if not found then raise exception 'That application is gone'; end if;
  select title into t from job_postings where id = a.posting_id;
  if _notify and _status in ('reviewing', 'shortlisted', 'offer', 'hired', 'rejected') then
    perform email_queue('career_status', a.email, jsonb_build_object('name', a.name, 'title', t, 'status', _status, 'message', nullif(trim(coalesce(_message, '')), '')), a.code, null, false);
  end if;
end $$;
grant execute on function public.career_set_status(uuid, text, text, boolean) to authenticated;

-- staff: book an interview and send the invitation
create or replace function public.career_interview(_app uuid, _starts timestamptz, _minutes int, _mode text, _place text default null, _interviewer text default null, _agenda text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a job_applications; t text; i uuid;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can do this'; end if;
  if _starts < now() then raise exception 'Choose a time in the future'; end if;
  select * into a from job_applications where id = _app; if not found then raise exception 'That application is gone'; end if;
  select title into t from job_postings where id = a.posting_id;
  update job_interviews set status = 'cancelled' where application_id = _app and status = 'scheduled';
  insert into job_interviews(application_id, starts_at, minutes, mode, place, interviewer, agenda) values (_app, _starts, coalesce(_minutes, 45), _mode, _place, _interviewer, _agenda) returning id into i;
  update job_applications set status = 'interview', updated_at = now() where id = _app;
  perform email_queue('career_interview', a.email, jsonb_build_object('name', a.name, 'title', t, 'starts', _starts, 'minutes', coalesce(_minutes, 45), 'mode', _mode,
    'place', _place, 'interviewer', _interviewer, 'agenda', _agenda), a.code, null, false);
  return i;
end $$;
grant execute on function public.career_interview(uuid, timestamptz, int, text, text, text, text) to authenticated;

-- reminders a day ahead (hourly)
create or replace function public.career_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select i.*, a.name, a.email, a.code, p.title from job_interviews i join job_applications a on a.id = i.application_id join job_postings p on p.id = a.posting_id
           where i.status = 'scheduled' and not i.reminded and i.starts_at between now() + interval '20 hours' and now() + interval '28 hours' loop
    perform email_queue('career_reminder', r.email, jsonb_build_object('name', r.name, 'title', r.title, 'starts', r.starts_at, 'mode', r.mode, 'place', r.place), r.code, null, false);
    update job_interviews set reminded = true where id = r.id; n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.career_reminders() from public, anon, authenticated;
select cron.schedule('career-reminders', '5 * * * *', 'select public.career_reminders()') where not exists (select 1 from cron.job where jobname = 'career-reminders');

-- leasing enquiry from the Containers page: a lead for staff, who set the lease up in Portal
create or replace function public.site_lease_request(_size text, _qty int, _months int, _start date, _site text, _name text, _phone text, _email text default null, _note text default null, _page text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g'); e text := lower(nullif(trim(coalesce(_email, '')), '')); lid uuid; code_ text; msg text;
begin
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(digits) < 9 or length(digits) > 15 then raise exception 'phone: Please give a phone or WhatsApp number we can call'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if (select count(*) from leads where context->>'source' = 'lease' and created_at > now() - interval '10 minutes') > 20 then raise exception 'name: Please try again in a few minutes'; end if;
  msg := 'Lease: ' || greatest(1, least(coalesce(_qty, 1), 50)) || ' × ' || coalesce(nullif(trim(_size), ''), 'container') || ' for ' || greatest(1, least(coalesce(_months, 1), 120)) || ' month' || case when coalesce(_months, 1) = 1 then '' else 's' end
         || coalesce(', from ' || to_char(_start, 'DD Mon YYYY'), '') || coalesce(', to ' || nullif(trim(_site), ''), '') || coalesce(E'\n' || nullif(left(trim(coalesce(_note, '')), 1000), ''), '');
  insert into leads(kind, name, phone, email, message, page, context)
  values ('quote', left(trim(_name), 200), left(trim(_phone), 40), e, msg, left(_page, 200),
          jsonb_build_object('source', 'lease', 'brand', 'containers', 'ref_name', 'Container lease', 'size', _size, 'qty', _qty, 'months', _months, 'start', _start, 'site', nullif(trim(coalesce(_site, '')), '')))
  returning id, code into lid, code_;
  insert into lead_events(lead_id, kind, note) values (lid, 'created', 'Leasing enquiry from the website');
  return jsonb_build_object('code', code_);
end $$;
grant execute on function public.site_lease_request(text, int, int, date, text, text, text, text, text, text) to anon, authenticated;
