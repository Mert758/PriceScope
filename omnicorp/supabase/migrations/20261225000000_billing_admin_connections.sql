-- Paid accounts (monthly, through the operator's Shopify store), administration, own AI accounts, first-login tour.
create extension if not exists supabase_vault with schema vault;

alter table public.users add column tutorial_done_at timestamptz;
grant update (tutorial_done_at) on public.users to authenticated;

-- ───────────── operator
create table public.platform_admins (user_id uuid primary key references public.users(id) on delete cascade);
create table public.site_settings (key text primary key, value jsonb not null);          -- server only; people see site_info()
insert into public.site_settings(key, value) values
  ('contact', '{}'), ('payment', '{"enabled": false, "products": {}}'), ('limits', '{"trial_days": 14, "max_customers": 0}'), ('shopify', '{}');
create table public.plans (
  id text primary key check (id in ('starter','pro','business')),
  position int not null,
  price numeric(10,2) check (price > 0),        -- null = not announced; the shop's price is what customers pay
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  companies int not null check (companies between 1 and 100),
  members int not null check (members between 1 and 1000),
  commands int not null check (commands between 1 and 100000),
  own_ai boolean not null default true,
  recommended boolean not null default false
);
insert into public.plans(id, position, companies, members, commands, own_ai, recommended) values
  ('starter', 1, 1, 2, 100, true, false), ('pro', 2, 3, 10, 500, true, true), ('business', 3, 10, 50, 3000, true, false);
create table public.contact_requests (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  email text not null check (length(email) <= 254 and email like '%_@_%'),
  message text not null check (length(trim(message)) between 1 and 4000),
  user_id uuid references public.users(id) on delete set null,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.contact_requests(handled, created_at desc);

-- ───────────── subscriptions: one per account. A company works as long as its owner's account does.
create table public.subscriptions (
  user_id uuid primary key references public.users(id) on delete cascade,
  plan_id text not null default 'pro' references public.plans(id),
  status text not null default 'trial' check (status in ('trial','active','ended')),
  source text not null default 'trial' check (source in ('trial','shopify','manual')),
  paid_until timestamptz,                       -- trial end, or the last paid day. null = open end (set by the administrator)
  suspended boolean not null default false,
  shopify_customer text,
  updated_at timestamptz not null default now()
);
create index on public.subscriptions(shopify_customer) where shopify_customer is not null;
create table public.shopify_orders (            -- only orders that hold one of our plans
  id text primary key,
  name text not null default '', email text not null default '', customer text not null default '',
  plan_id text not null references public.plans(id),
  amount numeric(12,2) not null default 0, currency text not null default '', refunded numeric(12,2) not null default 0,
  user_id uuid references public.users(id) on delete set null,   -- null = no matching account yet
  account text not null default '',
  created_at timestamptz not null default now()
);
create index on public.shopify_orders(user_id, created_at desc);
create index on public.shopify_orders(email) where user_id is null;
create table private.attempts (bucket text not null, at timestamptz not null default now());
create index on private.attempts(bucket, at);

create function private.rate_limit(b text, most int, seconds int) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.attempts where at < now() - interval '1 day';
  if (select count(*) from private.attempts where bucket = b and at > now() - make_interval(secs => seconds)) >= most then raise exception 'Too many attempts. Wait a little and try again.'; end if;
  insert into private.attempts(bucket) values (b);
end $$;
create function private.setting(k text, f text) returns text language sql stable security definer set search_path = '' as $$ select value->>f from public.site_settings where key = k $$;
create function private.is_platform_admin() returns boolean language sql stable security definer set search_path = '' as $$ select exists(select 1 from public.platform_admins where user_id = (select auth.uid())) $$;
create function private.must_be_admin() returns void language plpgsql stable security definer set search_path = '' as $$ begin if not private.is_platform_admin() then raise exception 'Only the administrator can do this'; end if; end $$;
-- Shopify pays month by month: three days of grace for a late renewal.
create function private.account_open(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.platform_admins where user_id = u) or coalesce((select not suspended and case status
    when 'trial' then paid_until > now() when 'active' then paid_until is null or paid_until > now() - interval '3 days' else false end from public.subscriptions where user_id = u), false) $$;
create function private.owner_of(c uuid) returns uuid language sql stable security definer set search_path = '' as $$ select user_id from public.company_members where company_id = c and role = 'owner' limit 1 $$;
create function private.company_open(c uuid) returns boolean language sql stable security definer set search_path = '' as $$ select private.account_open(private.owner_of(c)) $$;
create function private.plan_of(u uuid) returns public.plans language sql stable security definer set search_path = '' as $$ select p from public.plans p where id = coalesce((select plan_id from public.subscriptions where user_id = u), 'starter') $$;

-- Reading stays possible for ever; changing needs an open account.
create or replace function private.can_write(c uuid) returns boolean language sql stable security definer set search_path = '' as
  $$ select coalesce(private.role_of(c) <> 'viewer', false) and private.company_open(c) $$;

create or replace function private.on_auth_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare most int := coalesce(private.setting('limits','max_customers')::int, 0);
begin
  if tg_op = 'INSERT' and most > 0 and (select count(*) from public.subscriptions s where private.account_open(s.user_id)) >= most then
    raise exception 'No new accounts at the moment'; end if;
  insert into public.users(id, email, full_name) values (new.id, lower(new.email), left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120))
    on conflict (id) do update set email = excluded.email;
  if tg_op = 'INSERT' then
    insert into public.subscriptions(user_id, paid_until) values (new.id, now() + make_interval(days => coalesce(private.setting('limits','trial_days')::int, 14))) on conflict do nothing;
  end if;
  return new;
end $$;
insert into public.subscriptions(user_id, paid_until) select id, now() + interval '14 days' from public.users on conflict do nothing;

create or replace function public.create_company(p_name text, p_industry text default '', p_size text default '1-10',
  p_country text default '', p_currency text default 'USD', p_time_zone text default 'UTC')
returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in first'; end if;
  perform 1 from public.users where id = u for update;                    -- two tabs cannot pass the limit together
  if not private.account_open(u) then raise exception 'Your access has ended. Choose a plan to continue.'; end if;
  if not private.is_platform_admin() and (select count(*) from public.company_members m join public.companies k on k.id = m.company_id where m.user_id = u and m.role = 'owner' and not k.is_demo) >= (private.plan_of(u)).companies then
    raise exception 'Your plan includes % companies. Choose a larger plan to add more.', (private.plan_of(u)).companies; end if;
  insert into public.companies(name, industry, size, country, currency, time_zone, created_by)
    values (trim(p_name), p_industry, p_size, p_country, p_currency, p_time_zone, u) returning id into c;
  insert into public.company_members(company_id, user_id, role) values (c, u, 'owner');
  insert into public.department_configs(company_id, department_id) select c, id from public.departments;
  insert into public.ai_model_configs(company_id) values (c);
  insert into public.activity_logs(company_id, actor_id, action, entity, entity_id, message) values (c, u, 'created', 'company', c::text, 'Created the company ' || trim(p_name));
  return c;
end $$;
create function private.member_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare u uuid := private.owner_of(new.company_id); n int;
begin
  if u is null then return new; end if;
  n := (select count(*) from public.company_members where company_id = new.company_id) + case when tg_table_name = 'company_invitations' then (select count(*) from public.company_invitations where company_id = new.company_id) else 0 end;
  if n >= (private.plan_of(u)).members and not exists (select 1 from public.platform_admins where user_id = u) then raise exception 'Your plan includes % people per company. Choose a larger plan to add more.', (private.plan_of(u)).members; end if;
  return new;
end $$;
create trigger member_limit before insert on public.company_invitations for each row execute function private.member_limit();
create trigger member_limit before insert on public.company_members for each row execute function private.member_limit();

/* Called by the server before any work starts. Returns null, or why not. */
create function public.work_allowed(p_company uuid, p_new_command boolean) returns text language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.owner_of(p_company); n int;
begin
  if not private.account_open(u) then return 'ended'; end if;
  if p_new_command and not exists (select 1 from public.platform_admins where user_id = u) then
    select count(*) into n from public.commands c join public.company_members m on m.company_id = c.company_id and m.role = 'owner' and m.user_id = u where c.created_at >= date_trunc('month', now());
    if n >= (private.plan_of(u)).commands then return 'limit'; end if;
  end if;
  return null;
end $$;

-- ───────────── Shopify
create function private.shopify_apply(p_order text, u uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare o public.shopify_orders; s public.subscriptions; start timestamptz := now();
begin
  select * into o from public.shopify_orders where id = p_order for update;
  select * into s from public.subscriptions where user_id = u for update;
  if o.id is null or s.user_id is null or o.user_id is not null or o.refunded > 0 then return false; end if;
  if s.paid_until > start and (s.status = 'trial' or (s.status = 'active' and s.source = 'shopify' and s.plan_id = o.plan_id)) then start := s.paid_until; end if;   -- paid early: nothing is lost
  update public.shopify_orders set user_id = u, account = (select email from public.users where id = u) where id = p_order;
  update public.subscriptions set plan_id = o.plan_id, status = 'active', source = 'shopify', paid_until = start + interval '1 month', shopify_customer = coalesce(nullif(o.customer, ''), shopify_customer), updated_at = now() where user_id = u;
  return true;
end $$;
create function public.shopify_record(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid; mail text := lower(trim(coalesce(p->>'email','')));
begin
  insert into public.shopify_orders(id, name, email, customer, plan_id, amount, currency, created_at) values (p->>'id', left(coalesce(p->>'name',''),40), left(mail,254), coalesce(p->>'customer',''), p->>'plan',
    (p->>'amount')::numeric, left(coalesce(p->>'currency',''),3), coalesce((p->>'ts')::timestamptz, now())) on conflict (id) do nothing;
  if not found then return 'known'; end if;                               -- Shopify repeats notifications
  if coalesce(p->>'customer','') <> '' then select user_id into u from public.subscriptions where shopify_customer = p->>'customer' limit 1; end if;
  if u is null and mail <> '' then select u2.id into u from public.users u2 join auth.users a on a.id = u2.id and a.email_confirmed_at is not null where u2.email = mail limit 1; end if;
  if u is not null and private.shopify_apply(p->>'id', u) then return 'applied'; end if;
  insert into public.contact_requests(name, email, message) values ('Shopify', case when mail like '%_@_%' then left(mail,254) else 'unknown@shopify.invalid' end,
    format('Order %s (%s, %s %s) was paid, but no account uses this e-mail address. The customer can connect it under Plan and payment with the order number and this address.', p->>'name', p->>'plan', p->>'amount', p->>'currency'));
  return 'unmatched';
end $$;
create function public.shopify_refund(p_order text, p_amount numeric) returns void language plpgsql security definer set search_path = '' as $$
declare o public.shopify_orders;
begin
  update public.shopify_orders set refunded = least(amount, refunded + greatest(p_amount, 0)) where id = p_order returning * into o;
  -- The newest payment went back in full: access ends.
  if o.user_id is not null and o.refunded >= o.amount and not exists (select 1 from public.shopify_orders where user_id = o.user_id and created_at > o.created_at and refunded < amount) then
    update public.subscriptions set status = 'ended', updated_at = now() where user_id = o.user_id and source = 'shopify'; end if;
end $$;
create function public.shopify_claim(p_email text, p_number text) returns boolean language plpgsql security definer set search_path = '' as $$
declare o text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform private.rate_limit('claim:' || auth.uid(), 10, 3600);
  select id into o from public.shopify_orders where user_id is null and refunded = 0 and email <> '' and email = lower(trim(p_email)) and ltrim(lower(name),'#') = ltrim(lower(trim(p_number)),'#') limit 1;
  -- An exception would also undo the count of attempts, so a wrong number is an ordinary answer.
  return o is not null and private.shopify_apply(o, auth.uid());
end $$;
create function public.shopify_secret() returns jsonb language sql stable security definer set search_path = '' as $$
  select value || jsonb_build_object('secret', (select decrypted_secret from vault.decrypted_secrets where id = (value->>'secret_id')::uuid)) from public.site_settings where key = 'shopify' $$;
create function public.shopify_save(p_payment jsonb, p_secret text, p_test boolean) returns void language plpgsql security definer set search_path = '' as $$
declare old uuid := (private.setting('shopify','secret_id'))::uuid; s uuid := old;
begin
  if p_secret <> '' then s := vault.create_secret(p_secret); if old is not null then delete from vault.secrets where id = old; end if; end if;
  update public.site_settings set value = p_payment where key = 'payment';
  update public.site_settings set value = value || jsonb_build_object('secret_id', s, 'test', p_test) where key = 'shopify';
end $$;
create function public.shopify_seen() returns void language sql security definer set search_path = '' as $$ update public.site_settings set value = value || jsonb_build_object('last_seen', now()) where key = 'shopify' $$;

-- ───────────── own AI accounts
create table public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id smallint references public.departments(id),               -- null = every department
  kind text not null check (kind in ('text','voice')),
  provider text not null check (provider in ('anthropic','openai','google','elevenlabs')),
  model text not null check (length(model) between 1 and 200), model_name text not null,
  hint text not null,                                                       -- last four characters of the key
  secret_id uuid not null,
  created_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((kind = 'voice') = (provider = 'elevenlabs')),
  unique nulls not distinct (company_id, department_id, kind)
);
create function private.forget_secret() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.secret_id <> new.secret_id then delete from vault.secrets where id = old.secret_id; end if; return null;
end $$;
create trigger forget_secret after update or delete on public.ai_connections for each row execute function private.forget_secret();
create function public.connection_save(p_company uuid, p_department smallint, p_kind text, p_provider text, p_model text, p_model_name text, p_secret text, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.ai_connections; s uuid; h text;
begin
  select * into old from public.ai_connections where company_id = p_company and department_id is not distinct from p_department and kind = p_kind for update;
  if p_secret is null then s := old.secret_id; h := old.hint; else s := vault.create_secret(p_secret); h := right(p_secret, 4); end if;
  insert into public.ai_connections(company_id, department_id, kind, provider, model, model_name, hint, secret_id, created_by) values (p_company, p_department, p_kind, p_provider, p_model, left(p_model_name,200), h, s, p_user)
  on conflict (company_id, department_id, kind) do update set provider = excluded.provider, model = excluded.model, model_name = excluded.model_name, hint = excluded.hint, secret_id = excluded.secret_id, created_by = excluded.created_by, updated_at = now();
end $$;
/* The department's own account, else the one for all departments. */
create function public.connection_use(p_company uuid, p_department smallint, p_kind text, p_exact boolean default false) returns table(provider text, model text, secret text)
language sql stable security definer set search_path = '' as $$
  select c.provider, c.model, d.decrypted_secret from public.ai_connections c join vault.decrypted_secrets d on d.id = c.secret_id
  where c.company_id = p_company and c.kind = p_kind and case when p_exact then c.department_id is not distinct from p_department else c.department_id is null or c.department_id = p_department end
  order by c.department_id nulls last limit 1 $$;
create function public.allow(p_bucket text, p_most int, p_seconds int) returns void language sql security definer set search_path = '' as $$ select private.rate_limit(p_bucket, p_most, p_seconds) $$;

-- ───────────── what everybody may see, and the account's own state
create function public.site_info() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('contact', (select value from public.site_settings where key = 'contact'), 'trial_days', private.setting('limits','trial_days')::int,
    'selling', private.setting('payment','enabled')::boolean, 'plans', (select jsonb_agg(to_jsonb(p) || jsonb_build_object('shop', case when private.setting('payment','enabled')::boolean then
      (select jsonb_build_object('price', x->'price', 'currency', x->'currency') from public.site_settings s, lateral (select s.value->'products'->p.id as x) y where s.key = 'payment' and x is not null) end) order by p.position) from public.plans p)) $$;
create function public.my_account() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('admin', private.is_platform_admin(), 'open', private.account_open(s.user_id), 'plan', s.plan_id, 'status', s.status, 'source', s.source, 'paid_until', s.paid_until, 'suspended', s.suspended,
    'commands', (select count(*) from public.commands c join public.company_members m on m.company_id = c.company_id and m.role = 'owner' and m.user_id = s.user_id where c.created_at >= date_trunc('month', now())),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'plan', plan_id, 'amount', amount, 'currency', currency, 'refunded', refunded, 'at', created_at) order by created_at desc) from public.shopify_orders where user_id = s.user_id), '[]'))
  from public.subscriptions s where s.user_id = (select auth.uid()) $$;
create function public.company_access(p_company uuid) returns boolean language sql stable security definer set search_path = '' as $$ select private.is_member(p_company) and private.company_open(p_company) $$;
create function public.send_contact(p_name text, p_email text, p_message text) returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Without an account there is nobody to count, so all visitors together share one limit.
  perform private.rate_limit('contact:' || coalesce(auth.uid()::text, 'visitors'), case when auth.uid() is null then 60 else 5 end, 3600);
  insert into public.contact_requests(name, email, message, user_id) values (trim(p_name), lower(trim(p_email)), trim(p_message), auth.uid());
end $$;

-- ───────────── administration. Every function checks the role itself.
create function public.admin_dashboard() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.must_be_admin(); return (select jsonb_build_object(
  'accounts', count(*), 'active', count(*) filter (where s.status = 'active' and private.account_open(s.user_id)), 'trials', count(*) filter (where s.status = 'trial' and private.account_open(s.user_id)),
  'ended', count(*) filter (where not private.account_open(s.user_id) and not s.suspended), 'suspended', count(*) filter (where s.suspended),
  'ending', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'on', x.paid_until) order by x.paid_until) from public.subscriptions x join public.users u on u.id = x.user_id where x.status = 'trial' and x.paid_until between now() and now() + interval '3 days'), '[]'),
  'open_requests', (select count(*) from public.contact_requests where not handled), 'old_requests', (select count(*) from public.contact_requests where not handled and created_at < now() - interval '1 day'),
  'unmatched', (select count(*) from public.shopify_orders where user_id is null and refunded < amount), 'companies', (select count(*) from public.companies where not is_demo),
  'failed_tasks', (select count(*) from public.tasks where status = 'failed' and created_at > now() - interval '7 days'),
  'commands', (select count(*) from public.commands where created_at > now() - interval '30 days'),
  'by_plan', (select jsonb_object_agg(p.id, (select count(*) from public.subscriptions y where y.plan_id = p.id and y.status = 'active' and private.account_open(y.user_id))) from public.plans p),
  'revenue', coalesce((select jsonb_agg(r) from (select to_char(created_at, 'YYYY-MM') as month, currency, sum(amount - refunded) as amount from public.shopify_orders where created_at > now() - interval '1 year' group by 1, 2) r), '[]'),
  'limits', (select value from public.site_settings where key = 'limits'), 'payment', (select value from public.site_settings where key = 'payment'), 'contact', (select value from public.site_settings where key = 'contact'),
  'shopify', (select value - 'secret_id' || jsonb_build_object('secret', value->>'secret_id' is not null) from public.site_settings where key = 'shopify')) from public.subscriptions s); end $$;
create function public.admin_customers(p_search text default '', p_page int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.must_be_admin(); return coalesce((select jsonb_agg(r) from (select u.id, u.email, u.full_name, u.created_at, s.plan_id, s.status, s.source, s.paid_until, s.suspended, private.account_open(u.id) as open,
    exists(select 1 from public.platform_admins a where a.user_id = u.id) as admin, (select string_agg(c.name, ', ') from public.company_members m join public.companies c on c.id = m.company_id where m.user_id = u.id and m.role = 'owner') as companies
  from public.users u join public.subscriptions s on s.user_id = u.id
  where p_search = '' or position(lower(p_search) in lower(u.email || ' ' || u.full_name || ' ' || coalesce((select string_agg(c.name, ' ') from public.company_members m join public.companies c on c.id = m.company_id where m.user_id = u.id), ''))) > 0
  order by u.created_at desc limit 51 offset greatest(p_page, 0) * 50) r), '[]'); end $$;
create function public.admin_payments() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.must_be_admin(); return coalesce((select jsonb_agg(r) from (select id, name, email, account, plan_id, amount, currency, refunded, user_id is not null as matched, created_at from public.shopify_orders order by created_at desc limit 500) r), '[]'); end $$;
create function public.admin_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.must_be_admin(); return coalesce((select jsonb_agg(r) from (select id, name, email, message, handled, created_at from public.contact_requests order by created_at desc limit 300) r), '[]'); end $$;
create function public.admin_handle(p_id bigint, p_handled boolean) returns void language plpgsql security definer set search_path = '' as $$ begin perform private.must_be_admin(); update public.contact_requests set handled = p_handled where id = p_id; end $$;
create function public.admin_set_account(p_user uuid, p_plan text, p_until date, p_open_end boolean, p_suspended boolean) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.must_be_admin();
  if p_suspended and exists(select 1 from public.platform_admins where user_id = p_user) then raise exception 'An administrator cannot be suspended'; end if;
  update public.subscriptions s set suspended = p_suspended, plan_id = p_plan,
    -- Only a changed date or plan turns the account into one that is managed by hand.
    status = case when p_open_end or p_until is distinct from s.paid_until::date then case when p_open_end or p_until >= current_date then 'active' else 'ended' end else s.status end,
    source = case when p_open_end or p_until is distinct from s.paid_until::date then 'manual' else s.source end,
    paid_until = case when p_open_end then null when p_until is distinct from s.paid_until::date then p_until::timestamptz + interval '1 day' else s.paid_until end, updated_at = now() where user_id = p_user;
  if not found then raise exception 'Account not found'; end if; end $$;
create function public.admin_match(p_order text, p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid; begin perform private.must_be_admin(); select id into u from public.users where email = lower(trim(p_email)); if u is null or not private.shopify_apply(p_order, u) then raise exception 'The payment could not be connected to this account'; end if; end $$;
create function public.admin_save_contact(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k text; o jsonb := '{}'; begin perform private.must_be_admin();
  foreach k in array array['company','person','email','phone','whatsapp','address','tax','hours','instagram','website'] loop if length(trim(coalesce(p->>k,''))) > 0 then o := o || jsonb_build_object(k, left(trim(p->>k), 300)); end if; end loop;
  if o ? 'email' and o->>'email' not like '%_@_%._%' then raise exception 'The e-mail address is not valid'; end if;
  update public.site_settings set value = o where key = 'contact'; end $$;
create function public.admin_save_limits(p_trial int, p_customers int) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.must_be_admin(); if p_trial not between 0 and 90 or p_customers not between 0 and 1000000 then raise exception 'Enter 0 to 90 days and a customer limit of 0 or more'; end if;
  update public.site_settings set value = jsonb_build_object('trial_days', p_trial, 'max_customers', p_customers) where key = 'limits'; end $$;
create function public.admin_save_plans(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; begin perform private.must_be_admin();
  for x in select * from jsonb_array_elements(p) loop
    update public.plans set price = nullif(x->>'price','')::numeric, currency = upper(x->>'currency'), companies = (x->>'companies')::int, members = (x->>'members')::int, commands = (x->>'commands')::int, own_ai = (x->>'own_ai')::boolean, recommended = (x->>'recommended')::boolean where id = x->>'id';
  end loop; end $$;

-- ───────────── rights
do $$ declare t text; f regprocedure; begin
  foreach t in array array['platform_admins','site_settings','plans','contact_requests','subscriptions','shopify_orders','ai_connections'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant all on public.%I to service_role', t); end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) loop execute format('revoke execute on function %s from public, anon', f); end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname in ('my_account','company_access','send_contact','shopify_claim','site_info')) loop execute format('revoke execute on function %s from authenticated', f); execute format('grant execute on function %s to authenticated', f); end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('work_allowed','shopify_record','shopify_refund','shopify_secret','shopify_save','shopify_seen','connection_save','connection_use','allow') loop execute format('revoke execute on function %s from authenticated', f); end loop;
end $$;
grant execute on all functions in schema public to service_role;
grant execute on function public.site_info(), public.send_contact(text, text, text) to anon;
grant execute on function private.company_open(uuid), private.is_platform_admin() to authenticated;
grant select on public.ai_connections to authenticated;
revoke select on public.ai_connections from authenticated; grant select (id, company_id, department_id, kind, provider, model, model_name, hint, updated_at) on public.ai_connections to authenticated;
create policy read on public.ai_connections for select to authenticated using (private.is_member(company_id));
create policy del on public.ai_connections for delete to authenticated using (private.is_admin(company_id)); grant delete on public.ai_connections to authenticated;
