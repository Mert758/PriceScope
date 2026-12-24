-- Own AI accounts per department, payment through the operator's Shopify store, site settings, customer limit, tour.

alter table public.users add column tutorial_done_at timestamptz;
grant update (tutorial_done_at) on public.users to authenticated;

-- Settings ---------------------------------------------------------------------------------------
-- Everybody may read these: contact details for the website, product links and prices of the Shopify store.
create table public.site_settings (
  key text primary key check (key in ('contact', 'payment')),
  value jsonb not null check (pg_column_size(value) < 20000),
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;
grant all on public.site_settings to service_role;
grant select on public.site_settings to anon, authenticated;
create policy read on public.site_settings for select to anon, authenticated using (true);
-- Only database functions read these: customer limit, state of the Shopify connection.
create table private.settings (key text primary key, value jsonb not null);

-- Own AI accounts --------------------------------------------------------------------------------
-- The key itself is encrypted in Supabase Vault. Nobody gets it back, not even the person who entered it.
create table public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- A department, or 'all' for every department without an account of its own.
  department text not null check (department ~ '^[a-z]{2,20}$'),
  kind text not null check (kind in ('text', 'voice')),
  provider text not null check (provider in ('anthropic', 'openai', 'google', 'elevenlabs')),
  -- The language model or the voice.
  model text not null check (length(model) between 1 and 200),
  model_name text not null check (length(model_name) between 1 and 200),
  hint text not null check (length(hint) <= 4),
  secret_id uuid not null,
  created_by uuid references public.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((kind = 'voice') = (provider = 'elevenlabs')),
  unique (business_id, department, kind)
);
create index ai_connections_created_by on public.ai_connections (created_by);
alter table public.ai_connections enable row level security;
revoke all on public.ai_connections from anon, authenticated;
grant all on public.ai_connections to service_role;
grant select (id, business_id, department, kind, provider, model, model_name, hint, updated_at) on public.ai_connections to authenticated;
create policy read on public.ai_connections for select to authenticated using (business_id in (select private.my_businesses()));

create function private.forget_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.secret_id is distinct from new.secret_id then delete from vault.secrets where id = old.secret_id; end if;
  return null;
end $$;
create trigger forget_secret after delete or update of secret_id on public.ai_connections for each row execute function private.forget_secret();

/* Stores a checked account. Without a key, the stored one of the same provider stays in use. Server function only. */
create function public.connection_save(p_user uuid, p_business uuid, p_department text, p_kind text, p_provider text, p_model text, p_model_name text, p_secret text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare old public.ai_connections; s uuid; h text; r uuid;
begin
  if not exists (select 1 from public.memberships where business_id = p_business and user_id = p_user and role in ('owner', 'admin')) then raise exception 'not_allowed'; end if;
  if not private.has_access(p_business) then raise exception 'subscription_required'; end if;
  select * into old from public.ai_connections where business_id = p_business and department = p_department and kind = p_kind for update;
  if p_secret is null then
    if old.id is null or old.provider <> p_provider then raise exception 'key_required'; end if;
    s := old.secret_id; h := old.hint;
  else
    s := vault.create_secret(p_secret); h := right(p_secret, 4);
  end if;
  insert into public.ai_connections (business_id, department, kind, provider, model, model_name, hint, secret_id, created_by)
    values (p_business, p_department, p_kind, p_provider, p_model, p_model_name, h, s, p_user)
    on conflict (business_id, department, kind) do update set provider = excluded.provider, model = excluded.model, model_name = excluded.model_name,
      hint = excluded.hint, secret_id = excluded.secret_id, created_by = excluded.created_by, updated_at = now()
    returning id into r;
  return r;
end $$;

/* The account a department works with: its own, else the one for all. No row = none connected. Server function only. */
create function public.connection_use(p_user uuid, p_business uuid, p_department text, p_kind text) returns table (id uuid, provider text, model text, secret text)
language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  select m.role into who from public.memberships m where m.business_id = p_business and m.user_id = p_user;
  if who is null then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.ai_connections c where c.business_id = p_business and c.kind = p_kind and c.department in (p_department, 'all')) then return; end if;
  -- Speech is paid per character, so people who may only read cannot start it.
  if p_kind = 'voice' and who = 'viewer' then raise exception 'not_allowed'; end if;
  if not private.has_access(p_business) then raise exception 'subscription_required'; end if;
  perform private.rate_limit('own:' || p_user, 20, 60);
  return query select c.id, c.provider, c.model, d.decrypted_secret::text
    from public.ai_connections c join vault.decrypted_secrets d on d.id = c.secret_id
    where c.business_id = p_business and c.kind = p_kind and c.department in (p_department, 'all') order by (c.department = 'all') limit 1;
end $$;

create function public.connection_remove(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.ai_connections where id = p_id and business_id in (select private.managed());
  if not found then raise exception 'not_allowed'; end if;
end $$;
/* Key checks reach other companies' servers, so they are limited. Server function only. */
create function public.connection_check_allowed(p_user uuid, p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships where business_id = p_business and user_id = p_user and role in ('owner', 'admin')) then raise exception 'not_allowed'; end if;
  perform private.rate_limit('check:' || p_user, 30, 3600);
end $$;

alter table public.usage_events drop constraint usage_events_kind_check;
alter table public.usage_events add constraint usage_events_kind_check check (kind in ('ai_question', 'import', 'export', 'own_ai', 'voice'));

-- Payment through Shopify ------------------------------------------------------------------------
alter table public.subscriptions drop constraint subscriptions_source_check;
alter table public.subscriptions add constraint subscriptions_source_check check (source in ('trial', 'stripe', 'manual', 'shopify'));
alter table public.subscriptions add column shopify_customer text, add column suspended boolean not null default false;
create index subscriptions_shopify on public.subscriptions (shopify_customer) where shopify_customer is not null;

/* Paid until a date: three days of grace. Stripe reports a failed renewal itself; for Shopify and manual plans the date decides. */
create or replace function private.has_access(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not s.suspended and case s.status
      when 'active' then s.source = 'stripe' or s.current_period_end is null or s.current_period_end > now() - interval '3 days'
      when 'trialing' then s.trial_ends_at > now()
      when 'past_due' then coalesce(s.current_period_end, now()) > now() - interval '7 days'
      else false end
    from private.subscription(b) s), false)
$$;

-- Only orders that contain a NEXO plan are kept; other orders of the shop are never stored.
create table public.shopify_orders (
  id text primary key,
  -- The number the buyer sees, e.g. #1001.
  name text not null default '',
  email text not null default '',
  customer text not null default '',
  plan_id text not null references public.plans (id),
  amount numeric(12, 2) not null default 0,
  currency text not null default '',
  refunded numeric(12, 2) not null default 0,
  -- Null = no matching account yet.
  business_id uuid references public.businesses (id) on delete set null,
  business_name text,
  created_at timestamptz not null default now()
);
create index shopify_orders_business on public.shopify_orders (business_id, created_at desc);
create index shopify_orders_open on public.shopify_orders (email) where business_id is null;
create index shopify_orders_plan on public.shopify_orders (plan_id);
create index shopify_orders_time on public.shopify_orders (created_at desc);
alter table public.shopify_orders enable row level security;
revoke all on public.shopify_orders from anon, authenticated;
grant all on public.shopify_orders to service_role;

/* Gives one paid order to one business: the plan that was bought, one more month. */
create function private.shopify_apply(p_order text, p_business uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare o public.shopify_orders; s public.subscriptions; start timestamptz := now();
begin
  select * into o from public.shopify_orders where id = p_order for update;
  if o.id is null or o.business_id is not null or o.refunded > 0 then return false; end if;
  select * into s from public.subscriptions where business_id = p_business for update;
  if s.business_id is null or s.parent_business_id is not null or (s.source = 'stripe' and s.status in ('active', 'past_due')) then return false; end if;
  if s.status = 'trialing' and s.trial_ends_at > start then start := s.trial_ends_at; -- paid during the trial: nothing is lost
  elsif s.source = 'shopify' and s.status = 'active' and s.plan_id = o.plan_id and s.current_period_end > start then start := s.current_period_end; end if;
  update public.shopify_orders set business_id = p_business, business_name = (select name from public.businesses where id = p_business) where id = p_order;
  update public.subscriptions set plan_id = o.plan_id, status = 'active', source = 'shopify', trial_ends_at = null, current_period_end = start + interval '1 month',
    cancel_at_period_end = false, shopify_customer = coalesce(nullif(o.customer, ''), shopify_customer), updated_at = now() where business_id = p_business;
  return true;
end $$;

/* A paid order arrived: kept once, then matched by the Shopify customer of an earlier payment, else by the owner's address. */
create function public.shopify_record(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare b uuid; mail text := lower(trim(coalesce(p ->> 'email', '')));
begin
  insert into public.shopify_orders (id, name, email, customer, plan_id, amount, currency, created_at)
    values (p ->> 'id', left(coalesce(p ->> 'name', ''), 40), left(mail, 254), coalesce(p ->> 'customer', ''), p ->> 'plan', (p ->> 'amount')::numeric, left(coalesce(p ->> 'currency', ''), 3), coalesce((p ->> 'ts')::timestamptz, now()))
    on conflict (id) do nothing;
  if not found then return 'known'; end if; -- Shopify repeats notifications
  if coalesce(p ->> 'customer', '') <> '' then select business_id into b from public.subscriptions where shopify_customer = p ->> 'customer' limit 1; end if;
  if b is null and mail <> '' then
    select m.business_id into b from public.users u join public.memberships m on m.user_id = u.id and m.role = 'owner' join public.subscriptions s on s.business_id = m.business_id and s.parent_business_id is null
      where lower(u.email) = mail order by m.created_at limit 1;
  end if;
  if b is not null and private.shopify_apply(p ->> 'id', b) then return 'applied'; end if;
  insert into public.contact_requests (name, email, message) values ('Shopify', case when mail like '%_@_%._%' then left(mail, 254) else 'unknown@shopify.invalid' end,
    format('Order %s (%s, %s %s) was paid, but no account uses this e-mail address. The customer can connect it under "Plan and billing" with the order number and this address.', p ->> 'name', p ->> 'plan', p ->> 'amount', p ->> 'currency'));
  return 'unmatched';
end $$;

/* Paid with another address: the order number together with that address connects the order. */
create function public.shopify_claim(p_business uuid, p_email text, p_number text) returns void
language plpgsql security definer set search_path = '' as $$
declare o text;
begin
  if private.my_role(p_business) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  perform private.rate_limit('claim:' || auth.uid(), 10, 3600);
  select id into o from public.shopify_orders where business_id is null and refunded = 0 and email <> '' and email = lower(trim(p_email)) and ltrim(lower(name), '#') = ltrim(lower(trim(p_number)), '#') limit 1;
  if o is null or not private.shopify_apply(o, p_business) then raise exception 'claim_none'; end if;
end $$;

create function public.shopify_refund(p_order text, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.shopify_orders;
begin
  update public.shopify_orders set refunded = least(amount, refunded + greatest(p_amount, 0)) where id = p_order returning * into o;
  -- The latest payment went back in full: access ends.
  if o.business_id is not null and o.refunded >= o.amount and not exists (select 1 from public.shopify_orders where business_id = o.business_id and created_at > o.created_at and refunded < amount) then
    update public.subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where business_id = o.business_id and source = 'shopify';
  end if;
end $$;

/* State of the Shopify connection, with the signing secret. Server functions only. */
create function public.shopify_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value - 'secret_id') || jsonb_build_object('secret', (select decrypted_secret from vault.decrypted_secrets where id = (value ->> 'secret_id')::uuid)) from private.settings where key = 'shopify'), '{}')
$$;
create function public.shopify_save(p_payment jsonb, p_secret text, p_test boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare old uuid := (select (value ->> 'secret_id')::uuid from private.settings where key = 'shopify'); s uuid := old;
begin
  if p_secret is not null then s := vault.create_secret(p_secret); end if;
  if s is null then raise exception 'secret_required'; end if;
  insert into private.settings (key, value) values ('shopify', jsonb_build_object('secret_id', s, 'test', p_test))
    on conflict (key) do update set value = private.settings.value || excluded.value;
  if old is distinct from s then delete from vault.secrets where id = old; end if;
  insert into public.site_settings (key, value) values ('payment', p_payment) on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
create function public.shopify_seen() returns void
language sql security definer set search_path = '' as $$ update private.settings set value = value || jsonb_build_object('last_hook', now()) where key = 'shopify' $$;

-- Businesses ------------------------------------------------------------------------------------
drop function public.my_workspaces();
create function public.my_workspaces() returns table (id uuid, name text, role text, active boolean, features jsonb, plan_id text, status text, source text, trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean, parent_business_id uuid, suspended boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, m.role, private.has_access(b.id), p.features, e.plan_id, e.status, e.source, e.trial_ends_at, e.current_period_end, e.cancel_at_period_end, s.parent_business_id, e.suspended
  from public.memberships m join public.businesses b on b.id = m.business_id join public.subscriptions s on s.business_id = b.id
  join public.subscriptions e on e.business_id = coalesce(s.parent_business_id, s.business_id) join public.plans p on p.id = e.plan_id
  where m.user_id = (select auth.uid()) order by m.created_at
$$;

create function private.customers_now() returns int
language sql stable security definer set search_path = '' as
$$ select count(*)::int from public.subscriptions where parent_business_id is null and private.has_access(business_id) $$;

/* As before, and closed to new customers once the operator's limit is reached. */
create or replace function public.create_business(p_name text, p_industry text, p_currency text, p_opening_balance numeric, p_opening_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); b uuid; parent uuid; owned int; most int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtext('create_business:' || me));
  select count(*) into owned from public.memberships where user_id = me and role = 'owner';
  if owned > 0 then
    select coalesce(s.parent_business_id, s.business_id) into parent
      from public.memberships m join public.subscriptions s using (business_id)
      where m.user_id = me and m.role = 'owner' and private.feature(m.business_id, 'multi_business') = 'true' limit 1;
    if parent is null then raise exception 'enterprise_required'; end if;
  else
    most := coalesce((select (value ->> 'max_customers')::int from private.settings where key = 'limits'), 0);
    if most > 0 and private.customers_now() >= most then raise exception 'capacity_full'; end if;
  end if;
  update public.users set trial_ends_at = coalesce(trial_ends_at, now() + interval '14 days') where id = me;
  insert into public.businesses (name, industry, currency, opening_balance, opening_date)
    values (trim(p_name), p_industry, p_currency, p_opening_balance, p_opening_date) returning id into b;
  insert into public.memberships (business_id, user_id, role) values (b, me, 'owner');
  insert into public.subscriptions (business_id, plan_id, status, source, trial_ends_at, parent_business_id)
    values (b, case when parent is null then 'professional' else 'enterprise' end, 'trialing', 'trial', case when parent is null then (select trial_ends_at from public.users where id = me) end, parent);
  return b;
end $$;

-- Administration --------------------------------------------------------------------------------
create function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'active', (select count(*) from public.subscriptions where parent_business_id is null and status = 'active' and private.has_access(business_id)),
    'trials', (select count(*) from public.subscriptions where parent_business_id is null and status = 'trialing' and private.has_access(business_id)),
    'accounts', (select count(*) from public.users),
    'max_customers', coalesce((select (value ->> 'max_customers')::int from private.settings where key = 'limits'), 0),
    'expired', (select count(*) from public.subscriptions where parent_business_id is null and not suspended and status in ('active', 'past_due') and not private.has_access(business_id)),
    'suspended', (select count(*) from public.subscriptions where suspended),
    'ending', coalesce((select jsonb_agg(jsonb_build_object('name', b.name, 'on', s.trial_ends_at) order by s.trial_ends_at) from public.subscriptions s join public.businesses b on b.id = s.business_id
                 where s.status = 'trialing' and not s.suspended and s.trial_ends_at between now() and now() + interval '3 days'), '[]'),
    'waiting', (select count(*) from public.contact_requests where not handled and created_at < now() - interval '24 hours') + (select count(*) from public.issues where status <> 'resolved' and created_at < now() - interval '24 hours'),
    'open_requests', (select count(*) from public.contact_requests where not handled) + (select count(*) from public.issues where status <> 'resolved'),
    'unmatched', (select count(*) from public.shopify_orders where business_id is null and business_name is null and refunded < amount),
    'by_plan', (select jsonb_object_agg(p.id, (select count(*) from public.subscriptions s where s.plan_id = p.id and s.parent_business_id is null and private.has_access(s.business_id))) from public.plans p),
    'monthly', coalesce((select jsonb_agg(x) from (
      select currency, sum(amount) as amount from (
        select p.currency, p.price_cents / 100.0 as amount from public.subscriptions s join public.plans p on p.id = s.plan_id where s.source = 'stripe' and s.status = 'active' and not s.suspended
        union all
        select o.currency, o.amount from public.subscriptions s cross join lateral (select currency, amount from public.shopify_orders where business_id = s.business_id order by created_at desc limit 1) o where s.source = 'shopify' and s.status = 'active' and private.has_access(s.business_id)) y group by currency) x), '[]'),
    'revenue', coalesce((select jsonb_agg(x) from (select to_char(created_at, 'YYYY-MM') as month, currency, sum(amount - refunded) as amount from public.shopify_orders group by 1, 2) x), '[]'),
    'shopify', (select jsonb_build_object('saved', true, 'test', value -> 'test', 'last_hook', value -> 'last_hook') from private.settings where key = 'shopify'));
end $$;

create function public.admin_payments(p_offset int default 0) returns table (id text, name text, email text, plan_id text, amount numeric, refunded numeric, currency text, business_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return query select o.id, o.name, o.email, o.plan_id, o.amount, o.refunded, o.currency, o.business_name, o.created_at from public.shopify_orders o order by o.created_at desc limit 50 offset greatest(p_offset, 0);
end $$;

create function public.admin_save_contact(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; v text; clean jsonb := '{}';
begin
  perform private.assert_admin();
  foreach k in array array['company', 'address', 'register', 'email', 'phone', 'whatsapp', 'hours', 'instagram', 'linkedin', 'x'] loop
    v := left(trim(coalesce(p ->> k, '')), 300);
    if v <> '' and k in ('instagram', 'linkedin', 'x') and v !~ '^https://[^\s"<>]+$' then raise exception 'bad_link'; end if;
    if v <> '' and k = 'email' and v !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'bad_email'; end if;
    clean := clean || jsonb_build_object(k, v);
  end loop;
  insert into public.site_settings (key, value) values ('contact', clean) on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

create function public.admin_save_limit(p_max int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  insert into private.settings (key, value) values ('limits', jsonb_build_object('max_customers', greatest(p_max, 0))) on conflict (key) do update set value = excluded.value;
end $$;

/* Pauses or reopens a business. A suspended one can still be read and exported, nothing can be changed. */
create function public.admin_suspend(p_business uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  update public.subscriptions set suspended = p_on, updated_at = now() where business_id = p_business and parent_business_id is null;
  if not found then raise exception 'not_found'; end if;
end $$;

drop function public.admin_accounts(text, int);
create function public.admin_accounts(p_search text default '', p_offset int default 0) returns table
  (user_id uuid, email text, full_name text, platform_role text, created_at timestamptz, last_sign_in_at timestamptz, business_id uuid, business_name text, role text, plan_id text, status text, source text, trial_ends_at timestamptz, current_period_end timestamptz, suspended boolean, active boolean, parent_business_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return query select u.id, u.email, u.full_name, u.platform_role, u.created_at, a.last_sign_in_at, b.id, b.name, m.role, s.plan_id, s.status, s.source, s.trial_ends_at, s.current_period_end, s.suspended, b.id is not null and private.has_access(b.id), s.parent_business_id
    from public.users u join auth.users a on a.id = u.id
    left join public.memberships m on m.user_id = u.id left join public.businesses b on b.id = m.business_id left join public.subscriptions s on s.business_id = b.id
    where p_search = '' or position(lower(p_search) in lower(u.email || ' ' || u.full_name || ' ' || coalesce(b.name, ''))) > 0
    order by u.created_at desc, b.name limit 50 offset greatest(p_offset, 0);
end $$;

-- Who may call what -----------------------------------------------------------------------------
revoke all on function private.forget_secret(), private.shopify_apply(text, uuid), private.customers_now() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('connection_save', 'connection_use', 'connection_remove', 'connection_check_allowed', 'shopify_record', 'shopify_claim', 'shopify_refund', 'shopify_config', 'shopify_save', 'shopify_seen',
     'my_workspaces', 'admin_dashboard', 'admin_payments', 'admin_save_contact', 'admin_save_limit', 'admin_suspend', 'admin_accounts') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.connection_remove(uuid), public.shopify_claim(uuid, text, text), public.my_workspaces(), public.admin_dashboard(), public.admin_payments(int),
  public.admin_save_contact(jsonb), public.admin_save_limit(int), public.admin_suspend(uuid, boolean), public.admin_accounts(text, int) to authenticated;
grant execute on function public.connection_save(uuid, uuid, text, text, text, text, text, text), public.connection_use(uuid, uuid, text, text), public.connection_check_allowed(uuid, uuid),
  public.shopify_record(jsonb), public.shopify_refund(text, numeric), public.shopify_config(), public.shopify_save(jsonb, text, boolean), public.shopify_seen() to service_role;
