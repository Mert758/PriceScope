-- The site owner's account: admin + free Pro forever (not counted as a customer).
-- Before running on a NEW project, replace OWNER_EMAIL@example.com with the site owner's e-mail (already applied to the live project).
-- Applies now if the user already exists, and automatically when they sign up.
-- The password is never stored here: create the user with Sign up (or Authentication → Add user).

create or replace function public.grant_owner(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.admins (user_id) values (uid) on conflict do nothing;
  insert into public.accounts (id, email, company, name)
    select u.id, lower(coalesce(u.email, '')), 'PriceScope', 'Admin' from auth.users u where u.id = uid
  on conflict (id) do nothing;
  update public.accounts set plan = 'pro', cycle = 'monthly', status = 'active', comp = true, amount = 0,
         trial_ends = null, renews = null, startup = null, launch = null
   where id = uid;
end $$;
revoke all on function public.grant_owner(uuid) from public, anon, authenticated;

create or replace function public.owner_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- only once the address is confirmed, so nobody can claim it by signing up first
  if lower(new.email) = 'OWNER_EMAIL@example.com' and new.email_confirmed_at is not null then perform public.grant_owner(new.id); end if;
  return new;
end $$;

-- runs after on_auth_user_created (triggers fire in name order)
drop trigger if exists zz_owner_admin on auth.users;
create trigger zz_owner_admin after insert or update of email_confirmed_at on auth.users
  for each row execute function public.owner_on_signup();

select public.grant_owner(id) from auth.users where lower(email) = 'OWNER_EMAIL@example.com' and email_confirmed_at is not null;
