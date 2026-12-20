-- Admin sign-in with a user name in the normal login form.
-- The user name is kept in admin_settings (key 'login'); the password stays the admin account's own Supabase password.
-- admin_login_email(u) returns the e-mail of the first admin only when u matches the user name exactly
-- (case-insensitive), so the user name works as an extra secret and no e-mail is exposed otherwise.

create or replace function public.admin_login_email(u text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare want text; em text;
begin
  select coalesce(value->>'user', 'PriceScope.Admin102030') into want from public.admin_settings where key = 'login';
  want := coalesce(want, 'PriceScope.Admin102030');
  if u is null or lower(trim(u)) <> lower(want) then return null; end if;
  select au.email into em from public.admins a join auth.users au on au.id = a.user_id order by a.created_at limit 1;
  return em;
end $$;
revoke all on function public.admin_login_email(text) from public;
grant execute on function public.admin_login_email(text) to anon, authenticated;

create or replace function public.admin_set_login(u text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins where user_id = auth.uid()) then raise exception 'not admin'; end if;
  if u is null or length(trim(u)) < 4 or position('@' in u) > 0 then raise exception 'bad user name'; end if;
  insert into public.admin_settings(key, value, updated_at) values ('login', jsonb_build_object('user', trim(u)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.admin_set_login(text) from public;
grant execute on function public.admin_set_login(text) to authenticated;
