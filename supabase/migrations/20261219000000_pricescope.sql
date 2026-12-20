-- PriceScope database schema for Supabase
-- Run with: supabase db push   (or paste into the SQL editor)

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Settings shared by the website, the program and the admin panel
-- keys: 'pricing' (plans and prices), 'contact' (footer contact info)
-- ---------------------------------------------------------------
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------
-- Customer accounts (one per signed-up business, id = auth user id)
-- ---------------------------------------------------------------
create table if not exists public.accounts (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               text not null default '',
  company             text not null default '',
  name                text not null default '',
  sector              text not null default '',
  plan                text not null default 'growth',
  cycle               text not null default 'monthly' check (cycle in ('monthly','yearly')),
  status              text not null default 'pending'
                      check (status in ('pending','trial','active','past_due','cancelled','suspended')),
  amount              numeric(12,2) not null default 0,
  currency            text not null default '$',
  trial_ends          timestamptz,
  renews              timestamptz,
  stripe_customer     text,
  stripe_subscription text,
  created_at          timestamptz not null default now()
);

-- an account may use the program while its trial runs or its subscription is paid
create or replace function public.account_active(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.accounts a
    where a.id = uid
      and (a.status = 'active' or (a.status = 'trial' and coalesce(a.trial_ends, now()) > now()))
  );
$$;

-- new auth user -> pending account, filled from the sign-up form metadata
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.accounts (id, email, company, name, sector, plan, cycle)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    left(coalesce(m->>'company', ''), 120),
    left(coalesce(m->>'name', ''), 120),
    left(coalesce(m->>'sector', ''), 20),
    coalesce(nullif(m->>'plan', ''), 'growth'),
    case when m->>'cycle' = 'yearly' then 'yearly' else 'monthly' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------
-- Workspace: the program's own data (competitors, products, links,
-- alarm rules). Prices found by the checker go to price_history.
-- ---------------------------------------------------------------
create table if not exists public.workspaces (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  last_check timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.price_history (
  id         bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  product_id text not null,
  t          timestamptz not null default now(),
  me         numeric(14,2),
  c          jsonb not null default '{}'::jsonb,   -- {competitorId: price}
  source     text not null default 'user'          -- user | check
);
create index if not exists price_history_acc_prod_t on public.price_history (account_id, product_id, t desc);

create table if not exists public.notifications (
  id         text primary key default gen_random_uuid()::text,
  account_id uuid not null references public.accounts(id) on delete cascade,
  ts         timestamptz not null default now(),
  type       text not null,
  payload    jsonb not null default '{}'::jsonb,
  read       boolean not null default false
);
create index if not exists notifications_acc_ts on public.notifications (account_id, ts desc);

-- Web Push subscriptions of the customer's phones and computers
create table if not exists public.push_subscriptions (
  id         bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  device     text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id         bigint generated always as identity primary key,
  account_id uuid references public.accounts(id) on delete set null,
  company    text not null default '',
  plan       text not null default '',
  cycle      text not null default 'monthly',
  amount     numeric(12,2) not null default 0,
  currency   text not null default '$',
  kind       text not null default 'new',   -- trial | new | renewal | change | admin | refund
  ref        text unique,                   -- Stripe invoice id
  ts         timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Plan limits are enforced in the database, not only in the browser
-- ---------------------------------------------------------------
create or replace function public.plan_of(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p from public.settings s, jsonb_array_elements(s.value->'plans') p
      where s.key = 'pricing' and p->>'id' = (select plan from public.accounts where id = uid)),
    (select p from public.settings s, jsonb_array_elements(s.value->'plans') p
      where s.key = 'pricing' order by (p->>'monthly')::numeric desc limit 1)
  );
$$;

-- security invoker on purpose: current_user is the caller's role (authenticated / service_role)
create or replace function public.check_workspace_limits() returns trigger
language plpgsql set search_path = public as $$
declare
  pl jsonb := public.plan_of(new.account_id);
  np int := coalesce(jsonb_array_length(new.data->'products'), 0);
  nc int := coalesce(jsonb_array_length(new.data->'competitors'), 0);
begin
  new.updated_at := now();
  if pl is null or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if np > coalesce((pl->>'products')::int, 1000000) then
    raise exception 'plan_limit_products' using errcode = 'P0001';
  end if;
  if nc > coalesce((pl->>'competitors')::int, 1000000) then
    raise exception 'plan_limit_competitors' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists workspace_limits on public.workspaces;
create trigger workspace_limits before insert or update on public.workspaces
  for each row execute function public.check_workspace_limits();

-- ---------------------------------------------------------------
-- Admin actions (security definer, checked with is_admin())
-- ---------------------------------------------------------------
create or replace function public.admin_update_account(target uuid, patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update public.accounts set
    plan     = coalesce(patch->>'plan', plan),
    cycle    = coalesce(patch->>'cycle', cycle),
    status   = coalesce(patch->>'status', status),
    amount   = coalesce((patch->>'amount')::numeric, amount),
    currency = coalesce(patch->>'currency', currency),
    company  = coalesce(patch->>'company', company),
    name     = coalesce(patch->>'name', name)
  where id = target;
end $$;

create or replace function public.admin_delete_account(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  delete from auth.users where id = target;   -- cascades to the account and all its data
end $$;

-- ---------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------
alter table public.settings           enable row level security;
alter table public.admins             enable row level security;
alter table public.accounts           enable row level security;
alter table public.workspaces         enable row level security;
alter table public.price_history      enable row level security;
alter table public.notifications      enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.payments           enable row level security;

drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_admin on public.settings;
create policy settings_admin on public.settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select to authenticated using (user_id = auth.uid());

drop policy if exists accounts_read on public.accounts;
create policy accounts_read on public.accounts for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists accounts_update_self on public.accounts;
create policy accounts_update_self on public.accounts for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists ws_read on public.workspaces;
create policy ws_read on public.workspaces for select to authenticated
  using (account_id = auth.uid() or public.is_admin());
drop policy if exists ws_insert on public.workspaces;
create policy ws_insert on public.workspaces for insert to authenticated
  with check (account_id = auth.uid() and public.account_active(auth.uid()));
drop policy if exists ws_update on public.workspaces;
create policy ws_update on public.workspaces for update to authenticated
  using (account_id = auth.uid() and public.account_active(auth.uid()))
  with check (account_id = auth.uid());

drop policy if exists ph_read on public.price_history;
create policy ph_read on public.price_history for select to authenticated using (account_id = auth.uid());
drop policy if exists ph_write on public.price_history;
create policy ph_write on public.price_history for insert to authenticated
  with check (account_id = auth.uid() and public.account_active(auth.uid()));
drop policy if exists ph_delete on public.price_history;
create policy ph_delete on public.price_history for delete to authenticated using (account_id = auth.uid());

drop policy if exists ntf_read on public.notifications;
create policy ntf_read on public.notifications for select to authenticated using (account_id = auth.uid());
drop policy if exists ntf_insert on public.notifications;
create policy ntf_insert on public.notifications for insert to authenticated
  with check (account_id = auth.uid() and public.account_active(auth.uid()));
drop policy if exists ntf_update on public.notifications;
create policy ntf_update on public.notifications for update to authenticated
  using (account_id = auth.uid()) with check (account_id = auth.uid());
drop policy if exists ntf_delete on public.notifications;
create policy ntf_delete on public.notifications for delete to authenticated using (account_id = auth.uid());

drop policy if exists push_read on public.push_subscriptions;
create policy push_read on public.push_subscriptions for select to authenticated using (account_id = auth.uid());
drop policy if exists push_insert on public.push_subscriptions;
create policy push_insert on public.push_subscriptions for insert to authenticated
  with check (account_id = auth.uid() and public.account_active(auth.uid()));
drop policy if exists push_delete on public.push_subscriptions;
create policy push_delete on public.push_subscriptions for delete to authenticated using (account_id = auth.uid());

drop policy if exists pay_read on public.payments;
create policy pay_read on public.payments for select to authenticated
  using (account_id = auth.uid() or public.is_admin());

-- Column privileges: customers may only change harmless fields themselves.
-- Plan, status and prices change through Stripe (Edge Functions) or admin functions.
revoke all on public.accounts from anon, authenticated;
grant select on public.accounts to authenticated;
grant update (company, name, sector) on public.accounts to authenticated;

revoke all on public.workspaces from anon, authenticated;
grant select on public.workspaces to authenticated;
grant insert (account_id, data) on public.workspaces to authenticated;
grant update (data) on public.workspaces to authenticated;

revoke all on public.price_history from anon, authenticated;
grant select, delete on public.price_history to authenticated;
grant insert (account_id, product_id, t, me, c) on public.price_history to authenticated;

revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant insert (id, account_id, ts, type, payload, read) on public.notifications to authenticated;
grant update (read) on public.notifications to authenticated;

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (account_id, endpoint, p256dh, auth, device) on public.push_subscriptions to authenticated;

revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

revoke all on public.settings from anon, authenticated;
grant select on public.settings to anon, authenticated;
grant insert, update, delete on public.settings to authenticated;

revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

revoke all on function public.admin_update_account(uuid, jsonb) from public, anon;
revoke all on function public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_update_account(uuid, jsonb) to authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- ---------------------------------------------------------------
-- Default settings (the admin panel edits these)
-- ---------------------------------------------------------------
insert into public.settings (key, value) values
('pricing', '{
  "v": 2, "rev": 3, "currency": "$", "trialDays": 7, "compareAdd": 5,
  "plans": [
    {"id":"basic","monthly":10,"yearly":99.99,"products":50,"competitors":3,"freq":"daily",
     "features":{"smart":false,"reports":false,"ai":false,"api":false,"startup":false,"stores":true},"extras":[]},
    {"id":"growth","monthly":20,"yearly":219.99,"products":500,"competitors":10,"freq":"hourly",
     "features":{"smart":true,"reports":true,"ai":false,"api":false,"startup":true,"stores":true},"extras":[],"recommended":true},
    {"id":"pro","monthly":30,"yearly":299.99,"products":10000,"competitors":999,"freq":"15min",
     "features":{"smart":true,"reports":true,"ai":true,"api":true,"startup":true,"stores":true},"extras":[]}
  ]}'::jsonb),
('contact', '{
  "email": "info@pricescope.app", "phone": "+90 212 000 00 00", "whatsapp": "",
  "address": "İstanbul, Türkiye", "hours": "Pzt–Cum 09:00–18:00",
  "instagram": "", "linkedin": "", "x": ""}'::jsonb)
on conflict (key) do nothing;

-- live updates in the program when the checker writes a new alert
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
