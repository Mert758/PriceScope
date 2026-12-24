-- Monthly payments through the admin's own Shopify store: the customer buys the plan's subscription product there,
-- Shopify reports every paid order (shopify-webhook function) and each one extends the account by one period. Additive.
alter table public.accounts drop constraint if exists accounts_pay_method;
alter table public.accounts add constraint accounts_pay_method check (pay_method in ('card', 'transfer', 'shopify'));
alter table public.accounts add column if not exists shopify_customer text;
create index if not exists accounts_shopify_customer on public.accounts (shopify_customer);

-- only orders that contain a PriceScope plan are kept; other orders of the shop are never stored
create table if not exists public.shopify_orders (
  id         text primary key,
  name       text not null default '',            -- the order number the buyer sees, e.g. #1001
  email      text not null default '',
  customer   text not null default '',
  plan       text not null,
  cycle      text not null default 'monthly' check (cycle in ('monthly', 'yearly')),
  amount     numeric(12,2) not null default 0,
  currency   text not null default '',
  account_id uuid references public.accounts(id) on delete set null,   -- null = no matching account yet
  refunded   numeric(12,2) not null default 0,
  ts         timestamptz not null default now()
);
create index if not exists shopify_orders_open on public.shopify_orders (lower(email)) where account_id is null;
alter table public.shopify_orders enable row level security;
revoke all on public.shopify_orders from anon, authenticated;
grant select on public.shopify_orders to authenticated;
drop policy if exists so_admin on public.shopify_orders;
create policy so_admin on public.shopify_orders for select to authenticated using (public.is_admin());

-- gives one paid order to one account: plan of the bought product, one more period
create or replace function public.shopify_apply(oid text, aid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare o public.shopify_orders; a public.accounts; start timestamptz;
begin
  select * into o from public.shopify_orders where id = oid for update;
  if o.id is null or o.account_id is not null or o.refunded > 0 then return false; end if;
  select * into a from public.accounts where id = aid for update;
  if a.id is null or a.comp then return false; end if;
  start := now();
  if a.status = 'trial' and a.trial_ends > start then start := a.trial_ends;                        -- paid during the free trial: nothing is lost
  elsif a.status = 'active' and a.pay_method = 'shopify' and a.plan = o.plan and a.renews > start then start := a.renews; end if;
  update public.shopify_orders set account_id = aid where id = oid;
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

-- a paid order arrived: store it once and find its account (same Shopify customer as before, otherwise the same e-mail)
create or replace function public.shopify_record(o jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  insert into public.shopify_orders (id, name, email, customer, plan, cycle, amount, currency, ts)
  values (o->>'id', coalesce(o->>'name', ''), lower(trim(coalesce(o->>'email', ''))), coalesce(o->>'customer', ''), o->>'plan', o->>'cycle',
          (o->>'amount')::numeric, coalesce(o->>'currency', ''), coalesce((o->>'ts')::timestamptz, now()))
  on conflict (id) do nothing;
  if not found then return 'known'; end if;   -- Shopify repeats notifications
  if coalesce(o->>'customer', '') <> '' then select id into aid from public.accounts where shopify_customer = o->>'customer' limit 1; end if;
  if aid is null and coalesce(o->>'email', '') <> '' then select id into aid from public.accounts where email = lower(trim(o->>'email')) order by created_at limit 1; end if;
  if aid is not null and public.shopify_apply(o->>'id', aid) then return 'applied'; end if;
  return 'unmatched';
end $$;

-- the customer paid with another e-mail address: order number + that address connect the order
create or replace function public.shopify_claim(aid uuid, em text, num text) returns boolean
language plpgsql security definer set search_path = public as $$
declare oid text;
begin
  select id into oid from public.shopify_orders
   where account_id is null and refunded = 0 and email <> '' and email = lower(trim(em)) and ltrim(lower(name), '#') = ltrim(lower(trim(num)), '#') limit 1;
  return oid is not null and public.shopify_apply(oid, aid);
end $$;

create or replace function public.shopify_refund(oid text, amt numeric) returns void
language plpgsql security definer set search_path = public as $$
declare o public.shopify_orders;
begin
  update public.shopify_orders set refunded = refunded + greatest(amt, 0) where id = oid returning * into o;
  if o.id is null or o.account_id is null then return; end if;
  insert into public.payments (account_id, company, plan, cycle, amount, currency, kind)
    select o.account_id, company, o.plan, o.cycle, -amt, o.currency, 'refund' from public.accounts where id = o.account_id;
  -- the latest payment was returned in full: access ends
  if o.refunded >= o.amount and not exists (select 1 from public.shopify_orders where account_id = o.account_id and ts > o.ts and refunded < amount) then
    update public.accounts set status = 'past_due', renews = now() where id = o.account_id and status = 'active' and pay_method = 'shopify';
  end if;
end $$;

-- no new payment 3 days after the paid period: access ends until the next order (called by the scheduled price check)
create or replace function public.shopify_expire() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.accounts set status = 'past_due' where pay_method = 'shopify' and status = 'active' and not comp and renews < now() - interval '3 days';
  get diagnostics n = row_count; return n;
end $$;

-- the Shopify customer id stays private to the owner, like the other payment ids
create or replace function public.org_account() returns jsonb
language sql stable security definer set search_path = public as $$
  select (to_jsonb(a) - 'stripe_customer' - 'stripe_subscription' - 'paddle_customer' - 'paddle_subscription' - 'shopify_customer' - 'startup')
         || jsonb_build_object('role', m.role)
  from public.org_members m join public.accounts a on a.id = m.account_id where m.user_id = auth.uid();
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('shopify_apply', 'shopify_record', 'shopify_claim', 'shopify_refund', 'shopify_expire') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
