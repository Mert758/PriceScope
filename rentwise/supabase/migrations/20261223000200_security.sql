-- Row-level security. The helpers below return the ids the signed-in user may reach; every policy is built on them.
-- They are SECURITY DEFINER (so they can read memberships without recursion) and live outside the exposed API schema.

create function private.me() returns uuid language sql stable security definer set search_path = public, pg_temp as
$$ select id from profiles where id = auth.uid() and status = 'active' $$;

create function private.is_super() returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from profiles where id = auth.uid() and status = 'active' and is_super_admin) $$;

create function private.my_orgs() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select org_id from memberships where user_id = private.me() $$;

create function private.managed_orgs() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select m.org_id from memberships m join organisations o on o.id = m.org_id
   where m.user_id = private.me() and m.role = 'manager' and o.status = 'active' $$;

create function private.admin_orgs() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select m.org_id from memberships m join organisations o on o.id = m.org_id
   where m.user_id = private.me() and m.role = 'manager' and m.is_admin and o.status = 'active' $$;

create function private.managed_buildings() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select b.id from buildings b where b.org_id in (select private.admin_orgs())
   union
   select mb.building_id from manager_buildings mb join memberships m on m.id = mb.membership_id
     join organisations o on o.id = m.org_id
   where m.user_id = private.me() and m.role = 'manager' and o.status = 'active' $$;

create function private.my_residents() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select r.id from residents r join organisations o on o.id = r.org_id where r.user_id = private.me() and o.status = 'active' $$;

create function private.my_owners() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select w.id from owners w join organisations o on o.id = w.org_id where w.user_id = private.me() and o.status = 'active' $$;

create function private.owned_apartments() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select id from apartments where owner_id in (select private.my_owners()) $$;

create function private.rented_apartments() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select apartment_id from leases where status = 'active' and resident_id in (select private.my_residents()) $$;

create function private.home_buildings() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select building_id from apartments where id in (select private.owned_apartments() union select private.rented_apartments()) $$;

create function private.managed_residents() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select resident_id from leases where building_id in (select private.managed_buildings()) $$;

create function private.managed_owners() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select owner_id from apartments where owner_id is not null and building_id in (select private.managed_buildings()) $$;

-- Announcements addressed to the signed-in resident or owner.
create function private.my_announcements() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select a.id from announcements a join residents r on r.org_id = a.org_id and r.id in (select private.my_residents())
   where a.audience = 'all'
      or (a.audience = 'residents' and r.id = any(a.target_ids))
      or exists (select 1 from leases l where l.resident_id = r.id and l.status = 'active' and l.building_id = a.building_id
                 and (a.audience = 'building' or (a.audience = 'apartments' and l.apartment_id = any(a.target_ids))))
   union
   select a.id from announcements a join owners w on w.org_id = a.org_id and w.id in (select private.my_owners())
   where a.include_owners and (a.audience = 'all'
      or exists (select 1 from apartments x where x.owner_id = w.id and x.building_id = a.building_id
                 and (a.audience = 'building' or (a.audience = 'apartments' and x.id = any(a.target_ids))))) $$;

-- ───────────── Grants: start from nothing, then allow only what the app needs ─────────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on schema private from public;
grant usage on schema private to authenticated;
grant usage on schema public to authenticated, anon;
revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.plans, public.buildings, public.apartments, public.owners, public.residents, public.leases,
  public.charges, public.payments, public.expenses, public.transactions, public.staff to authenticated;
grant update on public.platform_settings, public.automation_rules, public.maintenance_requests to authenticated;
grant insert, delete on public.maintenance_requests, public.announcements to authenticated;
grant insert on public.maintenance_events, public.maintenance_images, public.conversations, public.messages to authenticated;
grant delete on public.invitations, public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (full_name, phone, language) on public.profiles to authenticated;
grant update (name, country, currency, timezone, date_format, contact_email, contact_phone, contact_address) on public.organisations to authenticated;
-- Account links are made only by accept_invitation, and rows never move between organisations.
revoke insert, update on public.owners, public.residents from authenticated;
grant insert (id, org_id, full_name, email, phone, address, notes), update (full_name, email, phone, address, notes) on public.owners to authenticated;
grant insert (id, org_id, full_name, email, phone, emergency_contact), update (full_name, email, phone, emergency_contact) on public.residents to authenticated;
revoke insert on public.payments, public.maintenance_events, public.maintenance_requests, public.announcements, public.messages, public.conversations from authenticated;
grant insert (id, org_id, building_id, apartment_id, charge_id, amount, paid_on, method, reference) on public.payments to authenticated;
grant insert (id, org_id, request_id, kind, body) on public.maintenance_events to authenticated;
grant insert (id, org_id, building_id, apartment_id, resident_id, title, description, category, priority, status, assigned_staff_id) on public.maintenance_requests to authenticated;
grant insert (id, org_id, kind, title, body, audience, building_id, target_ids, include_owners, meeting_at) on public.announcements to authenticated;
grant insert (id, org_id, conversation_id, body) on public.messages to authenticated;
grant insert (id, org_id, resident_id, owner_id) on public.conversations to authenticated;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ───────────── Policies ─────────────
create policy read on public.plans for select to authenticated using (true);
create policy super_write on public.plans for all to authenticated using ((select private.is_super())) with check ((select private.is_super()));
create policy read on public.platform_settings for select to authenticated using (true);
create policy super_write on public.platform_settings for update to authenticated using ((select private.is_super())) with check ((select private.is_super()));

create policy read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or (select private.is_super())
  or id in (select user_id from public.memberships where org_id in (select private.admin_orgs())));
create policy self_update on public.profiles for update to authenticated using (id = (select private.me())) with check (id = (select private.me()));

create policy read on public.organisations for select to authenticated using (id in (select private.my_orgs()) or (select private.is_super()));
create policy admin_update on public.organisations for update to authenticated using (id in (select private.admin_orgs())) with check (id in (select private.admin_orgs()));

create policy read on public.subscriptions for select to authenticated using (org_id in (select private.managed_orgs()) or (select private.is_super()));
create policy read on public.memberships for select to authenticated using (
  user_id = (select auth.uid()) or org_id in (select private.admin_orgs()) or (select private.is_super()));
create policy read on public.manager_buildings for select to authenticated using (
  org_id in (select private.admin_orgs()) or building_id in (select private.managed_buildings()));

create policy read on public.buildings for select to authenticated using (
  org_id in (select private.admin_orgs()) or id in (select private.managed_buildings()) or id in (select private.home_buildings()));
create policy ins on public.buildings for insert to authenticated with check (org_id in (select private.admin_orgs()));
create policy upd on public.buildings for update to authenticated using (id in (select private.managed_buildings())) with check (id in (select private.managed_buildings()));
create policy del on public.buildings for delete to authenticated using (org_id in (select private.admin_orgs()));

create policy manage on public.apartments for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.apartments for select to authenticated using (id in (select private.owned_apartments()) or id in (select private.rented_apartments()));

create policy manage on public.owners for all to authenticated
  using (org_id in (select private.admin_orgs()) or id in (select private.managed_owners())
         or (created_by = (select auth.uid()) and org_id in (select private.managed_orgs())))
  with check (org_id in (select private.managed_orgs()));
create policy read_self on public.owners for select to authenticated using (user_id = (select private.me()));

create policy manage on public.residents for all to authenticated
  using (org_id in (select private.admin_orgs()) or id in (select private.managed_residents())
         or (created_by = (select auth.uid()) and org_id in (select private.managed_orgs())))
  with check (org_id in (select private.managed_orgs()));
create policy read_self on public.residents for select to authenticated using (user_id = (select private.me()));

-- Building-scoped records: managers of the building write, the owner of the apartment and the resident concerned read.
create policy manage on public.leases for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.leases for select to authenticated using (resident_id in (select private.my_residents()) or apartment_id in (select private.owned_apartments()));

create policy manage on public.charges for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.charges for select to authenticated using (resident_id in (select private.my_residents()) or apartment_id in (select private.owned_apartments()));

create policy manage on public.payments for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.payments for select to authenticated using (
  charge_id in (select id from public.charges where resident_id in (select private.my_residents())) or apartment_id in (select private.owned_apartments()));

create policy manage on public.expenses for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.expenses for select to authenticated using (
  apartment_id in (select private.owned_apartments())
  or (apartment_id is null and shared_with_owners and building_id in (select building_id from public.apartments where id in (select private.owned_apartments()))));

create policy read on public.transactions for select to authenticated using (
  building_id in (select private.managed_buildings()) or apartment_id in (select private.owned_apartments()));
create policy manual_ins on public.transactions for insert to authenticated with check (source = 'manual' and kind = 'income' and building_id in (select private.managed_buildings()));
create policy manual_upd on public.transactions for update to authenticated
  using (source = 'manual' and building_id in (select private.managed_buildings())) with check (source = 'manual' and kind = 'income' and building_id in (select private.managed_buildings()));
create policy manual_del on public.transactions for delete to authenticated using (source = 'manual' and building_id in (select private.managed_buildings()));

create policy manage on public.staff for all to authenticated using (org_id in (select private.managed_orgs())) with check (org_id in (select private.managed_orgs()));

create policy manage on public.maintenance_requests for all to authenticated
  using (building_id in (select private.managed_buildings())) with check (building_id in (select private.managed_buildings()));
create policy read on public.maintenance_requests for select to authenticated using (
  created_by = (select private.me()) or resident_id in (select private.my_residents()) or apartment_id in (select private.owned_apartments()));
create policy resident_ins on public.maintenance_requests for insert to authenticated with check (
  status = 'submitted' and assigned_staff_id is null and resident_id in (select private.my_residents())
  and (apartment_id in (select private.rented_apartments())
       or (apartment_id is null and building_id in (select private.home_buildings()))));

-- These follow the request: the sub-select is itself filtered by the request's policies.
create policy read on public.maintenance_events for select to authenticated using (request_id in (select id from public.maintenance_requests));
create policy comment on public.maintenance_events for insert to authenticated with check (kind = 'comment' and body is not null and request_id in (select id from public.maintenance_requests));
create policy read on public.maintenance_images for select to authenticated using (request_id in (select id from public.maintenance_requests));
create policy ins on public.maintenance_images for insert to authenticated with check (
  request_id in (select id from public.maintenance_requests) and path like org_id || '/maintenance/' || request_id || '/%');

create policy read on public.announcements for select to authenticated using (
  org_id in (select private.admin_orgs()) or building_id in (select private.managed_buildings()) or created_by = (select private.me())
  or (audience = 'all' and org_id in (select private.managed_orgs())) or id in (select private.my_announcements()));
create policy ins on public.announcements for insert to authenticated with check (
  org_id in (select private.admin_orgs()) or (audience in ('building','apartments') and building_id in (select private.managed_buildings()))
  or (audience = 'residents' and org_id in (select private.managed_orgs())
      and target_ids <@ array(select id from public.residents)));
create policy del on public.announcements for delete to authenticated using (
  org_id in (select private.admin_orgs()) or (created_by = (select private.me()) and org_id in (select private.managed_orgs())));

create policy participant on public.conversations for select to authenticated using (
  resident_id in (select id from public.residents) or owner_id in (select id from public.owners));
create policy ins on public.conversations for insert to authenticated with check (
  resident_id in (select id from public.residents) or owner_id in (select id from public.owners));
create policy read on public.messages for select to authenticated using (conversation_id in (select id from public.conversations));
create policy ins on public.messages for insert to authenticated with check (conversation_id in (select id from public.conversations));

create policy own on public.notifications for select to authenticated using (user_id = (select private.me()));
create policy own_upd on public.notifications for update to authenticated using (user_id = (select private.me())) with check (user_id = (select private.me()));
create policy own_del on public.notifications for delete to authenticated using (user_id = (select private.me()));

create policy read on public.automation_rules for select to authenticated using (org_id in (select private.managed_orgs()));
create policy upd on public.automation_rules for update to authenticated using (org_id in (select private.admin_orgs())) with check (org_id in (select private.admin_orgs()));
create policy read on public.automation_runs for select to authenticated using (org_id in (select private.admin_orgs()));
create policy read on public.monthly_summaries for select to authenticated using (org_id in (select private.admin_orgs()));
create policy read on public.invitations for select to authenticated using (org_id in (select private.admin_orgs()) or (created_by = (select private.me()) and org_id in (select private.managed_orgs())));
create policy del on public.invitations for delete to authenticated using (org_id in (select private.admin_orgs()) or (created_by = (select private.me()) and org_id in (select private.managed_orgs())));
create policy read on public.audit_logs for select to authenticated using (org_id in (select private.admin_orgs()) or ((select private.is_super()) and entity in ('organisations','subscriptions','plans','platform_settings','profiles')));
