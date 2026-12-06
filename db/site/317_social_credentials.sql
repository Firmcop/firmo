-- Social connections set up from Admin › Social instead of the Supabase dashboard.
-- Keys live in Supabase Vault (encrypted). Admins can set or clear them but never read them back;
-- only the social-publish function (service role) can read them.
create or replace function public.social_store_secret(_name text, _value text) returns void
language plpgsql security definer set search_path = public, vault as $$
declare vname text := 'social_' || lower(_name); sid uuid;
begin
  if _name not in ('META_PAGE_ID', 'META_PAGE_TOKEN', 'META_IG_USER_ID', 'META_APP_ID', 'META_APP_SECRET', 'BUFFER_API_KEY') then raise exception 'Unknown connection setting'; end if;
  select id into sid from vault.secrets where name = vname;
  if coalesce(trim(_value), '') = '' then
    if sid is not null then delete from vault.secrets where id = sid; end if;
  elsif sid is null then perform vault.create_secret(trim(_value), vname, 'Firmcop social: ' || _name);
  else perform vault.update_secret(sid, trim(_value), vname, 'Firmcop social: ' || _name);
  end if;
end $$;
revoke all on function public.social_store_secret(text, text) from public, anon, authenticated;
grant execute on function public.social_store_secret(text, text) to service_role;

-- admins, from the admin page
create or replace function public.social_set_secret(_name text, _value text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not ds_is_admin() then raise exception 'Only an admin can change social connections'; end if;
  perform public.social_store_secret(_name, _value);
  return public.social_secret_status();
end $$;
revoke all on function public.social_set_secret(text, text) from public, anon;
grant execute on function public.social_set_secret(text, text) to authenticated;

-- what is set, never the value (IDs are not secret and are shown in full; keys show their last 4 characters)
create or replace function public.social_secret_status() returns jsonb
language plpgsql security definer set search_path = public, vault as $$
declare out jsonb := '{}'::jsonb; r record;
begin
  if not ds_is_staff() then raise exception 'Only Firmcop staff can see social connections'; end if;
  for r in select upper(substr(s.name, 8)) k, d.decrypted_secret v, s.updated_at from vault.secrets s join vault.decrypted_secrets d on d.id = s.id where s.name like 'social\_%' loop
    out := out || jsonb_build_object(r.k, jsonb_build_object('set', true, 'updated_at', r.updated_at,
      'shown', case when r.k in ('META_PAGE_ID', 'META_IG_USER_ID', 'META_APP_ID') then r.v else '…' || right(r.v, 4) end));
  end loop;
  return out;
end $$;
revoke all on function public.social_secret_status() from public, anon;
grant execute on function public.social_secret_status() to authenticated;

-- the publisher reads them
create or replace function public.social_get_secrets() returns jsonb
language sql security definer set search_path = public, vault as $$
  select coalesce(jsonb_object_agg(upper(substr(name, 8)), decrypted_secret), '{}'::jsonb) from vault.decrypted_secrets where name like 'social\_%';
$$;
revoke all on function public.social_get_secrets() from public, anon, authenticated;
grant execute on function public.social_get_secrets() to service_role;
