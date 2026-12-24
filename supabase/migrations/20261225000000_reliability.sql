-- Fixes from the big bug hunt. Additive; the previous website and functions keep working.

-- 1. Price checks: only one at a time per account, and long ones continue in the next run
alter table public.workspaces add column if not exists check_started timestamptz;
alter table public.workspaces add column if not exists check_pending boolean not null default false;
alter table public.link_status add column if not exists url text;   -- the address that was read: another address is another product
create or replace function public.claim_check(aid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.workspaces set check_started = now() where account_id = aid and (check_started is null or check_started < now() - interval '6 minutes');
  return found;
end $$;

-- 2. A browser that has been open for a while sends old competitor prices along with the user's own new price.
--    Prices that are read from the shops always come from the newest record, and a wrong computer clock can't write into the future.
create or replace function public.price_history_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare prev public.price_history; k text;
begin
  if auth.uid() is null then return new; end if;
  new.t := least(coalesce(new.t, now()), now());
  select * into prev from public.price_history where account_id = new.account_id and product_id = new.product_id order by t desc limit 1;
  if prev.id is null or new.t < prev.t then return new; end if;
  for k in select cid from public.link_status where account_id = new.account_id and product_id = new.product_id and status in ('ok', 'out') loop
    if new.c ? k and prev.c ? k then new.c := jsonb_set(new.c, array[k], prev.c->k); end if;
  end loop;
  return new;
end $$;
drop trigger if exists price_history_user on public.price_history;
create trigger price_history_user before insert on public.price_history for each row execute function public.price_history_user();

-- 3. Shopify repeats notifications: every refund counts once
drop function if exists public.shopify_refund(text, numeric);
create or replace function public.shopify_refund(oid text, amt numeric, rid text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.shopify_orders;
begin
  select * into o from public.shopify_orders where id = oid for update;
  if o.id is null or amt <= 0 or exists (select 1 from public.shopify_refunds where id = rid) then return; end if;
  insert into public.shopify_refunds (id, order_id) values (rid, oid);
  update public.shopify_orders set refunded = refunded + amt where id = oid returning * into o;
  if o.account_id is null then return; end if;
  insert into public.payments (account_id, company, plan, cycle, amount, currency, kind, ref)
    select o.account_id, company, o.plan, o.cycle, -amt, o.currency, 'refund', 'shopify-refund-' || rid from public.accounts where id = o.account_id;
  -- the latest payment was returned in full: access ends
  if o.refunded >= o.amount and not exists (select 1 from public.shopify_orders where account_id = o.account_id and ts > o.ts and refunded < amount) then
    update public.accounts set status = 'past_due', renews = now() where id = o.account_id and status = 'active' and pay_method = 'shopify';
  end if;
end $$;
create table if not exists public.shopify_refunds (id text primary key, order_id text not null references public.shopify_orders(id) on delete cascade, ts timestamptz not null default now());
alter table public.shopify_refunds enable row level security;   -- no policies: only the server uses it
revoke all on public.shopify_refunds from anon, authenticated;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('claim_check', 'price_history_user', 'shopify_refund') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- 4. Speed: the reading rules look up the user's organisation once per query instead of once per row
create or replace function public.org_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select auth.uid() where auth.uid() is not null union select account_id from public.org_members where user_id = auth.uid();
$$;
revoke all on function public.org_ids() from public, anon;
grant execute on function public.org_ids() to authenticated;
alter policy ph_read  on public.price_history  using (account_id in (select public.org_ids()));
alter policy ntf_read on public.notifications  using (account_id in (select public.org_ids()));
alter policy ls_read  on public.link_status    using (account_id in (select public.org_ids()) or (select public.is_admin()));
alter policy admins_self on public.admins      using (user_id = (select auth.uid()));
alter policy accounts_read on public.accounts  using (id = (select auth.uid()) or (select public.is_admin()));
alter policy accounts_update_self on public.accounts using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy push_read on public.push_subscriptions using (user_id = (select auth.uid()));
alter policy push_delete on public.push_subscriptions using (user_id = (select auth.uid()));
create index if not exists payments_account on public.payments (account_id);
create index if not exists push_subscriptions_account on public.push_subscriptions (account_id);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
create index if not exists shopify_orders_account on public.shopify_orders (account_id);
create index if not exists support_requests_account on public.support_requests (account_id);
create index if not exists code_redemptions_account on public.code_redemptions (account_id);
