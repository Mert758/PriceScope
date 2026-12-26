-- Customers can close their account. Additive.
-- An order opens one account once: after that account is closed the same order number can't open another one.
alter table public.shopify_orders add column if not exists used boolean not null default false;
update public.shopify_orders set used = true where account_id is not null and not used;

create or replace function public.shopify_apply(oid text, aid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare o public.shopify_orders; a public.accounts; start timestamptz;
begin
  select * into o from public.shopify_orders where id = oid for update;
  if o.id is null or o.account_id is not null or o.used or o.refunded > 0 then return false; end if;
  select * into a from public.accounts where id = aid for update;
  if a.id is null or a.comp then return false; end if;
  start := now();
  if a.status = 'trial' and a.trial_ends > start then start := a.trial_ends;                        -- paid during the free trial: nothing is lost
  elsif a.status = 'active' and a.pay_method = 'shopify' and a.plan = o.plan and a.renews > start then start := a.renews; end if;
  update public.shopify_orders set account_id = aid, used = true where id = oid;
  update public.accounts set plan = o.plan, cycle = o.cycle, amount = o.amount, currency = o.currency, pay_method = 'shopify',
    shopify_customer = coalesce(nullif(o.customer, ''), shopify_customer), launch = null,
    status = case when a.status = 'suspended' then 'suspended' else 'active' end,                   -- never lifts a suspension
    renews = start + case when o.cycle = 'yearly' then interval '1 year' else interval '1 month' end
   where id = aid;
  insert into public.payments (account_id, company, plan, cycle, amount, currency, kind, ref, ts)
  values (aid, a.company, o.plan, o.cycle, o.amount, o.currency,
    case when exists (select 1 from public.payments where account_id = aid and ref like 'shopify-%') then 'renewal' else 'new' end, 'shopify-' || oid, o.ts)
  on conflict (ref) do nothing;
  return true;
end $$;
revoke all on function public.shopify_apply(text, uuid) from public, anon, authenticated;
grant execute on function public.shopify_apply(text, uuid) to service_role;

-- closed accounts leave only a hash of the e-mail address, so the free trial can't be taken again and again
create table if not exists public.closed_accounts (email_hash text primary key, closed_at timestamptz not null default now());
alter table public.closed_accounts enable row level security;   -- no policies: only the server uses it
revoke all on public.closed_accounts from anon, authenticated;
