-- 319: ready-made units for sale alongside dry containers (a 20 ft studio house, a 20 or 40 ft office, 40 ft five-door stalls…).
-- Same shop, same reserve / buy and proforma invoice; a unit just has a category and a longer description of what is fitted.
alter table public.container_stock add column if not exists category text not null default 'container';
alter table public.container_stock drop constraint if exists container_stock_category_check;
alter table public.container_stock add constraint container_stock_category_check check (category in ('container', 'unit'));
alter table public.container_stock add column if not exists details text;
alter table public.container_stock drop constraint if exists container_stock_details_check;
alter table public.container_stock add constraint container_stock_details_check check (details is null or length(details) <= 1200);

create or replace function public.site_stock() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.sort, x.size), '[]'::jsonb) from (
    select s.id, s.category, s.size, s.type, s.condition, s.price_kes as price, s.notes, s.details, s.photos, s.sort, s.checked_on,
      greatest(0, s.qty - coalesce((select sum(o.qty) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()), 0))::int as available,
      (select min(o.hold_until) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()) as held_until
    from container_stock s where s.show and s.qty > 0) x;
$$;
grant execute on function public.site_stock() to anon, authenticated;

-- a ready-made unit can also be listed on one more brand page (a studio house on Pods & Cabins, say)
alter table public.container_stock add column if not exists also_on text;
alter table public.container_stock drop constraint if exists container_stock_also_on_check;
alter table public.container_stock add constraint container_stock_also_on_check check (also_on is null or also_on in ('aframes', 'cabins', 'steel'));
create or replace function public.site_stock() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.sort, x.size), '[]'::jsonb) from (
    select s.id, s.category, s.also_on, s.size, s.type, s.condition, s.price_kes as price, s.notes, s.details, s.photos, s.sort, s.checked_on,
      greatest(0, s.qty - coalesce((select sum(o.qty) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()), 0))::int as available,
      (select min(o.hold_until) from stock_orders o where o.stock_id = s.id and o.status = 'held' and o.hold_until > now()) as held_until
    from container_stock s where s.show and s.qty > 0) x;
$$;
grant execute on function public.site_stock() to anon, authenticated;
