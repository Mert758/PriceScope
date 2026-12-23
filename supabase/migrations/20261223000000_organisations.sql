-- Team accounts (roles, invitations), safe simultaneous editing, collection status per source, audit log,
-- discount codes and API keys. Additive: the previous website version keeps working on this database.

-- ---------------------------------------------------------------
-- 1. Organisation members. The organisation IS the customer account (accounts.id = its owner's user id).
--    Roles: owner (the account itself), admin, analyst, viewer. A user belongs to at most one organisation.
-- ---------------------------------------------------------------
create table if not exists public.org_members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  role       text not null check (role in ('admin', 'analyst', 'viewer')),
  email      text not null default '',
  name       text not null default '',
  created_at timestamptz not null default now(),
  check (user_id <> account_id)
);
create index if not exists org_members_account on public.org_members (account_id);

create table if not exists public.org_invites (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  email       text not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' and char_length(email) <= 200),
  role        text not null check (role in ('admin', 'analyst', 'viewer')),
  token_hash  text not null unique,              -- the link's secret itself is never stored
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz
);
create index if not exists org_invites_account on public.org_invites (account_id);

-- role of the signed-in user in an account (null = no access)
create or replace function public.org_role(aid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when aid = auth.uid() then 'owner'
              else (select role from public.org_members where user_id = auth.uid() and account_id = aid) end;
$$;
create or replace function public.org_can_edit(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.org_role(aid) in ('owner', 'admin', 'analyst'), false) and public.account_active(aid);
$$;
create or replace function public.org_is_admin(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.org_role(aid) in ('owner', 'admin'), false);
$$;

-- the account a team member works in. Payment ids and the startup application stay private to the owner.
create or replace function public.org_account() returns jsonb
language sql stable security definer set search_path = public as $$
  select (to_jsonb(a) - 'stripe_customer' - 'stripe_subscription' - 'paddle_customer' - 'paddle_subscription' - 'startup')
         || jsonb_build_object('role', m.role)
  from public.org_members m join public.accounts a on a.id = m.account_id where m.user_id = auth.uid();
$$;

-- how many people a plan allows (owner included); the admin panel can set "members" per plan
create or replace function public.team_limit(aid uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((pl->>'members')::int, case pl->>'id' when 'basic' then 1 when 'growth' then 3 else 10 end)
  from (select public.plan_of(aid) pl) x;
$$;

-- ---------------------------------------------------------------
-- 2. Audit log: written by the database itself, so it can't be skipped or edited from the browser
-- ---------------------------------------------------------------
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  account_id uuid references public.accounts(id) on delete cascade,   -- null = platform settings
  user_id    uuid,
  actor      text not null default '',
  action     text not null,
  detail     jsonb not null default '{}'::jsonb,
  ts         timestamptz not null default now()
);
create index if not exists audit_log_acc_ts on public.audit_log (account_id, ts desc);

create or replace function public.audit(aid uuid, act text, det jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.audit_log (account_id, user_id, actor, action, detail)
  values (aid, auth.uid(), coalesce((select email from auth.users where id = auth.uid()), 'system'), act, det);
end $$;

-- products / competitors added, removed or repriced in the shared workspace
create or replace function public.audit_workspace() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null or new.data = old.data then return null; end if;
  for r in
    with o as (select e->>'id' id, e->>'name' n, e->>'me' me from jsonb_array_elements(case when jsonb_typeof(old.data->'products') = 'array' then old.data->'products' else '[]' end) e),
         n as (select e->>'id' id, e->>'name' n, e->>'me' me from jsonb_array_elements(case when jsonb_typeof(new.data->'products') = 'array' then new.data->'products' else '[]' end) e),
         oc as (select e->>'id' id, e->>'name' n from jsonb_array_elements(case when jsonb_typeof(old.data->'competitors') = 'array' then old.data->'competitors' else '[]' end) e),
         nc as (select e->>'id' id, e->>'name' n from jsonb_array_elements(case when jsonb_typeof(new.data->'competitors') = 'array' then new.data->'competitors' else '[]' end) e)
    select 'product.add' act, jsonb_build_object('name', n.n) det from n where not exists (select 1 from o where o.id = n.id)
    union all select 'product.delete', jsonb_build_object('name', o.n) from o where not exists (select 1 from n where n.id = o.id)
    union all select 'product.price', jsonb_build_object('name', n.n, 'from', o.me, 'to', n.me) from n join o using (id) where n.me is distinct from o.me
    union all select 'competitor.add', jsonb_build_object('name', nc.n) from nc where not exists (select 1 from oc where oc.id = nc.id)
    union all select 'competitor.delete', jsonb_build_object('name', oc.n) from oc where not exists (select 1 from nc where nc.id = oc.id)
    limit 50
  loop
    perform public.audit(new.account_id, r.act, r.det);
  end loop;
  return null;
end $$;
drop trigger if exists workspace_audit on public.workspaces;
create trigger workspace_audit after update on public.workspaces for each row execute function public.audit_workspace();

create or replace function public.audit_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan is distinct from old.plan or new.status is distinct from old.status then
    perform public.audit(new.id, 'account.change', jsonb_build_object('plan', new.plan, 'plan_before', old.plan, 'status', new.status, 'status_before', old.status));
  end if;
  return null;
end $$;
drop trigger if exists account_audit on public.accounts;
create trigger account_audit after update on public.accounts for each row execute function public.audit_account();

create or replace function public.audit_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then perform public.audit(null, 'settings.' || new.key, '{}'); end if;
  return null;
end $$;
drop trigger if exists settings_audit on public.settings;
create trigger settings_audit after insert or update on public.settings for each row execute function public.audit_settings();

-- ---------------------------------------------------------------
-- 3. Invitations and member management (all rules checked here, not in the browser)
-- ---------------------------------------------------------------
create or replace function public.org_mine() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select account_id from public.org_members where user_id = auth.uid()), auth.uid());
$$;

create or replace function public.org_invite(em text, r text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare aid uuid := public.org_mine(); tok text; n int;
begin
  if not public.org_is_admin(aid) then raise exception 'not_allowed'; end if;
  if not public.account_active(aid) then raise exception 'subscription_required'; end if;
  em := lower(trim(coalesce(em, '')));
  if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or char_length(em) > 200 then raise exception 'bad_email'; end if;
  if r is null or r not in ('admin', 'analyst', 'viewer') then raise exception 'bad_role'; end if;
  if exists (select 1 from public.org_members where account_id = aid and email = em)
     or exists (select 1 from public.accounts where id = aid and email = em) then raise exception 'already_member'; end if;
  perform 1 from public.accounts where id = aid for update;   -- two invitations at once can't pass the limit together
  delete from public.org_invites where account_id = aid and accepted_at is null and (email = em or expires_at < now());
  select 1 + (select count(*) from public.org_members where account_id = aid)
           + (select count(*) from public.org_invites where account_id = aid and accepted_at is null) into n;
  if n >= public.team_limit(aid) then raise exception 'team_limit'; end if;
  tok := encode(gen_random_bytes(24), 'hex');
  insert into public.org_invites (account_id, email, role, token_hash) values (aid, em, r, encode(sha256(tok::bytea), 'hex'));
  perform public.audit(aid, 'team.invite', jsonb_build_object('email', em, 'role', r));
  return tok;
end $$;

-- what an invitation link is for (only for someone who has the link)
create or replace function public.org_invite_info(tok text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('company', a.company, 'email', i.email, 'role', i.role)
  from public.org_invites i join public.accounts a on a.id = i.account_id
  where i.token_hash = encode(sha256(coalesce(tok, '')::bytea), 'hex') and i.accepted_at is null and i.expires_at > now();
$$;

create or replace function public.org_accept(tok text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare i public.org_invites; me uuid := auth.uid(); em text; own public.accounts;
begin
  if me is null then raise exception 'login'; end if;
  select * into i from public.org_invites where token_hash = encode(sha256(coalesce(tok, '')::bytea), 'hex') and accepted_at is null and expires_at > now() for update;
  if i.id is null then raise exception 'invite_invalid'; end if;
  select lower(email) into em from auth.users where id = me;
  if em is distinct from i.email then raise exception 'invite_other_email'; end if;
  if exists (select 1 from public.org_members where user_id = me) then raise exception 'already_member'; end if;
  select * into own from public.accounts where id = me;
  if own.status in ('trial', 'active', 'past_due') then raise exception 'has_subscription'; end if;
  if not public.account_active(i.account_id) then raise exception 'subscription_required'; end if;
  insert into public.org_members (user_id, account_id, role, email, name) values (me, i.account_id, i.role, em, coalesce(own.name, ''));
  update public.org_invites set accepted_at = now() where id = i.id;
  perform public.audit(i.account_id, 'team.join', jsonb_build_object('email', em, 'role', i.role));
end $$;

create or replace function public.org_invite_cancel(iid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.org_is_admin(public.org_mine()) then raise exception 'not_allowed'; end if;
  delete from public.org_invites where id = iid and account_id = public.org_mine() and accepted_at is null;
end $$;

create or replace function public.org_set_role(uid uuid, r text) returns void
language plpgsql security definer set search_path = public as $$
declare aid uuid := public.org_mine(); em text;
begin
  if not public.org_is_admin(aid) or uid = auth.uid() then raise exception 'not_allowed'; end if;
  if r is null or r not in ('admin', 'analyst', 'viewer') then raise exception 'bad_role'; end if;
  update public.org_members set role = r where user_id = uid and account_id = aid returning email into em;
  if em is not null then perform public.audit(aid, 'team.role', jsonb_build_object('email', em, 'role', r)); end if;
end $$;

-- an admin removes someone, or a member leaves
create or replace function public.org_remove(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare aid uuid := public.org_mine(); em text;
begin
  if not (public.org_is_admin(aid) or uid = auth.uid()) then raise exception 'not_allowed'; end if;
  delete from public.org_members where user_id = uid and account_id = aid returning email into em;
  delete from public.push_subscriptions where user_id = uid and account_id = aid;
  if em is not null then perform public.audit(aid, 'team.remove', jsonb_build_object('email', em)); end if;
end $$;

create or replace function public.org_update(new_company text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.org_is_admin(public.org_mine()) then raise exception 'not_allowed'; end if;
  if char_length(trim(coalesce(new_company, ''))) not between 1 and 120 then raise exception 'bad_name'; end if;
  update public.accounts set company = trim(new_company) where id = public.org_mine();
end $$;

-- ---------------------------------------------------------------
-- 4. Workspace: revision number, so two people editing at once can't silently overwrite each other
-- ---------------------------------------------------------------
alter table public.workspaces add column if not exists rev bigint not null default 1;
alter table public.workspaces add column if not exists last_digest timestamptz;
create or replace function public.workspace_rev() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.data is distinct from old.data then new.rev := old.rev + 1; else new.rev := old.rev; end if;
  return new;
end $$;
drop trigger if exists workspace_rev on public.workspaces;
create trigger workspace_rev before update on public.workspaces for each row execute function public.workspace_rev();

-- ---------------------------------------------------------------
-- 5. Collection records: what was really read, from where, and what failed
-- ---------------------------------------------------------------
alter table public.price_history add column if not exists seen text[];                       -- competitors whose price was really read at this moment (others are carried over)
alter table public.price_history add column if not exists fx jsonb;                          -- {competitorId: {price, cur, rate, asOf, source}} when a price was converted

create table if not exists public.link_status (
  account_id uuid not null references public.accounts(id) on delete cascade,
  product_id text not null,
  cid        text not null,
  status     text not null check (status in ('ok', 'out', 'gone', 'mismatch', 'error')),
  error      text not null default '',
  source     text not null default '',            -- jsonld | meta | microdata
  price      numeric(14,2),
  cur        text not null default '',
  ident      jsonb not null default '{}'::jsonb,  -- barcode / brand / name found on the page
  checked_at timestamptz not null default now(),
  ok_at      timestamptz,
  primary key (account_id, product_id, cid)
);
create table if not exists public.monitor_runs (
  id          bigint generated always as identity primary key,
  kind        text not null,                       -- schedule | manual
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  accounts    int not null default 0,
  checked     int not null default 0,
  found       int not null default 0,
  changes     int not null default 0,
  errors      int not null default 0
);
create index if not exists monitor_runs_started on public.monitor_runs (started_at desc);

-- newest stored row of every product (the API returns at most 1000 rows per request, so "newest N rows" can miss products)
create or replace function public.latest_prices(aid uuid)
returns table (product_id text, t timestamptz, me numeric, c jsonb, m jsonb)
language sql stable security invoker set search_path = public as $$
  select distinct on (h.product_id) h.product_id, h.t, h.me, h.c, h.m
  from public.price_history h where h.account_id = aid order by h.product_id, h.t desc;
$$;

-- phone alarms belong to a person's device inside the organisation
alter table public.push_subscriptions add column if not exists user_id uuid default auth.uid() references auth.users(id) on delete cascade;
update public.push_subscriptions set user_id = account_id where user_id is null;

-- ---------------------------------------------------------------
-- 6. Discount codes (the admin creates them, only the billing function redeems them)
-- ---------------------------------------------------------------
create table if not exists public.discount_codes (
  code       text primary key check (code ~ '^[A-Z0-9_-]{3,30}$'),
  pct        numeric(5,2) not null check (pct > 0 and pct <= 90),
  months     int not null check (months between 1 and 24),
  max_uses   int not null default 0 check (max_uses >= 0),     -- 0 = unlimited
  expires_at timestamptz,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.code_redemptions (
  code       text not null references public.discount_codes(code) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  ts         timestamptz not null default now(),
  primary key (code, account_id)
);
-- is a code valid right now? Returns only its discount.
create or replace function public.check_code(c text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', d.code, 'pct', d.pct, 'months', d.months) from public.discount_codes d
  where d.code = upper(trim(c)) and d.active and (d.expires_at is null or d.expires_at > now())
    and (d.max_uses = 0 or (select count(*) from public.code_redemptions r where r.code = d.code) < d.max_uses);
$$;
create or replace function public.redeem_code(c text, aid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  perform 1 from public.discount_codes where code = upper(trim(c)) for update;   -- one at a time: max_uses can't be exceeded
  select jsonb_build_object('code', x.code, 'pct', x.pct, 'months', x.months) into d
    from public.discount_codes x join public.code_redemptions r using (code)
   where x.code = upper(trim(c)) and r.account_id = aid and x.active and (x.expires_at is null or x.expires_at > now());   -- same customer, retried checkout
  if d is null then
    d := public.check_code(c);
    if d is not null then insert into public.code_redemptions (code, account_id) values (d->>'code', aid); end if;
  end if;
  return d;
end $$;

-- ---------------------------------------------------------------
-- 7. API keys for plans with API access (only a hash is stored)
-- ---------------------------------------------------------------
create table if not exists public.api_keys (
  id         uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  name       text not null default '',
  prefix     text not null,
  key_hash   text not null unique,
  created_at timestamptz not null default now(),
  last_used  timestamptz,
  win        timestamptz not null default now(),
  hits       int not null default 0
);
create index if not exists api_keys_account on public.api_keys (account_id);
create or replace function public.api_key_create(label text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare aid uuid := public.org_mine(); k text;
begin
  if not public.org_is_admin(aid) then raise exception 'not_allowed'; end if;
  if not public.account_active(aid) or not coalesce((public.plan_of(aid)->'features'->>'api')::boolean, false) then raise exception 'plan_feature'; end if;
  if (select count(*) from public.api_keys where account_id = aid) >= 5 then raise exception 'key_limit'; end if;
  k := 'ps_' || encode(gen_random_bytes(24), 'hex');
  insert into public.api_keys (account_id, name, prefix, key_hash) values (aid, left(coalesce(label, ''), 60), left(k, 9), encode(sha256(k::bytea), 'hex'));
  perform public.audit(aid, 'api.key', jsonb_build_object('name', left(coalesce(label, ''), 60)));
  return k;
end $$;
create or replace function public.api_key_delete(kid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.org_is_admin(public.org_mine()) then raise exception 'not_allowed'; end if;
  delete from public.api_keys where id = kid and account_id = public.org_mine();
end $$;
-- used by the api function: which account does the key open? At most 60 requests per minute per key.
create or replace function public.api_key_use(h text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k public.api_keys;
begin
  update public.api_keys set last_used = now(),
    hits = case when win < now() - interval '1 minute' then 1 else hits + 1 end,
    win  = case when win < now() - interval '1 minute' then now() else win end
  where key_hash = h returning * into k;
  if k.id is null then return null; end if;
  return jsonb_build_object('account', k.account_id, 'limited', k.hits > 60,
    'allowed', public.account_active(k.account_id) and coalesce((public.plan_of(k.account_id)->'features'->>'api')::boolean, false));
end $$;

-- ---------------------------------------------------------------
-- 8. Row level security
-- ---------------------------------------------------------------
do $$ declare tb text; begin
  foreach tb in array array['org_members', 'org_invites', 'audit_log', 'link_status', 'monitor_runs', 'discount_codes', 'code_redemptions', 'api_keys'] loop
    execute format('alter table public.%I enable row level security', tb);
    execute format('revoke all on public.%I from anon, authenticated', tb);
  end loop;
end $$;

grant select on public.org_members, public.audit_log, public.link_status, public.monitor_runs, public.code_redemptions to authenticated;
grant select (id, account_id, email, role, created_at, expires_at, accepted_at) on public.org_invites to authenticated;
grant select (id, account_id, name, prefix, created_at, last_used) on public.api_keys to authenticated;
grant select, insert, update, delete on public.discount_codes to authenticated;

drop policy if exists om_read on public.org_members;
create policy om_read on public.org_members for select to authenticated using (public.org_role(account_id) is not null or public.is_admin());
drop policy if exists oi_read on public.org_invites;
create policy oi_read on public.org_invites for select to authenticated using (public.org_is_admin(account_id));
drop policy if exists al_read on public.audit_log;
create policy al_read on public.audit_log for select to authenticated using (public.is_admin() or (account_id is not null and public.org_is_admin(account_id)));
drop policy if exists ls_read on public.link_status;
create policy ls_read on public.link_status for select to authenticated using (public.org_role(account_id) is not null or public.is_admin());
drop policy if exists mr_read on public.monitor_runs;
create policy mr_read on public.monitor_runs for select to authenticated using (public.is_admin());
drop policy if exists dc_admin on public.discount_codes;
create policy dc_admin on public.discount_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists cr_admin on public.code_redemptions;
create policy cr_admin on public.code_redemptions for select to authenticated using (public.is_admin());
drop policy if exists ak_read on public.api_keys;
create policy ak_read on public.api_keys for select to authenticated using (public.org_is_admin(account_id));

-- shared data: everyone in the organisation reads, viewers can't change anything
drop policy if exists ws_read on public.workspaces;
create policy ws_read on public.workspaces for select to authenticated using (public.org_role(account_id) is not null or public.is_admin());
drop policy if exists ws_update on public.workspaces;
create policy ws_update on public.workspaces for update to authenticated using (public.org_can_edit(account_id)) with check (public.org_can_edit(account_id));
drop policy if exists ph_read on public.price_history;
create policy ph_read on public.price_history for select to authenticated using (public.org_role(account_id) is not null);
drop policy if exists ph_write on public.price_history;
create policy ph_write on public.price_history for insert to authenticated with check (public.org_can_edit(account_id));
drop policy if exists ph_delete on public.price_history;
create policy ph_delete on public.price_history for delete to authenticated using (public.org_can_edit(account_id));
drop policy if exists ntf_read on public.notifications;
create policy ntf_read on public.notifications for select to authenticated using (public.org_role(account_id) is not null);
drop policy if exists ntf_insert on public.notifications;
create policy ntf_insert on public.notifications for insert to authenticated with check (public.org_can_edit(account_id));
drop policy if exists ntf_update on public.notifications;
create policy ntf_update on public.notifications for update to authenticated using (public.org_can_edit(account_id)) with check (public.org_can_edit(account_id));
drop policy if exists ntf_delete on public.notifications;
create policy ntf_delete on public.notifications for delete to authenticated using (public.org_can_edit(account_id));
drop policy if exists push_read on public.push_subscriptions;
create policy push_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_insert on public.push_subscriptions;
create policy push_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid() and public.org_role(account_id) is not null and public.account_active(account_id));
drop policy if exists push_delete on public.push_subscriptions;
create policy push_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
drop policy if exists pay_read on public.payments;
create policy pay_read on public.payments for select to authenticated using (public.org_is_admin(account_id) or public.is_admin());

-- ---------------------------------------------------------------
-- 9. Who may call which function (Supabase grants EXECUTE to everyone by default)
-- ---------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('org_role', 'org_can_edit', 'org_is_admin', 'org_account', 'org_mine', 'org_invite', 'org_invite_info', 'org_accept',
      'org_invite_cancel', 'org_set_role', 'org_remove', 'org_update', 'team_limit', 'latest_prices', 'check_code', 'redeem_code', 'api_key_create', 'api_key_delete', 'api_key_use',
      'audit', 'audit_workspace', 'audit_account', 'audit_settings', 'workspace_rev')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('redeem_code', 'api_key_use', 'latest_prices', 'team_limit') then execute format('grant execute on function %s to service_role', f.sig); end if;
    if f.proname in ('org_role', 'org_can_edit', 'org_is_admin', 'org_account', 'org_invite', 'org_invite_info', 'org_accept', 'org_invite_cancel',
      'org_set_role', 'org_remove', 'org_update', 'latest_prices', 'check_code', 'api_key_create', 'api_key_delete') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.proname in ('org_invite_info', 'check_code') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;
