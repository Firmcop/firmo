-- 329: what kind of picture each design image is (Photo, 3D render, Floor plan, AI illustration), set in Admin › New design from photos.
-- Format: {"<image url>": {"label": "Photo"|"3D render"|"Floor plan"|"AI illustration", "view": "exterior"|"interior"|"plan"}}
alter table public.catalog_products add column if not exists image_kinds jsonb not null default '{}'::jsonb;
grant select (image_kinds) on public.catalog_products to anon, authenticated;
