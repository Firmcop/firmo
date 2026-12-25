-- 331: Google Search Console data for the SEO agent. The gsc-sync function signs in to Google with a service account
-- (secret GSC_SERVICE_ACCOUNT_JSON), reads the last 28 days of search data for firmcop.com (each page, and each search
-- phrase per page: clicks, impressions, click rate, average position) and stores one run here. Admin › SEO › Google
-- searches shows it and turns it into ranking opportunities; the AI suggestions use it to target real search phrases.

create table if not exists public.seo_gsc_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  property text,
  start_date date, end_date date,
  rows int not null default 0,
  totals jsonb,
  error text
);
create table if not exists public.seo_gsc_rows (
  run_id uuid not null references public.seo_gsc_runs(id) on delete cascade,
  page text not null,            -- path on the site, e.g. /designs/one-bed-40
  query text not null default '', -- '' = the page's total over all searches (includes ones Google hides)
  clicks int not null default 0,
  impressions int not null default 0,
  ctr real not null default 0,
  position real not null default 0
);
create index if not exists seo_gsc_rows_run on public.seo_gsc_rows(run_id);

alter table public.seo_gsc_runs enable row level security;
alter table public.seo_gsc_rows enable row level security;
drop policy if exists "staff read seo_gsc_runs" on public.seo_gsc_runs;
create policy "staff read seo_gsc_runs" on public.seo_gsc_runs for select to authenticated using (public.ds_is_staff());
drop policy if exists "staff read seo_gsc_rows" on public.seo_gsc_rows;
create policy "staff read seo_gsc_rows" on public.seo_gsc_rows for select to authenticated using (public.ds_is_staff());

-- keep the last 8 runs (about two months of weekly syncs)
create or replace function public.seo_gsc_trim() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from seo_gsc_runs where id in (select id from seo_gsc_runs order by started_at desc offset 8); return null; end $$;
drop trigger if exists seo_gsc_runs_trim on public.seo_gsc_runs;
create trigger seo_gsc_runs_trim after insert on public.seo_gsc_runs for each statement execute function public.seo_gsc_trim();

-- weekly, just before the site audit: Mondays 06:05 Nairobi time (03:05 UTC)
create or replace function public.seo_gsc_kick() returns void language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'media_optimize_secret' limit 1;
  if s is null then return; end if;
  perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/gsc-sync', body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', s), timeout_milliseconds := 5000);
end $$;
revoke execute on function public.seo_gsc_kick() from public, anon, authenticated;
select cron.unschedule('seo-gsc-weekly') where exists (select 1 from cron.job where jobname = 'seo-gsc-weekly');
select cron.schedule('seo-gsc-weekly', '5 3 * * 1', 'select public.seo_gsc_kick()');
