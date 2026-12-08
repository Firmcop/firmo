-- 323: brochure downloads. The PDF itself is built by /api/brochure from the published designs; asking for it saves a lead
-- (kind info_pack, source brochure) so staff can follow up, and emails the link when the visitor gives an email address.
create or replace function public.site_brochure_request(_brand text, _name text, _phone text default null, _email text default null, _page text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare digits text := regexp_replace(coalesce(_phone, ''), '\D', '', 'g'); e text := lower(nullif(trim(coalesce(_email, '')), '')); lid uuid; url text; site text; nm text;
begin
  if _brand not in ('containers', 'aframes', 'cabins', 'steel') then raise exception 'brand: Choose a brochure'; end if;
  if coalesce(length(trim(_name)), 0) = 0 then raise exception 'name: Please give your name'; end if;
  if length(digits) < 9 and e is null then raise exception 'phone: Give a phone number or an email address'; end if;
  if e is not null and e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email: Please check the email address'; end if;
  if length(digits) > 0 and (length(digits) < 9 or length(digits) > 15) then raise exception 'phone: Please check the phone number'; end if;
  if (select count(*) from leads where context->>'source' = 'brochure' and created_at > now() - interval '10 minutes') > 40 then raise exception 'name: Please try again in a few minutes'; end if;
  nm := case _brand when 'containers' then 'Containers' when 'aframes' then 'A-Frames' when 'cabins' then 'Pods & Cabins' else 'Steel Structures' end;
  select rtrim(coalesce(nullif(value, ''), 'https://firmcop2-studio.vercel.app'), '/') into site from site_settings where key = 'email_site_url';
  url := coalesce(site, 'https://firmcop2-studio.vercel.app') || '/api/brochure?brand=' || _brand;
  insert into leads(kind, name, phone, email, message, page, context)
  values ('info_pack', left(trim(_name), 200), nullif(left(trim(coalesce(_phone, '')), 40), ''), e, 'Downloaded the ' || nm || ' brochure', left(_page, 200),
          jsonb_build_object('source', 'brochure', 'brand', _brand, 'ref_name', nm || ' brochure'))
  returning id into lid;
  insert into lead_events(lead_id, kind, note) values (lid, 'created', 'Brochure download · ' || nm);
  if e is not null then perform email_queue('brochure', e, jsonb_build_object('name', trim(_name), 'brand', nm, 'url', url), nm || ' brochure', lid, false); end if;
  return jsonb_build_object('url', url);
end $$;
grant execute on function public.site_brochure_request(text, text, text, text, text) to anon, authenticated;

-- brochure leads get the brochure email from the function above, not the general "we have your request" one
create or replace function public.email_on_lead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or coalesce(new.context->>'source', '') in ('stock', 'brochure') then return new; end if;
  perform email_queue('request_received', new.email, jsonb_build_object('code', new.code, 'name', new.name, 'kind', new.kind,
    'ref_name', new.context->>'ref_name', 'brand', new.context->>'brand', 'message', left(coalesce(new.message, ''), 600)), new.code, new.id);
  return new;
end $$;
