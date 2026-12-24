-- Access rules. Helpers are SECURITY DEFINER so that policies can read memberships without recursion.
-- They live in "private", which the API does not expose.

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.users where id = (select auth.uid()) and platform_role = 'admin') $$;

create function private.my_businesses() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select business_id from public.memberships where user_id = (select auth.uid()) $$;

create function private.my_role(b uuid) returns text
language sql stable security definer set search_path = '' as
$$ select role from public.memberships where business_id = b and user_id = (select auth.uid()) $$;

/* The subscription that counts for a business: its own or its Enterprise parent's. */
create function private.subscription(b uuid) returns public.subscriptions
language sql stable security definer set search_path = '' as
$$ select p.* from public.subscriptions s join public.subscriptions p on p.business_id = coalesce(s.parent_business_id, s.business_id) where s.business_id = b $$;

/* Paid, in a running trial, or within 7 days of a failed renewal. */
create function private.has_access(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case s.status
      when 'active' then true
      when 'trialing' then s.trial_ends_at > now()
      when 'past_due' then coalesce(s.current_period_end, now()) > now() - interval '7 days'
      else false end
    from private.subscription(b) s), false)
$$;

create function private.feature(b uuid, name text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.has_access(b) then (select p.features -> name from public.plans p where p.id = (private.subscription(b)).plan_id) end
$$;

/* Businesses this person may change: right role and a subscription in good standing. */
create function private.editable() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select business_id from public.memberships
  where user_id = (select auth.uid()) and role in ('owner', 'admin', 'editor') and private.has_access(business_id)
$$;

create function private.managed() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select business_id from public.memberships where user_id = (select auth.uid()) and role in ('owner', 'admin') $$;

/* Raises when `k` was used more than `max` times in the current window. */
create function private.rate_limit(k text, max int, seconds int) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into private.rate_limits as r (key, window_start, hits) values (k, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => seconds) then now() else r.window_start end
  returning hits into n;
  if n > max then raise exception 'rate_limited' using errcode = 'P0001'; end if;
end $$;

revoke all on all functions in schema private from public, anon;
grant execute on function private.is_admin(), private.my_businesses(), private.my_role(uuid), private.has_access(uuid), private.feature(uuid, text), private.editable(), private.managed() to authenticated;

-- Row level security: on for every table, no policy means no access ------------------------------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;

-- Records: members read, editors write.
do $$ declare t text; begin
  foreach t in array array['suppliers', 'products', 'customers', 'sales', 'sale_items', 'expenses', 'invoices', 'cash_transactions', 'tasks'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy read on public.%I for select to authenticated using (business_id in (select private.my_businesses()))', t);
    execute format('create policy add on public.%I for insert to authenticated with check (business_id in (select private.editable()))', t);
    execute format('create policy edit on public.%I for update to authenticated using (business_id in (select private.editable())) with check (business_id in (select private.editable()))', t);
    execute format('create policy remove on public.%I for delete to authenticated using (business_id in (select private.editable()))', t);
  end loop;
end $$;

grant select, insert, delete on public.import_batches to authenticated;
create policy read on public.import_batches for select to authenticated using (business_id in (select private.my_businesses()));
create policy add on public.import_batches for insert to authenticated with check (
  business_id in (select private.editable()) and created_by = (select auth.uid())
  and (source <> 'pdf' or private.feature(business_id, 'pdf') = 'true'));
create policy remove on public.import_batches for delete to authenticated using (business_id in (select private.editable()));

-- People can change their own name and language, never their e-mail or platform role here.
grant select on public.users to authenticated;
grant update (full_name, locale) on public.users to authenticated;
create policy read on public.users for select to authenticated using (id = (select auth.uid()) or (select private.is_admin()));
create policy edit on public.users for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.businesses to authenticated;
grant update (name, industry, currency, opening_balance, opening_date) on public.businesses to authenticated;
create policy read on public.businesses for select to authenticated using (id in (select private.my_businesses()));
create policy edit on public.businesses for update to authenticated using (id in (select private.managed())) with check (id in (select private.managed()));

grant select, delete on public.memberships to authenticated;
grant update (role) on public.memberships to authenticated;
create policy read on public.memberships for select to authenticated using (business_id in (select private.my_businesses()));
-- The owner's row cannot be changed or removed; nobody can be made a second owner.
create policy edit on public.memberships for update to authenticated
  using (role <> 'owner' and private.my_role(business_id) = 'owner') with check (role <> 'owner' and private.my_role(business_id) = 'owner');
create policy remove on public.memberships for delete to authenticated
  using (role <> 'owner' and (user_id = (select auth.uid()) or private.my_role(business_id) = 'owner'));

grant select, delete on public.invitations to authenticated;
create policy read on public.invitations for select to authenticated using (business_id in (select private.managed()));
create policy remove on public.invitations for delete to authenticated using (business_id in (select private.managed()));

grant select on public.plans to anon, authenticated;
create policy visitors on public.plans for select to anon using (active);
create policy read on public.plans for select to authenticated using (active or (select private.is_admin()));

grant select (business_id, plan_id, status, source, trial_ends_at, current_period_end, cancel_at_period_end, parent_business_id) on public.subscriptions to authenticated;
create policy read on public.subscriptions for select to authenticated using (business_id in (select private.my_businesses()));

-- Conversations belong to one person. The browser may only store built-in answers; model answers come from the server function.
grant select, insert, delete on public.ai_conversations to authenticated;
grant update (title, updated_at) on public.ai_conversations to authenticated;
create policy own on public.ai_conversations for all to authenticated
  using (user_id = (select auth.uid()) and business_id in (select private.my_businesses()))
  with check (user_id = (select auth.uid()) and business_id in (select private.my_businesses()));
grant select, insert on public.ai_messages to authenticated;
create policy read on public.ai_messages for select to authenticated using (conversation_id in (select id from public.ai_conversations));
create policy add on public.ai_messages for insert to authenticated with check (engine = 'builtin' and conversation_id in (select id from public.ai_conversations));

grant select, insert, update, delete on public.recommendations to authenticated;
create policy read on public.recommendations for select to authenticated using (business_id in (select private.my_businesses()));
create policy add on public.recommendations for insert to authenticated with check (business_id in (select private.editable()));
create policy edit on public.recommendations for update to authenticated using (business_id in (select private.editable())) with check (business_id in (select private.editable()));
create policy remove on public.recommendations for delete to authenticated using (business_id in (select private.editable()));

grant select on public.announcements to authenticated;
create policy read on public.announcements for select to authenticated using (active or (select private.is_admin()));

-- Receipts: private bucket, first folder = business id -------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] in (select x::text from private.my_businesses() x));
create policy receipts_add on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] in (select x::text from private.editable() x));
-- Managers may also clear files after a subscription ended, so that data can always be deleted.
create policy receipts_remove on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] in (select x::text from private.editable() x union select y::text from private.managed() y));
