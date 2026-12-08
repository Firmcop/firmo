-- 320: customer emails. Everything the site emails goes through one outbox; the email-send function renders
-- each template and sends it with Resend (secret RESEND_API_KEY). Without the key nothing is sent and each
-- email is marked "skipped" with the reason, so staff can see it and send it again once email is set up.
-- Unsubscribe applies to newsletters and other marketing; invoices and replies to a customer's own request
-- always go out (they are what the customer asked for).

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  template text not null,
  to_email text not null check (length(to_email) <= 254),
  data jsonb not null default '{}',
  marketing boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  next_try timestamptz not null default now(),
  error text,
  ref text,                       -- what it is about: an invoice code, a lead code…
  lead_id uuid,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists email_outbox_due on public.email_outbox(status, next_try);
alter table public.email_outbox enable row level security;
drop policy if exists "staff read email_outbox" on public.email_outbox;
create policy "staff read email_outbox" on public.email_outbox for select to authenticated using (public.ds_is_staff());

create table if not exists public.email_suppressed (email text primary key, reason text, created_at timestamptz not null default now());
alter table public.email_suppressed enable row level security;
drop policy if exists "staff manage email_suppressed" on public.email_suppressed;
create policy "staff manage email_suppressed" on public.email_suppressed for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff());

create table if not exists public.email_tokens (email text primary key, token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'));
alter table public.email_tokens enable row level security;   -- no policies: only the server functions read it

insert into public.site_settings(key, label, value) values
  ('email_site_url', 'Emails: website address used in links', 'https://firmcop2-studio.vercel.app'),
  ('email_from', 'Emails: sender (an address on a domain verified in Resend)', 'Firmcop <hello@firmcop.com>'),
  ('email_reply_to', 'Emails: replies go to', 'info@firmcop.com')
on conflict (key) do nothing;

-- wake the sender now (it also runs every two minutes)
create or replace function public.email_kick() returns void language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'media_optimize_secret' limit 1;
  if s is null then return; end if;
  perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/email-send', body := '{"action":"dispatch"}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', s), timeout_milliseconds := 30000);
exception when others then null;   -- never block the order or request that queued the email
end $$;
revoke execute on function public.email_kick() from public, anon, authenticated;

create or replace function public.email_queue(_template text, _to text, _data jsonb default '{}', _ref text default null, _lead uuid default null, _marketing boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(_to, ''))); id_ uuid;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return null; end if;
  insert into email_tokens(email) values (e) on conflict do nothing;
  insert into email_outbox(template, to_email, data, ref, lead_id, marketing) values (_template, e, coalesce(_data, '{}'), _ref, _lead, _marketing) returning id into id_;
  perform email_kick();
  return id_;
end $$;
revoke execute on function public.email_queue(text, text, jsonb, text, uuid, boolean) from public, anon, authenticated;

-- unsubscribe link in every email: /unsubscribe?t=<token>
create or replace function public.site_email_unsubscribe(_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text;
begin
  select email into e from email_tokens where token = _token;
  if e is null then raise exception 'token: This unsubscribe link is not valid'; end if;
  insert into email_suppressed(email, reason) values (e, 'unsubscribe link') on conflict (email) do nothing;
  if to_regclass('public.newsletter_subscribers') is not null then
    execute 'update public.newsletter_subscribers set status = ''unsubscribed'', unsubscribed_at = now() where email = $1' using e;
  end if;
  return jsonb_build_object('email', regexp_replace(e, '^(.).*(@.*)$', '\1…\2'));
end $$;
grant execute on function public.site_email_unsubscribe(text) to anon, authenticated;

-- staff: send an email again
create or replace function public.email_retry(_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can do this'; end if;
  update email_outbox set status = 'queued', attempts = 0, next_try = now(), error = null where id = _id and status in ('failed', 'skipped', 'sent');
  perform email_kick();
end $$;
grant execute on function public.email_retry(uuid) to authenticated;

-- shop: proforma invoice by email, then deposit and payment confirmations
create or replace function public.email_on_stock_order() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if new.email is null then return new; end if;
  d := jsonb_build_object('code', new.code, 'token', new.token, 'name', new.name, 'item', new.item_name, 'qty', new.qty, 'kind', new.kind,
    'total', new.total, 'due_now', new.due_now, 'vat', new.vat, 'expires_at', new.expires_at, 'hold_until', new.hold_until);
  if tg_op = 'INSERT' then perform email_queue('proforma', new.email, d, new.code, new.lead_id);
  elsif new.status is distinct from old.status and new.status in ('held', 'paid') then
    perform email_queue(case when new.status = 'held' then 'deposit_received' else 'payment_received' end, new.email, d, new.code, new.lead_id);
  end if;
  return new;
end $$;
drop trigger if exists stock_orders_email on public.stock_orders;
create trigger stock_orders_email after insert or update of status on public.stock_orders for each row execute function public.email_on_stock_order();

-- quote requests, visits and other website requests: "we have your request" with its reference
create or replace function public.email_on_lead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or coalesce(new.context->>'source', '') = 'stock' then return new; end if;   -- shop orders get their invoice instead
  perform email_queue('request_received', new.email, jsonb_build_object('code', new.code, 'name', new.name, 'kind', new.kind,
    'ref_name', new.context->>'ref_name', 'brand', new.context->>'brand', 'message', left(coalesce(new.message, ''), 600)), new.code, new.id);
  return new;
end $$;
drop trigger if exists leads_email on public.leads;
create trigger leads_email after insert on public.leads for each row execute function public.email_on_lead();

-- every two minutes, in case a wake-up was missed or a send is due for a retry
select cron.unschedule('email-send') where exists (select 1 from cron.job where jobname = 'email-send');
select cron.schedule('email-send', '*/2 * * * *', $$select public.email_kick() where exists (select 1 from public.email_outbox where status = 'queued' and next_try <= now())$$);
