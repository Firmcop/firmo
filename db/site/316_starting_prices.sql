-- Approved starting prices for standard designs. Only a price an admin has approved is shown on the website,
-- always with what it covers. The engine's base_price stays an internal estimate and is never shown.
alter table public.catalog_products add column if not exists price_from_kes numeric(12,0) check (price_from_kes is null or price_from_kes > 0);
alter table public.catalog_products add column if not exists price_scope text;
alter table public.catalog_products add column if not exists price_approved_at timestamptz;
alter table public.catalog_products add column if not exists price_approved_by uuid;

create or replace function public.site_set_starting_price(_slug text, _price numeric, _scope text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.catalog_products;
begin
  if not ds_is_admin() then raise exception 'Only an admin can approve prices'; end if;
  if _price is not null and (_price < 10000 or _price > 500000000) then raise exception 'price: Enter the starting price in Kenya shillings'; end if;
  if _price is not null and length(trim(coalesce(_scope, ''))) < 15 then raise exception 'scope: Say what the starting price includes'; end if;
  update public.catalog_products set
    price_from_kes = _price,
    price_scope = case when _price is null then null else left(trim(_scope), 400) end,
    price_approved_at = case when _price is null then null else now() end,
    price_approved_by = case when _price is null then null else auth.uid() end,
    updated_at = now()
  where slug = _slug returning * into r;
  if not found then raise exception 'That design is gone'; end if;
  return jsonb_build_object('slug', r.slug, 'price_from_kes', r.price_from_kes, 'approved_at', r.price_approved_at);
end $$;
revoke all on function public.site_set_starting_price(text, numeric, text) from public, anon;
grant execute on function public.site_set_starting_price(text, numeric, text) to authenticated;
