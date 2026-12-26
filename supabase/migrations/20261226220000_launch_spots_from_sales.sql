-- The places left in the launch offer go down with every sale that used the Shopify discount code. Additive.
alter table public.shopify_orders add column if not exists codes text not null default '';   -- discount codes of the order, lower case, comma separated

create or replace function public.shopify_record(o jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  insert into public.shopify_orders (id, name, email, customer, plan, cycle, amount, currency, codes, ts)
  values (o->>'id', coalesce(o->>'name', ''), lower(trim(coalesce(o->>'email', ''))), coalesce(o->>'customer', ''), o->>'plan', o->>'cycle',
          (o->>'amount')::numeric, coalesce(o->>'currency', ''), lower(coalesce(o->>'codes', '')), coalesce((o->>'ts')::timestamptz, now()))
  on conflict (id) do nothing;
  if not found then return 'known'; end if;   -- Shopify repeats notifications
  if coalesce(o->>'customer', '') <> '' then select id into aid from public.accounts where shopify_customer = o->>'customer' limit 1; end if;
  if aid is null and coalesce(o->>'email', '') <> '' then select id into aid from public.accounts where email = lower(trim(o->>'email')) order by created_at limit 1; end if;
  if aid is not null and public.shopify_apply(o->>'id', aid) then return 'applied'; end if;
  return 'unmatched';
end $$;
revoke all on function public.shopify_record(jsonb) from public, anon, authenticated;
grant execute on function public.shopify_record(jsonb) to service_role;

-- one place per customer: monthly renewals with the same code don't take another one. Returns only a number.
create or replace function public.launch_spots_left() returns int
language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select (value->'launch'->>'limit')::int from public.settings where key = 'pricing'), 0)
    - (select count(*)::int from public.accounts
        where launch is not null and status in ('trial', 'active', 'past_due', 'suspended', 'cancelled'))
    - (select count(distinct coalesce(nullif(o.customer, ''), nullif(o.email, ''), o.id))::int
         from public.shopify_orders o, public.settings s
        where s.key = 'payment' and coalesce(s.value->'shopify'->>'code', '') <> ''
          and lower(s.value->'shopify'->>'code') = any (string_to_array(o.codes, ','))));
$$;
revoke all on function public.launch_spots_left() from public;
grant execute on function public.launch_spots_left() to anon, authenticated, service_role;
