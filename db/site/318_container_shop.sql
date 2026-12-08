-- 318: container shop. Stock is kept in admin; buyers reserve (deposit holds a unit for 24 h once staff confirm it)
-- or buy (full amount) and get a proforma invoice. Staff confirm payments in admin; holds lapse on their own.
-- The official tax invoice is still issued from Firmcop's KRA eTIMS system after payment.

create table if not exists public.container_stock (
  id uuid primary key default gen_random_uuid(),
  size text not null check (length(size) between 1 and 60),
  type text check (type is null or length(type) <= 60),
  condition text check (condition is null or length(condition) <= 80),
  qty int not null default 1 check (qty >= 0),
  price_kes numeric check (price_kes is null or price_kes > 0),   -- excluding VAT
  notes text check (notes is null or length(notes) <= 300),
  photos text[] not null default '{}',                             -- storage paths in the media bucket, first = cover
  show boolean not null default true,
  sort int not null default 0,
  checked_on date default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.container_stock enable row level security;
drop policy if exists "staff manage container_stock" on public.container_stock;
create policy "staff manage container_stock" on public.container_stock for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff());

create sequence if not exists public.stock_invoice_seq;
create table if not exists public.stock_orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  stock_id uuid references public.container_stock(id) on delete set null,
  item_name text not null,
  kind text not null check (kind in ('reserve', 'buy')),
  qty int not null default 1 check (qty between 1 and 20),
  unit_price numeric not null check (unit_price > 0),
  vat boolean not null default false,
  vat_rate numeric not null default 16,
  subtotal numeric not null,
  vat_amount numeric not null default 0,
  total numeric not null,
  deposit_pct numeric,
  due_now numeric not null,
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'held', 'paid', 'cancelled', 'expired')),
  expires_at timestamptz not null default now() + interval '24 hours',   -- an unpaid proforma lapses
  hold_until timestamptz,
  name text not null check (length(name) between 1 and 200),
  phone text not null check (length(phone) <= 40),
  email text check (email is null or length(email) <= 254),
  company text check (company is null or length(company) <= 200),
  kra_pin text check (kra_pin is null or length(kra_pin) <= 20),
  site text check (site is null or length(site) <= 200),
  lead_id uuid,
  paid_at timestamptz,
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.stock_orders enable row level security;
drop policy if exists "staff manage stock_orders" on public.stock_orders;
create policy "staff manage stock_orders" on public.stock_orders for all to authenticated using (public.ds_is_staff()) with check (public.ds_is_staff());

-- shop settings (staff can change them in admin)
insert into public.site_settings(key, label, value) values
  ('shop_company', 'Invoice: company name', 'Firmcop Limited'),
  ('shop_kra_pin', 'Invoice: KRA PIN', 'P051600295F'),
  ('shop_paybill', 'Invoice: M-Pesa Paybill', '303030'),
  ('shop_paybill_account', 'Invoice: Paybill account number', '2043015012'),
  ('shop_bank', 'Invoice: bank transfer details', ''),
  ('shop_deposit_pct', 'Reservation deposit (% of total)', '10'),
  ('shop_vat_rate', 'VAT rate (%)', '16')
on conflict (key) do nothing;

-- units shown on the website, with how many are free (held units are not free; paid units are taken off qty)
create or replace function public.site_stock() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.sort, x.size), '[]'::jsonb) from (
    select s.id, s.size, s.type, s.condition, s.price_kes as price, s.notes, s.photos, s.sort, s.checked_on,
      greatest(0, s.qty - coalesce((select sum(o.qty) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()), 0))::int as available,
      (select min(o.hold_until) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()) as held_until
    from container_stock s where s.show and s.qty > 0) x;
$$;
grant execute on function public.site_stock() to anon, authenticated;

-- a buyer reserves or buys: amounts come from the database, never from the browser
create or replace function public.site_stock_order(_stock uuid, _kind text, _qty int, _name text, _phone text, _email text default null,
  _vat boolean default false, _company text default null, _kra_pin text default null, _site text default null, _page text default null, _context jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s container_stock; o stock_orders; set_ jsonb; digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
  free int; rate numeric; dep numeric; sub numeric; vat numeric; tot numeric; due numeric; code text; lid uuid; secret text; nm text;
begin
  if _kind not in ('reserve', 'buy') then raise exception 'kind: Choose reserve or buy'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(digits) < 9 or length(digits) > 15 then raise exception 'phone: Please give a phone or WhatsApp number we can call'; end if;
  if nullif(trim(coalesce(_email, '')), '') is not null and trim(_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  _qty := greatest(1, least(coalesce(_qty, 1), 20));
  select * into s from container_stock where id = _stock and show and qty > 0;
  if not found then raise exception 'stock: This container is no longer listed'; end if;
  if s.price_kes is null then raise exception 'stock: This container has no price yet. Please ask us for a price.'; end if;
  free := greatest(0, s.qty - coalesce((select sum(x.qty) from stock_orders x where x.stock_id = s.id and x.status = 'held' and x.hold_until > now()), 0));
  if free < _qty then raise exception 'stock: Only % available right now', free; end if;
  if (select count(*) from stock_orders where regexp_replace(phone, '\D', '', 'g') = digits and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'phone: Too many requests from this number. Please WhatsApp us instead.'; end if;
  select jsonb_object_agg(key, value) into set_ from site_settings where key like 'shop_%';
  rate := coalesce(nullif(set_->>'shop_vat_rate', '')::numeric, 16);
  dep := coalesce(nullif(set_->>'shop_deposit_pct', '')::numeric, 10);
  sub := s.price_kes * _qty;
  vat := case when coalesce(_vat, false) then round(sub * rate / 100) else 0 end;
  tot := sub + vat;
  due := case when _kind = 'buy' then tot else round(tot * dep / 100) end;
  code := 'FC-' || to_char(now() at time zone 'Africa/Nairobi', 'YYYY') || '-' || lpad(nextval('stock_invoice_seq')::text, 4, '0');
  nm := concat_ws(' · ', s.size, s.type, s.condition);
  insert into leads(kind, name, phone, email, message, page, context)
  values (case when _kind = 'reserve' then 'reservation' else 'quote' end, left(trim(_name), 200), left(trim(_phone), 40), nullif(left(trim(coalesce(_email, '')), 254), ''),
          (case when _kind = 'reserve' then 'Reserve: ' else 'Buy: ' end) || _qty || ' × ' || nm || ' · invoice ' || code, left(_page, 200),
          coalesce(_context, '{}') || jsonb_build_object('source', 'stock', 'order_code', code, 'brand', 'containers', 'site', nullif(left(trim(coalesce(_site, '')), 200), '')))
  returning id into lid;
  insert into stock_orders(code, stock_id, item_name, kind, qty, unit_price, vat, vat_rate, subtotal, vat_amount, total, deposit_pct, due_now, name, phone, email, company, kra_pin, site, lead_id)
  values (code, s.id, nm, _kind, _qty, s.price_kes, coalesce(_vat, false), rate, sub, vat, tot, case when _kind = 'reserve' then dep end, due,
          left(trim(_name), 200), left(trim(_phone), 40), nullif(left(trim(coalesce(_email, '')), 254), ''), nullif(left(trim(coalesce(_company, '')), 200), ''),
          nullif(upper(left(trim(coalesce(_kra_pin, '')), 20)), ''), nullif(left(trim(coalesce(_site, '')), 200), ''), lid)
  returning * into o;
  insert into lead_events(lead_id, kind, note) values (lid, 'created', 'Container ' || _kind || ' · proforma ' || code || ' · KES ' || to_char(due, 'FM999,999,999') || ' due');
  begin
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'media_optimize_secret';
    if secret is not null then
      perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/lead-notify', body := jsonb_build_object('lead_id', lid),
        headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', secret), timeout_milliseconds := 20000);
    end if;
  exception when others then insert into lead_events(lead_id, kind, note) values (lid, 'notify_failed', left(sqlerrm, 300));
  end;
  return jsonb_build_object('code', o.code, 'token', o.token);
end $$;
grant execute on function public.site_stock_order(uuid, text, int, text, text, text, boolean, text, text, text, text, jsonb) to anon, authenticated;

-- the proforma invoice, by its private link
create or replace function public.site_invoice(_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', o.code, 'kind', o.kind, 'item', o.item_name, 'qty', o.qty, 'unit_price', o.unit_price, 'vat', o.vat, 'vat_rate', o.vat_rate,
    'subtotal', o.subtotal, 'vat_amount', o.vat_amount, 'total', o.total, 'deposit_pct', o.deposit_pct, 'due_now', o.due_now, 'status',
    case when o.status = 'awaiting_payment' and o.expires_at < now() then 'expired' when o.status = 'held' and o.hold_until < now() then 'expired' else o.status end,
    'expires_at', o.expires_at, 'hold_until', o.hold_until, 'paid_at', o.paid_at, 'created_at', o.created_at,
    'name', o.name, 'phone', o.phone, 'email', o.email, 'company', o.company, 'kra_pin', o.kra_pin, 'site', o.site,
    'photo', (select s.photos[1] from container_stock s where s.id = o.stock_id),
    'seller', (select jsonb_object_agg(key, value) from site_settings where key in ('shop_company', 'shop_kra_pin', 'shop_paybill', 'shop_paybill_account', 'shop_bank', 'contact_phone', 'contact_email', 'contact_address')))
  from stock_orders o where o.token = _token and length(_token) >= 24;
$$;
grant execute on function public.site_invoice(text) to anon, authenticated;

-- staff: deposit received (holds the unit 24 h), fully paid (takes it off stock), extend, cancel
create or replace function public.stock_order_set(_id uuid, _action text) returns jsonb language plpgsql security definer set search_path = public as $$
declare o stock_orders; free int;
begin
  if not public.ds_is_staff() then raise exception 'Only staff can change orders'; end if;
  select * into o from stock_orders where id = _id for update; if not found then raise exception 'Order not found'; end if;
  if _action = 'deposit' then
    if o.status not in ('awaiting_payment', 'expired') then raise exception 'Only an unpaid order can take a deposit'; end if;
    select greatest(0, s.qty - coalesce((select sum(x.qty) from stock_orders x where x.stock_id = s.id and x.status = 'held' and x.hold_until > now() and x.id <> o.id), 0)) into free from container_stock s where s.id = o.stock_id;
    if coalesce(free, 0) < o.qty then raise exception 'That unit is no longer free (held or sold)'; end if;
    update stock_orders set status = 'held', hold_until = now() + interval '24 hours', updated_at = now() where id = _id;
  elsif _action = 'extend' then
    if o.status <> 'held' then raise exception 'Only a held order can be extended'; end if;
    update stock_orders set hold_until = greatest(hold_until, now()) + interval '24 hours', updated_at = now() where id = _id;
  elsif _action = 'paid' then
    if o.status in ('paid', 'cancelled') then raise exception 'This order is already %', o.status; end if;
    update container_stock set qty = greatest(0, qty - o.qty), updated_at = now() where id = o.stock_id;
    update stock_orders set status = 'paid', paid_at = now(), hold_until = null, updated_at = now() where id = _id;
  elsif _action = 'cancel' then
    if o.status = 'paid' then raise exception 'A paid order cannot be cancelled here'; end if;
    update stock_orders set status = 'cancelled', hold_until = null, updated_at = now() where id = _id;
  else raise exception 'Unknown action'; end if;
  if o.lead_id is not null then insert into lead_events(lead_id, kind, note) values (o.lead_id, 'note', 'Order ' || o.code || ': ' || _action); end if;
  return (select to_jsonb(x) from stock_orders x where x.id = _id);
end $$;
grant execute on function public.stock_order_set(uuid, text) to authenticated;

-- holds and unpaid proformas lapse on their own
create or replace function public.stock_orders_expire() returns void language sql security definer set search_path = public as $$
  update stock_orders set status = 'expired', updated_at = now()
  where (status = 'held' and hold_until < now()) or (status = 'awaiting_payment' and expires_at < now());
$$;
select cron.unschedule('stock-orders-expire') where exists (select 1 from cron.job where jobname = 'stock-orders-expire');
select cron.schedule('stock-orders-expire', '*/10 * * * *', 'select public.stock_orders_expire()');
