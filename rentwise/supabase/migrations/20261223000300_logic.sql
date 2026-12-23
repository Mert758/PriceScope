-- Triggers and functions: plan limits, ledger, notifications, automation, audit trail, and the RPCs the app calls.
-- Errors are raised with short codes (e.g. 'plan_limit_buildings'); the app shows them in the user's language.

create function private.org_today(p_org uuid) returns date language sql stable security definer set search_path = public, pg_temp as
$$ select (now() at time zone timezone)::date from organisations where id = p_org $$;

-- ───────────── Accounts ─────────────
create function private.handle_new_user() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into profiles (id, email, full_name, language) values (
    new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120),
    case when new.raw_user_meta_data->>'language' in ('en','tr','de','es','ar') then new.raw_user_meta_data->>'language' else 'en' end);
  return new;
end $$;
create trigger rentwise_new_user after insert on auth.users for each row execute function private.handle_new_user();

create function private.sync_email() returns trigger language plpgsql security definer set search_path = public, pg_temp as
$$ begin update profiles set email = coalesce(new.email, '') where id = new.id; return new; end $$;
create trigger rentwise_email_changed after update of email on auth.users for each row execute function private.sync_email();

-- ───────────── Plans ─────────────
create function private.effective_plan(p_org uuid) returns public.plans language sql stable security definer set search_path = public, pg_temp as $$
  select p from plans p where p.id = coalesce(
    (select plan_id from subscriptions where org_id = p_org
       and (status in ('active','past_due') or (status = 'trialing' and trial_ends_at > now()))),
    (select id from plans where is_fallback)) $$;

create function private.has_feature(p_org uuid, p_feature text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select p_feature = any((private.effective_plan(p_org)).features) $$;

create function private.check_building_limit() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare lim int;
begin
  if new.archived_at is not null or (tg_op = 'UPDATE' and old.archived_at is null) then return new; end if;
  perform 1 from organisations where id = new.org_id for update;  -- one at a time, so parallel inserts cannot pass the limit
  lim := (private.effective_plan(new.org_id)).max_buildings;
  if lim is not null and (select count(*) from buildings where org_id = new.org_id and archived_at is null and id <> new.id) >= lim then
    raise exception 'plan_limit_buildings';
  end if;
  return new;
end $$;
create trigger building_limit before insert or update of archived_at on public.buildings for each row execute function private.check_building_limit();

create function private.check_manager_limit() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare lim int;
begin
  if new.role <> 'manager' then return new; end if;
  perform 1 from organisations where id = new.org_id for update;
  lim := (private.effective_plan(new.org_id)).max_managers;
  if lim is not null and (select count(*) from memberships where org_id = new.org_id and role = 'manager') >= lim then
    raise exception 'plan_limit_managers';
  end if;
  return new;
end $$;
create trigger manager_limit before insert on public.memberships for each row execute function private.check_manager_limit();

create function private.lock_currency() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.timezone) then raise exception 'invalid_timezone'; end if;
  if tg_op = 'UPDATE' and new.currency <> old.currency and (exists (select 1 from transactions where org_id = new.id)
     or exists (select 1 from charges where org_id = new.id) or exists (select 1 from leases where org_id = new.id)) then
    raise exception 'currency_locked';
  end if;
  return new;
end $$;
create trigger organisation_checks before insert or update on public.organisations for each row execute function private.lock_currency();

-- ───────────── Rows never change organisation or building ─────────────
create function private.keep_scope() returns trigger language plpgsql as $$
begin
  if new.org_id <> old.org_id or (to_jsonb(new)->'building_id') is distinct from (to_jsonb(old)->'building_id')
     and tg_table_name in ('apartments','leases','charges','payments') then raise exception 'scope_is_fixed'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['buildings','apartments','owners','residents','leases','charges','payments','expenses','transactions','staff','maintenance_requests','automation_rules'] loop
    execute format('create trigger keep_scope before update on public.%I for each row execute function private.keep_scope()', t);
  end loop;
end $$;

-- ───────────── Finance ─────────────
create function private.check_payment() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare due numeric; paid numeric;
begin
  select amount into due from charges where id = new.charge_id for update;
  select coalesce(sum(amount), 0) into paid from payments where charge_id = new.charge_id and id <> new.id;
  if paid + new.amount > due then raise exception 'payment_exceeds_balance'; end if;
  if new.paid_on > private.org_today(new.org_id) then raise exception 'payment_in_future'; end if;
  return new;
end $$;
create trigger payment_check before insert or update on public.payments for each row execute function private.check_payment();

create function private.check_charge() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.amount < (select coalesce(sum(amount), 0) from payments where charge_id = new.id) then raise exception 'charge_below_paid'; end if;
  return new;
end $$;
create trigger charge_check before update of amount on public.charges for each row execute function private.check_charge();

create function private.payment_to_ledger() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into transactions (org_id, building_id, apartment_id, kind, category, amount, occurred_on, description, source, payment_id)
  select new.org_id, new.building_id, new.apartment_id, 'income', c.kind, new.amount, new.paid_on, c.description, 'payment', new.id
    from charges c where c.id = new.charge_id
  on conflict (payment_id) do update set amount = excluded.amount, occurred_on = excluded.occurred_on;
  return new;
end $$;
create trigger to_ledger after insert or update on public.payments for each row execute function private.payment_to_ledger();

create function private.expense_to_ledger() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into transactions (org_id, building_id, apartment_id, kind, category, amount, occurred_on, description, source, expense_id)
  values (new.org_id, new.building_id, new.apartment_id, 'expense', new.category, new.amount, new.spent_on,
          coalesce(new.description, new.vendor), 'expense', new.id)
  on conflict (expense_id) do update set building_id = excluded.building_id, apartment_id = excluded.apartment_id, category = excluded.category,
    amount = excluded.amount, occurred_on = excluded.occurred_on, description = excluded.description;
  return new;
end $$;
create trigger to_ledger after insert or update on public.expenses for each row execute function private.expense_to_ledger();

create view public.charge_balances with (security_invoker = true) as
select c.*, coalesce(p.paid, 0) as paid_amount, c.amount - coalesce(p.paid, 0) as balance, p.last_paid_on,
  case when coalesce(p.paid, 0) >= c.amount then 'paid'
       when c.due_date < (now() at time zone o.timezone)::date then 'overdue'
       when coalesce(p.paid, 0) > 0 then 'partial'
       else 'pending' end as status
from public.charges c join public.organisations o on o.id = c.org_id
left join lateral (select sum(amount) as paid, max(paid_on) as last_paid_on from public.payments where charge_id = c.id) p on true;
grant select on public.charge_balances to authenticated;

create function private.make_charges(p_org uuid, p_period date) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; m date := date_trunc('month', p_period)::date;
begin
  insert into charges (org_id, building_id, apartment_id, resident_id, lease_id, kind, amount, period, due_date)
  select l.org_id, l.building_id, l.apartment_id, l.resident_id, l.id, k.kind, k.amount, m, greatest(m + l.due_day - 1, l.start_date)
    from leases l cross join lateral (values ('rent', l.rent_amount), ('maintenance_fee', l.fee_amount)) k(kind, amount)
   where l.org_id = p_org and l.status = 'active' and k.amount > 0
     and l.start_date < (m + interval '1 month') and (l.end_date is null or l.end_date >= m)
  on conflict (lease_id, kind, period) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── Notifications ─────────────
create function private.notify(p_org uuid, p_user uuid, p_type text, p_params jsonb, p_link text, p_key text default null) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_user is null then return 0; end if;
  insert into notifications (org_id, user_id, type, params, link, dedupe_key) values (p_org, p_user, p_type, p_params, p_link, p_key)
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create function private.building_managers(p_org uuid, p_building uuid) returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select m.user_id from memberships m where m.org_id = p_org and m.role = 'manager'
     and (m.is_admin or exists (select 1 from manager_buildings mb where mb.membership_id = m.id and mb.building_id = p_building)) $$;

create function private.rule_on(p_org uuid, p_key text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from automation_rules where org_id = p_org and key = p_key and enabled)
     and case when p_key in ('monthly_charges','payment_reminder','overdue_alert') then private.has_feature(p_org, 'automation')
              when p_key in ('monthly_summary','meeting_reminder') then private.has_feature(p_org, 'advanced_automation')
              else true end $$;

create function private.maintenance_before() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.assigned_staff_id is not null and old.assigned_staff_id is null and new.status = old.status
     and new.status in ('submitted','under_review') then new.status := 'assigned'; end if;
  if new.status = 'assigned' and new.assigned_staff_id is null then raise exception 'staff_required'; end if;
  if new.status = 'completed' then new.completed_at := coalesce(new.completed_at, now()); else new.completed_at := null; end if;
  return new;
end $$;
create trigger before_write before insert or update on public.maintenance_requests for each row execute function private.maintenance_before();

create function private.maintenance_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid;
begin
  if tg_op = 'INSERT' or new.status <> old.status then
    insert into maintenance_events (org_id, request_id, kind, status, by_management)
    values (new.org_id, new.id, 'status', new.status, new.building_id in (select private.managed_buildings()));
  end if;
  if tg_op = 'INSERT' and private.rule_on(new.org_id, 'maintenance_new') then
    for u in select * from private.building_managers(new.org_id, new.building_id) loop
      if u is distinct from auth.uid() then
        perform private.notify(new.org_id, u, 'maintenance_new', jsonb_build_object('title', new.title, 'priority', new.priority), '/maintenance/' || new.id);
      end if;
    end loop;
  elsif tg_op = 'UPDATE' and new.status <> old.status and private.rule_on(new.org_id, 'maintenance_status') then
    for u in select user_id from residents where id = new.resident_id union select new.created_by loop
      if u is distinct from auth.uid() then
        perform private.notify(new.org_id, u, 'maintenance_status', jsonb_build_object('title', new.title, 'status', new.status), '/maintenance/' || new.id);
      end if;
    end loop;
  end if;
  return new;
end $$;
create trigger after_write after insert or update on public.maintenance_requests for each row execute function private.maintenance_after();

create function private.comment_before() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind = 'comment' then
    new.by_management := exists (select 1 from maintenance_requests r where r.id = new.request_id and r.building_id in (select private.managed_buildings()));
  end if;
  return new;
end $$;
create trigger before_comment before insert on public.maintenance_events for each row execute function private.comment_before();

create function private.comment_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare r maintenance_requests; u uuid;
begin
  if new.kind <> 'comment' then return new; end if;
  select * into r from maintenance_requests where id = new.request_id;
  for u in select user_id from residents where id = r.resident_id and new.by_management
           union select x from private.building_managers(r.org_id, r.building_id) x where not new.by_management loop
    if u is distinct from new.author_id then
      perform private.notify(r.org_id, u, 'maintenance_comment', jsonb_build_object('title', r.title), '/maintenance/' || r.id);
    end if;
  end loop;
  return new;
end $$;
create trigger after_comment after insert on public.maintenance_events for each row execute function private.comment_after();

create function private.announcement_users(a public.announcements) returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select r.user_id from residents r where r.org_id = a.org_id and r.user_id is not null and (
      a.audience = 'all' or (a.audience = 'residents' and r.id = any(a.target_ids))
      or exists (select 1 from leases l where l.resident_id = r.id and l.status = 'active' and l.building_id = a.building_id
                 and (a.audience = 'building' or (a.audience = 'apartments' and l.apartment_id = any(a.target_ids)))))
  union
  select w.user_id from owners w where a.include_owners and w.org_id = a.org_id and w.user_id is not null and (
      a.audience = 'all' or exists (select 1 from apartments x where x.owner_id = w.id and x.building_id = a.building_id
                 and (a.audience = 'building' or (a.audience = 'apartments' and x.id = any(a.target_ids))))) $$;

create function private.announcement_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.notify(new.org_id, u, case new.kind when 'emergency' then 'emergency' when 'meeting' then 'meeting' else 'announcement' end,
    jsonb_strip_nulls(jsonb_build_object('title', new.title, 'at', new.meeting_at)), '/announcements')
  from private.announcement_users(new) u;
  return new;
end $$;
create trigger after_insert after insert on public.announcements for each row execute function private.announcement_after();

create function private.message_before() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.from_management := not exists (
    select 1 from conversations c left join residents r on r.id = c.resident_id left join owners w on w.id = c.owner_id
    where c.id = new.conversation_id and coalesce(r.user_id, w.user_id) = auth.uid());
  return new;
end $$;
create trigger before_insert before insert on public.messages for each row execute function private.message_before();

create function private.message_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare c conversations; person uuid; person_name text; b uuid;
begin
  update conversations set last_message_at = new.created_at,
    management_read_at = case when new.from_management then new.created_at else management_read_at end,
    person_read_at = case when new.from_management then person_read_at else new.created_at end
  where id = new.conversation_id returning * into c;
  select coalesce(r.user_id, w.user_id), coalesce(r.full_name, w.full_name) into person, person_name
    from conversations x left join residents r on r.id = x.resident_id left join owners w on w.id = x.owner_id where x.id = c.id;
  if new.from_management then
    perform private.notify(new.org_id, person, 'message', '{}', '/messages');
  else
    select building_id into b from leases where resident_id = c.resident_id and status = 'active' limit 1;
    if b is null then select building_id into b from apartments where owner_id = c.owner_id limit 1; end if;
    perform private.notify(new.org_id, u, 'message', jsonb_build_object('name', person_name), '/messages') from private.building_managers(new.org_id, b) u;
  end if;
  return new;
end $$;
create trigger after_insert after insert on public.messages for each row execute function private.message_after();

create function public.mark_conversation_read(p_conversation uuid) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c conversations; person uuid;
begin
  select * into c from conversations where id = p_conversation;
  select user_id into person from residents where id = c.resident_id union all select user_id from owners where id = c.owner_id;
  if person = private.me() then update conversations set person_read_at = now() where id = c.id;
  elsif c.org_id in (select private.admin_orgs()) or c.resident_id in (select private.managed_residents()) or c.owner_id in (select private.managed_owners()) then
    update conversations set management_read_at = now() where id = c.id;
  else raise exception 'not_allowed'; end if;
  return '{}';
end $$;

-- ───────────── Automation ─────────────
create function private.month_totals(p_org uuid, p_month date) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'income', coalesce((select sum(amount) from transactions where org_id = p_org and kind = 'income' and occurred_on >= p_month and occurred_on < p_month + interval '1 month'), 0),
    'expenses', coalesce((select sum(amount) from transactions where org_id = p_org and kind = 'expense' and occurred_on >= p_month and occurred_on < p_month + interval '1 month'), 0),
    'charged', coalesce((select sum(amount) from charges where org_id = p_org and due_date >= p_month and due_date < p_month + interval '1 month'), 0),
    'collected', coalesce((select sum(paid_amount) from charge_balances where org_id = p_org and due_date >= p_month and due_date < p_month + interval '1 month'), 0),
    'requests_opened', (select count(*) from maintenance_requests where org_id = p_org and created_at >= p_month and created_at < p_month + interval '1 month'),
    'requests_completed', (select count(*) from maintenance_requests where org_id = p_org and completed_at >= p_month and completed_at < p_month + interval '1 month')) $$;

create function private.run_automations(p_org uuid, p_manual boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare today date := private.org_today(p_org); res jsonb := '{}'; n int; d int; prev date := (date_trunc('month', today) - interval '1 month')::date; rule automation_rules;
begin
  if (select status from organisations where id = p_org) <> 'active' then return res; end if;
  perform pg_advisory_xact_lock(hashtext('rentwise:' || p_org));
  -- Leases whose start date has arrived become active once the apartment is free.
  update leases l set status = 'active' where org_id = p_org and status = 'upcoming' and start_date <= today
    and id = (select x.id from leases x where x.apartment_id = l.apartment_id and x.status = 'upcoming' order by x.start_date, x.id limit 1)
    and not exists (select 1 from leases x where x.apartment_id = l.apartment_id and x.status = 'active');
  get diagnostics n = row_count; res := res || jsonb_build_object('leases_started', n);

  if private.rule_on(p_org, 'monthly_charges') then
    -- Next month's charges are created ten days ahead; otherwise a reminder before the 1st would have nothing to point to.
    res := res || jsonb_build_object('monthly_charges', private.make_charges(p_org, today)
      + case when date_trunc('month', today + 10) > date_trunc('month', today) then private.make_charges(p_org, today + 10) else 0 end);
  end if;

  if private.rule_on(p_org, 'payment_reminder') then
    select days into d from automation_rules where org_id = p_org and key = 'payment_reminder';
    select coalesce(sum(private.notify(p_org, r.user_id, 'payment_reminder', jsonb_build_object('amount', c.balance, 'due', c.due_date, 'kind', c.kind), '/payments', 'remind:' || c.id)), 0) into n
      from charge_balances c join residents r on r.id = c.resident_id
     where c.org_id = p_org and c.balance > 0 and c.due_date between today and today + d and r.user_id is not null;
    res := res || jsonb_build_object('payment_reminder', n);
  end if;

  if private.rule_on(p_org, 'overdue_alert') then
    select * into rule from automation_rules where org_id = p_org and key = 'overdue_alert';
    select coalesce(sum(private.notify(p_org, x.user_id, 'overdue_digest', jsonb_build_object('count', x.cnt, 'amount', x.total), '/finance', 'overdue:' || p_org || ':' || x.user_id || ':' || today)), 0) into n
      from (select m.user_id, count(*) cnt, sum(c.balance) total from memberships m join charge_balances c on c.org_id = m.org_id
             where m.org_id = p_org and m.role = 'manager' and c.balance > 0 and c.due_date < today - rule.days
               and (m.is_admin or exists (select 1 from manager_buildings mb where mb.membership_id = m.id and mb.building_id = c.building_id))
             group by m.user_id) x;
    if rule.notify_resident then
      select n + coalesce(sum(private.notify(p_org, r.user_id, 'payment_overdue', jsonb_build_object('amount', c.balance, 'due', c.due_date, 'kind', c.kind), '/payments', 'overdue:' || c.id)), 0) into n
        from charge_balances c join residents r on r.id = c.resident_id
       where c.org_id = p_org and c.balance > 0 and c.due_date < today - rule.days and r.user_id is not null;
    end if;
    res := res || jsonb_build_object('overdue_alert', n);
  end if;

  if private.rule_on(p_org, 'monthly_summary') then
    insert into monthly_summaries (org_id, period, data) values (p_org, prev, private.month_totals(p_org, prev)) on conflict (org_id, period) do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      perform private.notify(p_org, m.user_id, 'monthly_summary', jsonb_build_object('period', prev), '/reports', 'summary:' || p_org || ':' || prev || ':' || m.user_id)
        from memberships m where m.org_id = p_org and m.is_admin;
    end if;
    res := res || jsonb_build_object('monthly_summary', n);
  end if;

  if private.rule_on(p_org, 'meeting_reminder') then
    select days into d from automation_rules where org_id = p_org and key = 'meeting_reminder';
    select coalesce(sum(private.notify(p_org, u, 'meeting_reminder', jsonb_build_object('title', a.title, 'at', a.meeting_at), '/announcements', 'meeting:' || a.id || ':' || u)), 0) into n
      from announcements a cross join lateral private.announcement_users(a) u
     where a.org_id = p_org and a.kind = 'meeting' and a.meeting_at > now() and a.meeting_at < now() + make_interval(days => d);
    res := res || jsonb_build_object('meeting_reminder', n);
  end if;

  insert into automation_runs (org_id, result, manual) values (p_org, res, p_manual);
  return res;
end $$;

create function private.run_all_automations() returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare o uuid;
begin for o in select id from organisations where status = 'active' loop perform private.run_automations(o, false); end loop; end $$;
revoke execute on function private.run_all_automations(), private.run_automations(uuid, boolean), private.make_charges(uuid, date),
  private.notify(uuid, uuid, text, jsonb, text, text), private.month_totals(uuid, date) from public, authenticated;

create function public.run_automations(p_org uuid) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.admin_orgs()) then raise exception 'not_allowed'; end if;
  return private.run_automations(p_org, true);
end $$;

create function public.generate_charges(p_org uuid, p_period date) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.admin_orgs()) then raise exception 'not_allowed'; end if;
  return jsonb_build_object('created', private.make_charges(p_org, p_period));
end $$;

-- Sends in-app reminders; reports separately who has no account and so was not reached.
create function public.send_reminders(p_charges uuid[]) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c record; sent int := 0; unreachable int := 0;
begin
  for c in select b.*, r.user_id from charge_balances b join residents r on r.id = b.resident_id
            where b.id = any(p_charges) and b.balance > 0 and b.building_id in (select private.managed_buildings()) loop
    if c.user_id is null then unreachable := unreachable + 1;
    else sent := sent + private.notify(c.org_id, c.user_id, case c.status when 'overdue' then 'payment_overdue' else 'payment_reminder' end,
           jsonb_build_object('amount', c.balance, 'due', c.due_date, 'kind', c.kind), '/payments'); end if;
  end loop;
  return jsonb_build_object('sent', sent, 'unreachable', unreachable);
end $$;

-- ───────────── Organisations, invitations, team ─────────────
create function public.create_organisation(p_name text, p_country text, p_currency text, p_timezone text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare o uuid; s platform_settings; uid uuid := private.me();
begin
  if uid is null then raise exception 'not_allowed'; end if;
  select * into s from platform_settings;
  if not s.signup_open then raise exception 'signup_closed'; end if;
  if exists (select 1 from memberships where user_id = uid and is_admin) and not exists (
       select 1 from memberships m where m.user_id = uid and m.is_admin and private.has_feature(m.org_id, 'multi_organisation')) then
    raise exception 'plan_multi_org'; end if;
  insert into organisations (name, country, currency, timezone) values (trim(p_name), p_country, p_currency, p_timezone) returning id into o;
  insert into subscriptions (org_id, plan_id, status, trial_ends_at) values (o, s.trial_plan, 'trialing', now() + make_interval(days => s.trial_days));
  insert into memberships (org_id, user_id, role, is_admin) values (o, uid, 'manager', true);
  insert into automation_rules (org_id, key, days) values (o,'monthly_charges',0),(o,'payment_reminder',5),(o,'overdue_alert',3),
    (o,'maintenance_new',0),(o,'maintenance_status',0),(o,'monthly_summary',0),(o,'meeting_reminder',2);
  return o;
end $$;

create function public.create_invitation(p_org uuid, p_email text, p_role text, p_is_admin boolean default false, p_buildings uuid[] default '{}',
  p_resident uuid default null, p_owner uuid default null) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare i invitations; lim int;
begin
  if p_role = 'manager' then
    if p_org not in (select private.admin_orgs()) then raise exception 'not_allowed'; end if;
    if not p_is_admin and not private.has_feature(p_org, 'advanced_permissions') then raise exception 'plan_feature'; end if;
    if exists (select 1 from unnest(p_buildings) b where b not in (select id from buildings where org_id = p_org)) then raise exception 'not_allowed'; end if;
    lim := (private.effective_plan(p_org)).max_managers;
    if lim is not null and (select count(*) from memberships where org_id = p_org and role = 'manager')
       + (select count(*) from invitations where org_id = p_org and role = 'manager' and accepted_at is null and expires_at > now()) >= lim then raise exception 'plan_limit_managers'; end if;
  elsif not exists (select 1 from residents r where p_role = 'resident' and r.id = p_resident and r.org_id = p_org and r.user_id is null
                 and (p_org in (select private.admin_orgs()) or r.id in (select private.managed_residents()) or (r.created_by = private.me() and p_org in (select private.managed_orgs())))
                union all select 1 from owners w where p_role = 'owner' and w.id = p_owner and w.org_id = p_org and w.user_id is null
                 and (p_org in (select private.admin_orgs()) or w.id in (select private.managed_owners()) or (w.created_by = private.me() and p_org in (select private.managed_orgs())))) then
    raise exception 'not_allowed';
  end if;
  delete from invitations where org_id = p_org and accepted_at is null and lower(email) = lower(p_email) and role = p_role;
  insert into invitations (org_id, email, role, is_admin, building_ids, resident_id, owner_id)
  values (p_org, lower(trim(p_email)), p_role, p_role = 'manager' and p_is_admin, case when p_role = 'manager' then p_buildings else '{}' end,
          case when p_role = 'resident' then p_resident end, case when p_role = 'owner' then p_owner end) returning * into i;
  return to_jsonb(i);
end $$;

create function public.accept_invitation(p_token text) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare i invitations; uid uuid := private.me(); m uuid;
begin
  if uid is null then raise exception 'not_allowed'; end if;
  select * into i from invitations where token = p_token for update;
  if i.id is null or i.accepted_at is not null or i.expires_at < now() then raise exception 'invitation_invalid'; end if;
  if lower(i.email) <> lower((select email from profiles where id = uid)) then raise exception 'invitation_other_email'; end if;
  insert into memberships (org_id, user_id, role, is_admin) values (i.org_id, uid, i.role, i.is_admin)
    on conflict (org_id, user_id, role) do update set role = excluded.role returning id into m;
  if i.role = 'manager' then
    insert into manager_buildings (org_id, membership_id, building_id) select i.org_id, m, b.id from buildings b where b.org_id = i.org_id and b.id = any(i.building_ids) on conflict do nothing;
  elsif i.role = 'resident' then
    update residents set user_id = uid where id = i.resident_id and user_id is null;
    if not found then raise exception 'invitation_invalid'; end if;
  else
    update owners set user_id = uid where id = i.owner_id and user_id is null;
    if not found then raise exception 'invitation_invalid'; end if;
  end if;
  update invitations set accepted_at = now() where id = i.id;
  return i.org_id;
end $$;

create function private.guard_last_admin(p_org uuid) returns void language plpgsql security definer set search_path = public, pg_temp as
$$ begin if not exists (select 1 from memberships where org_id = p_org and is_admin) then raise exception 'last_admin'; end if; end $$;

create function public.set_manager_access(p_membership uuid, p_is_admin boolean, p_buildings uuid[]) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare m memberships;
begin
  select * into m from memberships where id = p_membership and role = 'manager' and org_id in (select private.admin_orgs());
  if m.id is null then raise exception 'not_allowed'; end if;
  if not p_is_admin and not private.has_feature(m.org_id, 'advanced_permissions') then raise exception 'plan_feature'; end if;
  update memberships set is_admin = p_is_admin where id = m.id;
  perform private.guard_last_admin(m.org_id);
  delete from manager_buildings where membership_id = m.id;
  if not p_is_admin then
    insert into manager_buildings (org_id, membership_id, building_id) select m.org_id, m.id, id from buildings where org_id = m.org_id and id = any(p_buildings);
  end if;
  return '{}';
end $$;

create function public.remove_member(p_membership uuid) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare m memberships;
begin
  delete from memberships where id = p_membership and org_id in (select private.admin_orgs()) returning * into m;
  if m.id is null then raise exception 'not_allowed'; end if;
  perform private.guard_last_admin(m.org_id);
  if m.role = 'resident' then update residents set user_id = null where org_id = m.org_id and user_id = m.user_id; end if;
  if m.role = 'owner' then update owners set user_id = null where org_id = m.org_id and user_id = m.user_id; end if;
  return '{}';
end $$;

create function public.org_plan(p_org uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.my_orgs()) then raise exception 'not_allowed'; end if;
  return jsonb_build_object('plan', to_jsonb(private.effective_plan(p_org)), 'subscription', (select to_jsonb(s) - 'provider_customer_id' - 'provider_subscription_id' from subscriptions s where org_id = p_org),
    'buildings', (select count(*) from buildings where org_id = p_org and archived_at is null),
    'managers', (select count(*) from memberships where org_id = p_org and role = 'manager'));
end $$;

create function public.request_plan(p_org uuid, p_plan text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.admin_orgs()) then raise exception 'not_allowed'; end if;
  update subscriptions set requested_plan = (select id from plans where id = p_plan and active), requested_at = now(), updated_at = now() where org_id = p_org;
  perform private.notify(p_org, id, 'plan_request', jsonb_build_object('name', (select name from organisations where id = p_org), 'plan', p_plan), '/platform/organisations')
    from profiles where is_super_admin and status = 'active';
  return '{}';
end $$;

-- ───────────── Figures for dashboards and reports (security invoker: row-level security decides what is counted) ─────────────
create function public.dashboard(p_org uuid) returns jsonb language sql stable set search_path = public, pg_temp as $$
  with t as (select (now() at time zone timezone)::date today, date_trunc('month', now() at time zone timezone)::date m from organisations where id = p_org),
  b as (select id from buildings where org_id = p_org and archived_at is null),
  c as (select * from charge_balances where org_id = p_org)
  select jsonb_build_object('month', t.m, 'today', t.today,
    'buildings', (select count(*) from b),
    'apartments', (select count(*) from apartments where building_id in (select id from b)),
    'occupied', (select count(distinct apartment_id) from leases where status = 'active' and building_id in (select id from b)),
    'income', coalesce((select sum(amount) from transactions where org_id = p_org and kind = 'income' and occurred_on >= t.m and occurred_on < t.m + interval '1 month'), 0),
    'expenses', coalesce((select sum(amount) from transactions where org_id = p_org and kind = 'expense' and occurred_on >= t.m and occurred_on < t.m + interval '1 month'), 0),
    'outstanding', coalesce((select sum(balance) from c where due_date < t.m + interval '1 month'), 0),
    'overdue', coalesce((select sum(balance) from c where status = 'overdue'), 0),
    'overdue_count', (select count(*) from c where status = 'overdue'),
    'charged', coalesce((select sum(amount) from c where due_date >= t.m and due_date < t.m + interval '1 month'), 0),
    'collected', coalesce((select sum(paid_amount) from c where due_date >= t.m and due_date < t.m + interval '1 month'), 0),
    'open_requests', (select count(*) from maintenance_requests where org_id = p_org and status <> 'completed'),
    'urgent_requests', (select count(*) from maintenance_requests where org_id = p_org and status <> 'completed' and priority = 'urgent'))
  from t $$;

create function public.finance_totals(p_org uuid, p_from date, p_to date, p_building uuid default null) returns jsonb language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select date_trunc('month', occurred_on)::date as month, building_id, kind, category, sum(amount) as amount, count(*) as count
    from transactions where org_id = p_org and occurred_on between p_from and p_to and (p_building is null or building_id = p_building)
    group by 1, 2, 3, 4 order by 1) x $$;

create function public.collection_totals(p_org uuid, p_from date, p_to date, p_building uuid default null) returns jsonb language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select date_trunc('month', due_date)::date as month, building_id, sum(amount) as charged, sum(paid_amount) as collected, sum(balance) filter (where status = 'overdue') as overdue
    from charge_balances where org_id = p_org and due_date between p_from and p_to and (p_building is null or building_id = p_building)
    group by 1, 2 order by 1) x $$;

-- ───────────── Platform administration ─────────────
create function private.require_super() returns void language plpgsql security definer set search_path = public, pg_temp as
$$ begin if not private.is_super() then raise exception 'not_allowed'; end if; end $$;

-- Totals only: a platform administrator sees usage, never tenants' financial or personal records.
create function public.platform_overview() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_super();
  return jsonb_build_object(
    'users', (select count(*) from profiles), 'organisations', (select count(*) from organisations),
    'apartments', (select count(*) from apartments), 'buildings', (select count(*) from buildings),
    'signups', (select coalesce(jsonb_agg(x), '[]') from (select date_trunc('month', created_at)::date as month, count(*) as count from organisations where created_at > now() - interval '12 months' group by 1 order by 1) x),
    'orgs', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
      select o.id, o.name, o.country, o.status, o.is_demo, o.created_at, s.plan_id, s.status as subscription_status, s.trial_ends_at, s.current_period_end, s.requested_plan,
        (private.effective_plan(o.id)).id as effective_plan,
        (select count(*) from buildings where org_id = o.id and archived_at is null) as buildings, (select count(*) from apartments where org_id = o.id) as apartments,
        (select count(*) from memberships where org_id = o.id) as members, (select max(created_at) from audit_logs where org_id = o.id) as last_activity
      from organisations o left join subscriptions s on s.org_id = o.id) x));
end $$;

create function public.admin_set_subscription(p_org uuid, p_plan text, p_status text, p_until timestamptz) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_super();
  update subscriptions set plan_id = p_plan, status = p_status, requested_plan = null, requested_at = null, updated_at = now(),
    trial_ends_at = case when p_status = 'trialing' then p_until else trial_ends_at end,
    current_period_end = case when p_status = 'trialing' then null else p_until end where org_id = p_org;
  return '{}';
end $$;

create function public.admin_set_org_status(p_org uuid, p_status text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as
$$ begin perform private.require_super(); update organisations set status = p_status where id = p_org; return '{}'; end $$;

create function public.admin_set_user(p_user uuid, p_status text, p_super boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_super();
  if p_user = auth.uid() then raise exception 'not_yourself'; end if;
  update profiles set status = p_status, is_super_admin = p_super where id = p_user;
  return '{}';
end $$;

-- ───────────── AI assistant ─────────────
-- The assistant function calls this first: checks role and plan, and caps the number of questions per organisation and day.
create table private.ai_requests (id bigint generated always as identity primary key, org_id uuid not null references public.organisations(id) on delete cascade, user_id uuid not null, created_at timestamptz not null default now());
create index on private.ai_requests (org_id, created_at);
create function public.use_assistant(p_org uuid) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.managed_orgs()) then raise exception 'not_allowed'; end if;
  if not private.has_feature(p_org, 'ai_assistant') then raise exception 'plan_feature'; end if;
  if (select count(*) from private.ai_requests where org_id = p_org and created_at > now() - interval '1 day') >= 200 then raise exception 'ai_limit'; end if;
  insert into private.ai_requests (org_id, user_id) values (p_org, auth.uid());
  return (select jsonb_build_object('name', name, 'currency', currency, 'today', private.org_today(p_org)) from organisations where id = p_org);
end $$;

-- ───────────── Audit trail ─────────────
create function private.audit() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
  r jsonb; diff jsonb; org uuid;
begin
  r := case when tg_op = 'DELETE' then o else n end;
  if tg_table_name = 'transactions' and r->>'source' <> 'manual' then return null; end if;  -- the payment or expense is already logged
  select coalesce(jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', n->k)), '{}') into diff
    from jsonb_object_keys(o || n) k where o->k is distinct from n->k and k not in ('token','updated_at','created_at','id','org_id')
     and not (coalesce(o->k, 'null') = 'null' and coalesce(n->k, 'null') = 'null');
  if tg_op = 'UPDATE' and diff = '{}' then return null; end if;
  org := case when tg_table_name = 'organisations' then (r->>'id')::uuid else (r->>'org_id')::uuid end;
  if org is not null and not exists (select 1 from organisations where id = org) then return null; end if;
  insert into audit_logs (org_id, actor_id, actor_email, action, entity, entity_id, changes)
  values (org, auth.uid(), (select email from profiles where id = auth.uid()), lower(tg_op), tg_table_name, coalesce(r->>'id', r->>'org_id'), diff);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['organisations','subscriptions','plans','platform_settings','memberships','invitations','buildings','apartments','owners','residents','leases',
    'charges','payments','expenses','transactions','staff','announcements','automation_rules'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
create trigger audit after update of status, is_super_admin on public.profiles for each row execute function private.audit();

-- ───────────── Who may call what ─────────────
revoke execute on all functions in schema public from public, anon;
grant execute on function public.mark_conversation_read(uuid), public.run_automations(uuid), public.generate_charges(uuid, date), public.send_reminders(uuid[]),
  public.create_organisation(text, text, text, text), public.create_invitation(uuid, text, text, boolean, uuid[], uuid, uuid), public.accept_invitation(text),
  public.set_manager_access(uuid, boolean, uuid[]), public.remove_member(uuid), public.org_plan(uuid), public.request_plan(uuid, text), public.use_assistant(uuid),
  public.dashboard(uuid), public.finance_totals(uuid, date, date, uuid), public.collection_totals(uuid, date, date, uuid),
  public.platform_overview(), public.admin_set_subscription(uuid, text, text, timestamptz), public.admin_set_org_status(uuid, text), public.admin_set_user(uuid, text, boolean)
  to authenticated;
-- Private helpers written after the first migration's grant: internal only.
revoke execute on all functions in schema private from public;
