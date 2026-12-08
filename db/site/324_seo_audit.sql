-- 324: the SEO agent's weekly site audit. The seo-audit function opens every page in the sitemap of the live site and
-- records what search engines would trip over: broken pages and links, titles and descriptions, headings, canonical,
-- share images, missing alt text and thin pages. Admin › SEO › Checks shows the latest run; the dashboard flags problems.
create table if not exists public.seo_audit_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  base_url text,
  pages int not null default 0,
  high int not null default 0, med int not null default 0, low int not null default 0,
  issues jsonb not null default '[]',
  notes jsonb not null default '[]',
  error text
);
alter table public.seo_audit_runs enable row level security;
drop policy if exists "staff read seo_audit_runs" on public.seo_audit_runs;
create policy "staff read seo_audit_runs" on public.seo_audit_runs for select to authenticated using (public.ds_is_staff());

create or replace function public.seo_audit_kick() returns void language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'media_optimize_secret' limit 1;
  if s is null then return; end if;
  perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/seo-audit', body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', s), timeout_milliseconds := 5000);
end $$;
revoke execute on function public.seo_audit_kick() from public, anon, authenticated;
-- Mondays 06:20 Nairobi time (03:20 UTC)
select cron.unschedule('seo-audit-weekly') where exists (select 1 from cron.job where jobname = 'seo-audit-weekly');
select cron.schedule('seo-audit-weekly', '20 3 * * 1', 'select public.seo_audit_kick()');
-- keep the last 30 runs
create or replace function public.seo_audit_trim() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from seo_audit_runs where id in (select id from seo_audit_runs order by started_at desc offset 30); return null; end $$;
drop trigger if exists seo_audit_runs_trim on public.seo_audit_runs;
create trigger seo_audit_runs_trim after insert on public.seo_audit_runs for each statement execute function public.seo_audit_trim();
