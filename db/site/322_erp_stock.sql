-- 322: container numbers from the Portal ERP (port-pal-prod). The ERP's read-only web_stock_feed() lists Firmcop-owned,
-- available containers in the yard; the erp-sync function copies them here every 15 minutes, one stock row per container.
-- The ERP owns the number, size, height and grade; staff set each container's price and photos in Admin › Container stock.
-- A container that leaves the feed (sold, allocated, gated out) drops to qty 0 and off the website; its invoices stay.
alter table public.container_stock add column if not exists container_no text;
alter table public.container_stock add column if not exists erp_id uuid;
alter table public.container_stock add column if not exists grade text;
alter table public.container_stock add column if not exists source text not null default 'manual';
alter table public.container_stock add column if not exists erp_synced_at timestamptz;
do $d$ begin
  if not exists (select 1 from pg_constraint where conname = 'container_stock_source_check') then
    alter table public.container_stock add constraint container_stock_source_check check (source in ('manual', 'erp'));
  end if;
end $d$;
create unique index if not exists container_stock_erp_id on public.container_stock(erp_id) where erp_id is not null;
create unique index if not exists container_stock_container_no on public.container_stock(container_no) where container_no is not null;

insert into public.site_settings(key, label, value) values ('erp_last_sync', 'Container stock: last sync from the Portal ERP', '') on conflict (key) do nothing;

create or replace function public.stock_sync_apply(_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; sz text; ty text; cond text; cno text; added int := 0; updated int := 0; removed int := 0; ids uuid[] := '{}'; base int;
begin
  select coalesce(max(sort), 0) into base from container_stock;
  for r in select * from jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) loop
    continue when nullif(r->>'erp_id', '') is null or nullif(r->>'container_no', '') is null;
    ids := ids || (r->>'erp_id')::uuid;
    cno := regexp_replace(upper(trim(r->>'container_no')), '^([A-Z]{4})\s+(\d)', '\1\2');   -- "ECMU 9374539" -> "ECMU9374539"
    sz := (r->>'size') || ' ft' || case when r->>'height' = 'HC' and r->>'size' in ('20', '40', '45') then ' high cube' else '' end;
    ty := case r->>'category' when 'dry' then 'Dry container' when 'reefer' then 'Reefer' when 'open_top' then 'Open top' when 'flat_rack' then 'Flat rack' when 'tank' then 'Tank' else initcap(coalesce(r->>'category', 'Container')) end;
    cond := case when nullif(r->>'grade', '') is not null then 'Grade ' || (r->>'grade') end;
    update container_stock set container_no = cno, size = sz, type = ty, condition = coalesce(cond, condition), grade = r->>'grade',
        qty = 1, erp_synced_at = now(), updated_at = now()
      where erp_id = (r->>'erp_id')::uuid;
    if found then updated := updated + 1;
    else
      base := base + 1;
      insert into container_stock(category, source, erp_id, container_no, size, type, condition, grade, qty, price_kes, show, sort, erp_synced_at, checked_on)
      values ('container', 'erp', (r->>'erp_id')::uuid, cno, sz, ty, cond, r->>'grade', 1, null, true,
              case r->>'size' when '40' then 100 when '20' then 200 else 300 end + base, now(), current_date);
      added := added + 1;
    end if;
  end loop;
  update container_stock set qty = 0, updated_at = now() where source = 'erp' and qty > 0 and not (erp_id = any(ids));
  get diagnostics removed = row_count;
  update site_settings set value = jsonb_build_object('at', now(), 'in_feed', coalesce(array_length(ids, 1), 0), 'added', added, 'updated', updated, 'removed', removed)::text where key = 'erp_last_sync';
  return jsonb_build_object('in_feed', coalesce(array_length(ids, 1), 0), 'added', added, 'updated', updated, 'removed', removed);
end $$;
revoke execute on function public.stock_sync_apply(jsonb) from public, anon, authenticated;

-- staff: set one price for several containers at once (e.g. every 40 ft high cube grade A)
create or replace function public.stock_set_prices(_ids uuid[], _price numeric) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can do this'; end if;
  if _price is not null and _price <= 0 then raise exception 'Give a price above zero, or clear it'; end if;
  update container_stock set price_kes = _price, updated_at = now() where id = any(_ids);
  get diagnostics n = row_count; return n;
end $$;
grant execute on function public.stock_set_prices(uuid[], numeric) to authenticated;

create or replace function public.site_stock() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.sort, x.size, x.container_no), '[]'::jsonb) from (
    select s.id, s.category, s.also_on, s.size, s.type, s.condition, s.grade, s.container_no, s.source, s.price_kes as price, s.notes, s.details, s.photos, s.sort, s.checked_on,
      greatest(0, s.qty - coalesce((select sum(o.qty) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()), 0))::int as available,
      (select min(o.hold_until) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()) as held_until
    from container_stock s where s.show and s.qty > 0) x;
$$;
grant execute on function public.site_stock() to anon, authenticated;

-- the order now names the exact container on the invoice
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
  nm := concat_ws(' · ', s.size, s.type, s.condition, case when s.container_no is not null then 'Container ' || s.container_no end);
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

grant execute on function public.site_stock_order(uuid, text, int, text, text, text, boolean, text, text, text, text, jsonb) to anon, authenticated;

-- wake the ERP sync (every 15 minutes, and from Admin › Container stock › Sync now)
create or replace function public.erp_sync_kick() returns void language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'media_optimize_secret' limit 1;
  if s is null then return; end if;
  perform net.http_post(url := 'https://llzifrmwczpejiagqltx.supabase.co/functions/v1/erp-sync', body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-media-secret', s), timeout_milliseconds := 30000);
end $$;
revoke execute on function public.erp_sync_kick() from public, anon, authenticated;
select cron.unschedule('erp-stock-sync') where exists (select 1 from cron.job where jobname = 'erp-stock-sync');
select cron.schedule('erp-stock-sync', '*/15 * * * *', 'select public.erp_sync_kick()');
