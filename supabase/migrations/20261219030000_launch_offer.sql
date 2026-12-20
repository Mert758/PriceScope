-- PriceScope v6: launch offer for the first customers (e.g. 15% off the first 3 monthly payments).
-- Safe to run more than once.

alter table public.accounts add column if not exists launch jsonb;   -- {pct, months, until}; set by the billing function only

-- default settings for the offer (the admin panel edits them under Prices)
update public.settings
   set value = value || '{"launch":{"enabled":true,"pct":15,"months":3,"limit":100}}'::jsonb, updated_at = now()
 where key = 'pricing' and not (value ? 'launch');

-- how many places are still free (shown on the public pricing page; returns only a number)
create or replace function public.launch_spots_left() returns int
language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select (value->'launch'->>'limit')::int from public.settings where key = 'pricing'), 0)
    - (select count(*)::int from public.accounts
        where launch is not null and status in ('trial', 'active', 'past_due', 'suspended', 'cancelled')));
$$;
revoke all on function public.launch_spots_left() from public;
grant execute on function public.launch_spots_left() to anon, authenticated;
