-- Is there room for a new customer? (Admin → Settings → customer limit). Lets the checkout say "full" before an account is made.
create or replace function public.capacity_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value->>'maxCustomers')::int from public.admin_settings where key = 'limits'), 0) <= 0
      or (select count(*) from public.accounts where status in ('trial', 'active') and not coalesce(comp, false))
         < (select (value->>'maxCustomers')::int from public.admin_settings where key = 'limits');
$$;
grant execute on function public.capacity_ok() to anon, authenticated;
