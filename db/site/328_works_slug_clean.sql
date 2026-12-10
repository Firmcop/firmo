-- 328: project web addresses are lower-case words and dashes only. One project had its page title typed into the address box.
update public.social_posts set source_slug = '40ft-one-bedroom-house-nanyuki' where source_slug = 'Deluxe 40ft Container Home in Nanyuki, Kenya | Firmcop';
update public.works set slug = '40ft-one-bedroom-house-nanyuki', updated_at = now() where slug = 'Deluxe 40ft Container Home in Nanyuki, Kenya | Firmcop';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'works_slug_ok') then
    alter table public.works add constraint works_slug_ok check (slug ~ '^[a-z0-9][a-z0-9-]{0,120}$'); end if;
end $$;
