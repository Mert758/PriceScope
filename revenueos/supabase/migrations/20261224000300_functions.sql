-- Operations the web app calls. Each one checks who is asking.

create function private.on_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.users (id, email, full_name, locale) values (
      new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
      case when new.raw_user_meta_data ->> 'locale' in ('en', 'tr', 'de', 'es', 'ar') then new.raw_user_meta_data ->> 'locale' else 'en' end);
  else
    update public.users set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end $$;
create trigger revenueos_user_created after insert on auth.users for each row execute function private.on_auth_user();
create trigger revenueos_user_email after update of email on auth.users for each row when (old.email is distinct from new.email) execute function private.on_auth_user();

/* A new business starts a 14-day Professional trial. A second one needs an Enterprise subscription. */
create function public.create_business(p_name text, p_industry text, p_currency text, p_opening_balance numeric, p_opening_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); b uuid; parent uuid; owned int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtext('create_business:' || me));
  select count(*) into owned from public.memberships where user_id = me and role = 'owner';
  if owned > 0 then
    select coalesce(s.parent_business_id, s.business_id) into parent
      from public.memberships m join public.subscriptions s using (business_id)
      where m.user_id = me and m.role = 'owner' and private.feature(m.business_id, 'multi_business') = 'true' limit 1;
    if parent is null then raise exception 'enterprise_required'; end if;
  end if;
  update public.users set trial_ends_at = coalesce(trial_ends_at, now() + interval '14 days') where id = me;
  insert into public.businesses (name, industry, currency, opening_balance, opening_date)
    values (trim(p_name), p_industry, p_currency, p_opening_balance, p_opening_date) returning id into b;
  insert into public.memberships (business_id, user_id, role) values (b, me, 'owner');
  insert into public.subscriptions (business_id, plan_id, status, source, trial_ends_at, parent_business_id)
    values (b, case when parent is null then 'professional' else 'enterprise' end, 'trialing', 'trial', case when parent is null then (select trial_ends_at from public.users where id = me) end, parent);
  return b;
end $$;

/*
 * Everything the calculation engine needs, in one consistent read. Runs with the caller's rights.
 * Records older than the plan's history are folded into the opening balance, so cash stays correct.
 */
-- Nested loops are off here and in import_records: directly after a large import the planner has no
-- statistics, expects a handful of rows, and would otherwise compare every sale with every item.
create function public.business_dataset(p_business uuid) returns jsonb
language plpgsql stable set search_path = '' set enable_nestloop = off as $$
declare biz public.businesses; cutoff date; carried numeric := 0; months int;
begin
  select * into biz from public.businesses where id = p_business;
  if not found then raise exception 'not_found'; end if;
  months := coalesce((private.feature(p_business, 'history_months'))::int, 12);
  cutoff := (current_date - make_interval(months => months))::date;
  if biz.opening_date < cutoff then
    select coalesce((select sum(round(i.quantity * i.unit_price, 2) - i.discount) from public.sales s join public.sale_items i on i.business_id = s.business_id and i.sale_id = s.id
                       where s.business_id = p_business and s.status = 'completed' and s.sold_on >= biz.opening_date and s.sold_on < cutoff), 0)
         + coalesce((select sum(case direction when 'receivable' then amount else -amount end) from public.invoices where business_id = p_business and paid_on >= biz.opening_date and paid_on < cutoff), 0)
         - coalesce((select sum(amount) from public.expenses where business_id = p_business and paid_on >= biz.opening_date and paid_on < cutoff), 0)
         + coalesce((select sum(amount) from public.cash_transactions where business_id = p_business and occurred_on >= biz.opening_date and occurred_on < cutoff), 0)
      into carried;
    biz.opening_balance := biz.opening_balance + carried;
    biz.opening_date := cutoff;
  end if;
  return jsonb_build_object(
    'business', to_jsonb(biz),
    'history_from', cutoff,
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email)) from public.suppliers where business_id = p_business), '[]'),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sku', sku, 'category', category, 'price', price, 'unit_cost', unit_cost, 'supplier_id', supplier_id, 'active', active) order by name) from public.products where business_id = p_business), '[]'),
    'customers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'phone', phone) order by name) from public.customers where business_id = p_business), '[]'),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'sold_on', s.sold_on, 'reference', s.reference, 'customer_id', s.customer_id, 'channel', s.channel, 'status', s.status, 'items', i.items) order by s.sold_on)
      from public.sales s
      join (select sale_id, jsonb_agg(jsonb_build_object('product_id', product_id, 'description', description, 'quantity', quantity, 'unit_price', unit_price, 'unit_cost', unit_cost, 'discount', discount)) items
              from public.sale_items where business_id = p_business group by sale_id) i on i.sale_id = s.id
      where s.business_id = p_business and s.sold_on >= cutoff), '[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'spent_on', spent_on, 'amount', amount, 'category', category, 'vendor', vendor, 'description', description, 'paid_on', paid_on, 'due_on', due_on, 'recurring', recurring, 'receipt_path', receipt_path) order by spent_on desc)
      from public.expenses where business_id = p_business and (spent_on >= cutoff or paid_on is null or paid_on >= cutoff)), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'direction', direction, 'number', number, 'party', party, 'category', category, 'issued_on', issued_on, 'due_on', due_on, 'amount', amount, 'direct_cost', direct_cost, 'paid_on', paid_on) order by issued_on desc)
      from public.invoices where business_id = p_business and (issued_on >= cutoff or paid_on is null or paid_on >= cutoff)), '[]'),
    'cash', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'occurred_on', occurred_on, 'amount', amount, 'kind', kind, 'note', note) order by occurred_on desc)
      from public.cash_transactions where business_id = p_business and occurred_on >= cutoff), '[]'));
end $$;

/*
 * Tells the planner about a large import at once. This also discards query plans that pooled connections
 * made while the tables were small; with those, deleting a large import would scan a whole table per sale.
 */
create function private.refresh_statistics() returns void
language plpgsql security definer set search_path = '' as
$$ begin analyze public.sales; analyze public.sale_items; analyze public.products; analyze public.customers; analyze public.expenses; end $$;

/*
 * Saves reviewed rows in one transaction: all of them or none. Only adds; it never changes a recorded sale,
 * expense or invoice. Products, customers and suppliers are matched by name and created when missing.
 * Runs with the caller's rights, so row level security decides.
 */
create function public.import_records(p_business uuid, p_kind text, p_source text, p_file text, p_rows jsonb) returns uuid
language plpgsql set search_path = '' set enable_nestloop = off as $$
declare batch uuid; n int := jsonb_array_length(p_rows);
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if n = 0 or n > 20000 then raise exception 'bad_row_count'; end if;
  perform public.import_rate_limit(p_business);
  insert into public.import_batches (business_id, kind, source, file_name, row_count, created_by) values (p_business, p_kind, p_source, left(p_file, 255), n, auth.uid()) returning id into batch;

  if p_kind = 'sales' then
    create temp table _s on commit drop as
      select gen_random_uuid() as id, (row ->> 'sold_on')::date as sold_on, nullif(row ->> 'reference', '') as reference, nullif(trim(row ->> 'customer'), '') as customer,
             nullif(row ->> 'channel', '') as channel, coalesce(row ->> 'status', 'completed') as status, row -> 'items' as items
      from jsonb_array_elements(p_rows) row;
    create temp table _i on commit drop as
      select s.id as sale_id, trim(coalesce(i ->> 'product', '')) as product, nullif(trim(i ->> 'category'), '') as category, (i ->> 'quantity')::numeric as quantity,
             (i ->> 'unit_price')::numeric as unit_price, (i ->> 'unit_cost')::numeric as unit_cost, coalesce((i ->> 'discount')::numeric, 0) as discount
      from _s s, jsonb_array_elements(s.items) i;
    insert into public.products (business_id, name, category, price, unit_cost, import_id)
      select distinct on (lower(product)) p_business, product, category, unit_price, coalesce(unit_cost, 0), batch from _i where product <> '' order by lower(product)
      on conflict do nothing;
    insert into public.customers (business_id, name, import_id)
      select distinct on (lower(s.customer)) p_business, s.customer, batch
      from _s s left join public.customers c on c.business_id = p_business and lower(c.name) = lower(s.customer)
      where s.customer is not null and c.id is null order by lower(s.customer);
    insert into public.sales (id, business_id, sold_on, reference, customer_id, channel, status, import_id)
      select s.id, p_business, s.sold_on, s.reference, c.id, s.channel, s.status, batch
      from _s s left join (select distinct on (lower(name)) id, lower(name) as key from public.customers where business_id = p_business order by lower(name), created_at) c on c.key = lower(s.customer);
    insert into public.sale_items (business_id, sale_id, product_id, description, quantity, unit_price, unit_cost, discount)
      select p_business, i.sale_id, p.id, i.product, i.quantity, i.unit_price, coalesce(i.unit_cost, p.unit_cost, 0), i.discount
      from _i i left join public.products p on p.business_id = p_business and lower(p.name) = lower(i.product);
    drop table _i; drop table _s;
  elsif p_kind = 'expenses' then
    insert into public.expenses (business_id, spent_on, amount, category, vendor, description, paid_on, due_on, recurring, import_id)
      select p_business, spent_on, amount, category, vendor, description, paid_on, due_on, coalesce(recurring, false), batch
      from jsonb_to_recordset(p_rows) as r(spent_on date, amount numeric, category text, vendor text, description text, paid_on date, due_on date, recurring boolean);
  elsif p_kind = 'invoices' then
    insert into public.invoices (business_id, direction, number, party, category, issued_on, due_on, amount, direct_cost, paid_on, import_id)
      select p_business, direction, number, party, coalesce(category, 'other'), issued_on, due_on, amount, coalesce(direct_cost, 0), paid_on, batch
      from jsonb_to_recordset(p_rows) as r(direction text, number text, party text, category text, issued_on date, due_on date, amount numeric, direct_cost numeric, paid_on date);
  elsif p_kind = 'products' then
    insert into public.suppliers (business_id, name)
      select distinct on (lower(trim(supplier))) p_business, trim(supplier) from jsonb_to_recordset(p_rows) as r(supplier text) where nullif(trim(supplier), '') is not null
      on conflict do nothing;
    insert into public.products (business_id, name, sku, category, price, unit_cost, supplier_id, import_id)
      select p_business, trim(r.name), r.sku, r.category, r.price, coalesce(r.unit_cost, 0), s.id, batch
      from jsonb_to_recordset(p_rows) as r(name text, sku text, category text, price numeric, unit_cost numeric, supplier text)
      left join public.suppliers s on s.business_id = p_business and lower(s.name) = lower(trim(r.supplier));
  elsif p_kind = 'customers' then
    insert into public.customers (business_id, name, email, phone, import_id)
      select p_business, trim(name), email, phone, batch from jsonb_to_recordset(p_rows) as r(name text, email text, phone text);
  else raise exception 'bad_kind';
  end if;
  if n >= 1000 then perform private.refresh_statistics(); end if;
  return batch;
end $$;

/* One sale entered by hand, with its items, in one step. */
create function public.save_sale(p_business uuid, p_sale jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare s uuid;
begin
  if jsonb_array_length(p_sale -> 'items') not between 1 and 200 then raise exception 'bad_row_count'; end if;
  insert into public.sales (business_id, sold_on, reference, customer_id, channel)
    values (p_business, (p_sale ->> 'sold_on')::date, nullif(p_sale ->> 'reference', ''), (p_sale ->> 'customer_id')::uuid, nullif(p_sale ->> 'channel', '')) returning id into s;
  insert into public.sale_items (business_id, sale_id, product_id, description, quantity, unit_price, unit_cost, discount)
    select p_business, s, product_id, coalesce(description, ''), quantity, unit_price, coalesce(unit_cost, 0), coalesce(discount, 0)
    from jsonb_to_recordset(p_sale -> 'items') as r(product_id uuid, description text, quantity numeric, unit_price numeric, unit_cost numeric, discount numeric);
  return s;
end $$;

create function public.import_rate_limit(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_business not in (select private.my_businesses()) then raise exception 'not_found'; end if;
  perform private.rate_limit('import:' || auth.uid(), 60, 3600);
  insert into public.usage_events (business_id, user_id, kind) values (p_business, auth.uid(), 'import');
end $$;

/* The caller's businesses with the subscription that applies to each. `active` is what the access rules use. */
create function public.my_workspaces() returns table (id uuid, name text, role text, active boolean, features jsonb, plan_id text, status text, source text, trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean, parent_business_id uuid)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, m.role, private.has_access(b.id), p.features, e.plan_id, e.status, e.source, e.trial_ends_at, e.current_period_end, e.cancel_at_period_end, s.parent_business_id
  from public.memberships m join public.businesses b on b.id = m.business_id join public.subscriptions s on s.business_id = b.id
  join public.subscriptions e on e.business_id = coalesce(s.parent_business_id, s.business_id) join public.plans p on p.id = e.plan_id
  where m.user_id = (select auth.uid()) order by m.created_at
$$;

/* Team (Enterprise) ----------------------------------------------------------------------------- */
create function public.team(p_business uuid) returns table (user_id uuid, email text, full_name text, role text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email, u.full_name, m.role, m.created_at from public.memberships m join public.users u on u.id = m.user_id
  where m.business_id = p_business and p_business in (select private.my_businesses()) order by m.created_at
$$;

-- The id is random and works as the secret in the invitation link that the inviter passes on.
create function public.invite_member(p_business uuid, p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  if p_business not in (select private.managed()) then raise exception 'not_allowed'; end if;
  if private.feature(p_business, 'multi_business') is distinct from 'true' then raise exception 'enterprise_required'; end if;
  perform private.rate_limit('invite:' || auth.uid(), 30, 3600);
  insert into public.invitations (business_id, email, role, invited_by) values (p_business, lower(trim(p_email)), p_role, auth.uid())
    on conflict (business_id, email) do update set role = excluded.role, id = gen_random_uuid(), created_at = now() returning id into i;
  return i;
end $$;

/* Accounts can exist without a checked e-mail address. Those see an invitation only with its link. */
create function private.address_checked(u auth.users) returns boolean
language sql immutable set search_path = '' as
$$ select u.email_confirmed_at is not null and u.raw_app_meta_data ->> 'address_unchecked' is distinct from 'true' $$;

create function public.my_invitations(p_id uuid default null) returns table (id uuid, business_name text, role text)
language sql stable security definer set search_path = '' as $$
  select i.id, b.name, i.role from public.invitations i join public.businesses b on b.id = i.business_id
  join auth.users u on u.id = auth.uid() and lower(u.email) = i.email
  where private.address_checked(u) or i.id = p_id
$$;

create function public.answer_invitation(p_id uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.invitations;
begin
  delete from public.invitations x using auth.users u
    where x.id = p_id and u.id = auth.uid() and lower(u.email) = x.email returning x.* into i;
  if i.id is null then raise exception 'not_found'; end if;
  if p_accept then
    insert into public.memberships (business_id, user_id, role) values (i.business_id, auth.uid(), i.role) on conflict do nothing;
    return i.business_id;
  end if;
  return null;
end $$;

/* Leaving --------------------------------------------------------------------------------------- */
create function private.assert_no_paid_subscription(b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.subscriptions where business_id = b and stripe_subscription_id is not null and status in ('active', 'past_due', 'trialing') and not cancel_at_period_end) then
    raise exception 'cancel_subscription_first';
  end if;
end $$;

create function public.delete_business(p_business uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role(p_business) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if (select name from public.businesses where id = p_business) is distinct from trim(p_name) then raise exception 'name_mismatch'; end if;
  perform private.assert_no_paid_subscription(p_business);
  delete from public.businesses where id = p_business;
end $$;

create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  for b in select business_id from public.memberships where user_id = auth.uid() and role = 'owner' loop
    perform private.assert_no_paid_subscription(b);
    delete from public.businesses where id = b;
  end loop;
  delete from auth.users where id = auth.uid();
end $$;

/* Messages from people --------------------------------------------------------------------------- */
create function public.report_issue(p_business uuid, p_subject text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  perform private.rate_limit('issue:' || auth.uid(), 10, 3600);
  insert into public.issues (user_id, business_id, subject, body)
    values (auth.uid(), case when p_business in (select private.my_businesses()) then p_business end, trim(p_subject), trim(p_body));
end $$;

create function private.caller_address() returns text
language sql stable set search_path = '' as
$$ select coalesce(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1), 'unknown') $$;

create function public.contact_sales(p_name text, p_email text, p_company text, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('contact:' || private.caller_address(), 5, 3600);
  insert into public.contact_requests (name, email, company, message) values (trim(p_name), lower(trim(p_email)), nullif(trim(p_company), ''), trim(p_message));
end $$;

create function public.log_client_error(p_message text, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform private.rate_limit('error:' || auth.uid(), 30, 3600);
  insert into public.error_log (source, message, context, user_id) values ('web', left(p_message, 500), jsonb_build_object('path', left(p_path, 200)), auth.uid());
end $$;

/* Sign-up through the server function: limited per internet address. */
create function public.signup_allowed(p_address text) returns void
language plpgsql security definer set search_path = '' as $$ begin perform private.rate_limit('signup:' || left(p_address, 64), 5, 3600); end $$;

/* AI quota: called by the server function only --------------------------------------------------- */
create function public.ai_begin(p_business uuid, p_user uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare allowed int; used int; ev bigint;
begin
  if not exists (select 1 from public.memberships where business_id = p_business and user_id = p_user) then raise exception 'not_allowed'; end if;
  perform private.rate_limit('ai:' || p_user, 10, 60);
  allowed := coalesce((private.feature(p_business, 'ai_questions'))::int, 0);
  if allowed = 0 then raise exception 'subscription_required'; end if;
  perform pg_advisory_xact_lock(hashtext('ai:' || p_business));
  select count(*) into used from public.usage_events where business_id = p_business and kind = 'ai_question' and created_at >= date_trunc('month', now()) and coalesce((meta ->> 'ok')::boolean, true);
  if used >= allowed then raise exception 'ai_quota_reached'; end if;
  insert into public.usage_events (business_id, user_id, kind) values (p_business, p_user, 'ai_question') returning id into ev;
  return ev;
end $$;

create function public.ai_quota(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('allowed', coalesce((private.feature(p_business, 'ai_questions'))::int, 0),
    'used', (select count(*) from public.usage_events where business_id = p_business and kind = 'ai_question' and created_at >= date_trunc('month', now()) and coalesce((meta ->> 'ok')::boolean, true)))
  where p_business in (select private.my_businesses())
$$;

/* Stripe events: called by the webhook only. Returns false for an event that was already handled. */
create function public.stripe_event_once(p_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.stripe_events (id) values (p_id) on conflict do nothing;
  return found;
end $$;
create function public.stripe_event_forget(p_id text) returns void
language sql security definer set search_path = '' as $$ delete from private.stripe_events where id = p_id $$;

/* Administration --------------------------------------------------------------------------------- */
create function private.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as
$$ begin if not private.is_admin() then raise exception 'not_allowed' using errcode = '42501'; end if; end $$;

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.users),
    'businesses', (select count(*) from public.businesses),
    'trials', (select count(*) from public.subscriptions where parent_business_id is null and status = 'trialing' and trial_ends_at > now()),
    'paying', (select count(*) from public.subscriptions where parent_business_id is null and status = 'active' and source = 'stripe'),
    'mrr_cents', (select coalesce(sum(p.price_cents), 0) from public.subscriptions s join public.plans p on p.id = s.plan_id where s.status = 'active' and s.source = 'stripe'),
    'open_issues', (select count(*) from public.issues where status <> 'resolved'),
    'errors_24h', (select count(*) from public.error_log where created_at > now() - interval '24 hours'),
    'database_bytes', pg_database_size(current_database()),
    'ai', (select jsonb_build_object('questions', count(*), 'failed', count(*) filter (where (meta ->> 'ok')::boolean is false),
             'median_ms', percentile_cont(0.5) within group (order by (meta ->> 'duration_ms')::numeric),
             'input_tokens', coalesce(sum((meta ->> 'input_tokens')::bigint), 0), 'output_tokens', coalesce(sum((meta ->> 'output_tokens')::bigint), 0))
           from public.usage_events where kind = 'ai_question' and created_at > now() - interval '30 days'),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date,
                'signups', (select count(*) from public.users where created_at >= d and created_at < d + interval '1 day'),
                'questions', (select count(*) from public.usage_events where kind = 'ai_question' and created_at >= d and created_at < d + interval '1 day'),
                'imports', (select count(*) from public.usage_events where kind = 'import' and created_at >= d and created_at < d + interval '1 day')) order by d)
              from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d));
end $$;

create function public.admin_accounts(p_search text default '', p_offset int default 0) returns table
  (user_id uuid, email text, full_name text, platform_role text, created_at timestamptz, last_sign_in_at timestamptz, business_id uuid, business_name text, role text, plan_id text, status text, source text, trial_ends_at timestamptz, current_period_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return query select u.id, u.email, u.full_name, u.platform_role, u.created_at, a.last_sign_in_at, b.id, b.name, m.role, s.plan_id, s.status, s.source, s.trial_ends_at, s.current_period_end
    from public.users u join auth.users a on a.id = u.id
    left join public.memberships m on m.user_id = u.id left join public.businesses b on b.id = m.business_id left join public.subscriptions s on s.business_id = b.id
    where p_search = '' or position(lower(p_search) in lower(u.email || ' ' || u.full_name || ' ' || coalesce(b.name, ''))) > 0
    order by u.created_at desc, b.name limit 50 offset greatest(p_offset, 0);
end $$;

/* Manual plans, e.g. an Enterprise contract. Subscriptions paid through Stripe are changed in Stripe. */
create function public.admin_set_subscription(p_business uuid, p_plan text, p_status text, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  if p_status not in ('trialing', 'active', 'canceled') then raise exception 'bad_status'; end if;
  if exists (select 1 from public.subscriptions where business_id = p_business and stripe_subscription_id is not null and status in ('active', 'past_due', 'trialing')) then raise exception 'managed_by_stripe'; end if;
  update public.subscriptions set plan_id = p_plan, status = p_status, source = case when p_status = 'trialing' then 'trial' else 'manual' end,
    trial_ends_at = case when p_status = 'trialing' then coalesce(p_until, now() + interval '14 days') end,
    current_period_end = case when p_status = 'active' then p_until end, cancel_at_period_end = false, updated_at = now()
  where business_id = p_business and parent_business_id is null;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.admin_save_plan(p_id text, p_price_cents int, p_features jsonb, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  if p_id <> 'enterprise' and p_price_cents is null then raise exception 'price_required'; end if;
  update public.plans set price_cents = p_price_cents, active = p_active, features = features || p_features where id = p_id;
end $$;

create function public.admin_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return jsonb_build_object(
    'issues', coalesce((select jsonb_agg(x) from (select i.id, i.subject, i.body, i.status, i.created_at, u.email, b.name as business from public.issues i left join public.users u on u.id = i.user_id left join public.businesses b on b.id = i.business_id order by (i.status = 'resolved'), i.created_at desc limit 200) x), '[]'),
    'contacts', coalesce((select jsonb_agg(x) from (select * from public.contact_requests order by handled, created_at desc limit 200) x), '[]'),
    'errors', coalesce((select jsonb_agg(x) from (select id, source, message, context, created_at from public.error_log order by created_at desc limit 100) x), '[]'));
end $$;

create function public.admin_set_issue(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$ begin perform private.assert_admin(); update public.issues set status = p_status where id = p_id; end $$;
create function public.admin_set_contact(p_id uuid, p_handled boolean) returns void
language plpgsql security definer set search_path = '' as $$ begin perform private.assert_admin(); update public.contact_requests set handled = p_handled where id = p_id; end $$;
create function public.admin_save_announcement(p_id uuid, p_title text, p_body text, p_level text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  if p_id is null then insert into public.announcements (title, body, level, active) values (trim(p_title), trim(p_body), p_level, p_active);
  else update public.announcements set title = trim(p_title), body = trim(p_body), level = p_level, active = p_active where id = p_id; end if;
end $$;
create function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$ begin perform private.assert_admin(); delete from public.announcements where id = p_id; end $$;

-- Who may call what: nothing by default ----------------------------------------------------------
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon;
revoke execute on function private.rate_limit(text, int, int), private.assert_no_paid_subscription(uuid), private.on_auth_user(), private.subscription(uuid) from authenticated;
grant execute on function
  public.create_business(text, text, text, numeric, date), public.business_dataset(uuid), public.import_records(uuid, text, text, text, jsonb), public.import_rate_limit(uuid), public.save_sale(uuid, jsonb),
  public.my_workspaces(), public.team(uuid), public.invite_member(uuid, text, text), public.my_invitations(uuid), public.answer_invitation(uuid, boolean), public.delete_business(uuid, text), public.delete_account(),
  public.report_issue(uuid, text, text), public.log_client_error(text, text), public.ai_quota(uuid),
  public.admin_overview(), public.admin_accounts(text, int), public.admin_set_subscription(uuid, text, text, timestamptz), public.admin_save_plan(text, int, jsonb, boolean),
  public.admin_inbox(), public.admin_set_issue(uuid, text), public.admin_set_contact(uuid, boolean), public.admin_save_announcement(uuid, text, text, text, boolean), public.admin_delete_announcement(uuid)
  to authenticated;
grant execute on function private.refresh_statistics() to authenticated;
grant execute on function public.contact_sales(text, text, text, text) to anon, authenticated;
grant execute on function public.ai_begin(uuid, uuid), public.signup_allowed(text), public.stripe_event_once(text), public.stripe_event_forget(text) to service_role;
