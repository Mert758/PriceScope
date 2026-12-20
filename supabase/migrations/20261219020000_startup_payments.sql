-- PriceScope v5: startup discount, bank transfer payments, the admin's own free account, new yearly prices.
-- Safe to run more than once.

-- ---------------------------------------------------------------
-- New account columns
-- ---------------------------------------------------------------
alter table public.accounts add column if not exists startup    jsonb;                       -- {founded, regNo, proofUrl, status: pending|approved|rejected, applied}
alter table public.accounts add column if not exists comp       boolean not null default false; -- free account (the admin's own)
alter table public.accounts add column if not exists pay_method text not null default 'card';
do $$ begin
  alter table public.accounts add constraint accounts_pay_method check (pay_method in ('card', 'transfer'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------
-- Prices: yearly Basic 99.99, yearly Pro 299.99 (only if still at the old defaults), startup discount settings
-- ---------------------------------------------------------------
update public.settings s set value = jsonb_set(
    jsonb_set(s.value, '{plans}', (
      select jsonb_agg(case
        when p->>'id' = 'basic' and (p->>'yearly')::numeric = 100 then jsonb_set(p, '{yearly}', '99.99')
        when p->>'id' = 'pro'   and (p->>'yearly')::numeric = 300 then jsonb_set(p, '{yearly}', '299.99')
        else p end order by ord)
      from jsonb_array_elements(s.value->'plans') with ordinality as x(p, ord))),
    '{rev}', '3')
  || case when s.value ? 'startup' then '{}'::jsonb
          else '{"startup":{"enabled":true,"plan":"pro","monthly":22.99,"maxMonths":24}}'::jsonb end,
  updated_at = now()
where s.key = 'pricing' and coalesce((s.value->>'rev')::int, 0) < 3;
-- the startup discount settings, also on a database that already had the new prices
update public.settings set value = value || '{"startup":{"enabled":true,"plan":"pro","monthly":22.99,"maxMonths":24}}'::jsonb, updated_at = now()
where key = 'pricing' and not (value ? 'startup');

-- what customers see on the payment page (who they pay, card and/or bank transfer). Public, admin-editable.
insert into public.settings (key, value) values
('payment', '{"payee":"","card":true,"transfer":false,"holder":"","iban":"","bank":"","note":""}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------
-- Signup: store a startup-discount application (checked against the founding-date limit)
-- ---------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  st jsonb := m->'startup';
  lim int;
  founded date;
  app jsonb := null;
begin
  if jsonb_typeof(st) = 'object' then
    select coalesce((value->'startup'->>'maxMonths')::int, 24) into lim from public.settings where key = 'pricing';
    begin founded := (st->>'founded')::date; exception when others then founded := null; end;
    if founded is not null and founded <= current_date and founded >= (current_date - make_interval(months => coalesce(lim, 24)))
       and length(trim(coalesce(st->>'regNo', ''))) between 3 and 40 then
      app := jsonb_build_object('founded', founded, 'regNo', left(trim(st->>'regNo'), 40),
        'proofUrl', case when coalesce(st->>'proofUrl', '') ~ '^https://' then left(st->>'proofUrl', 300) else '' end,
        'status', 'pending', 'applied', now());
    end if;
  end if;
  insert into public.accounts (id, email, company, name, sector, plan, cycle, startup)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    left(coalesce(nullif(trim(m->>'company'), ''), m->>'name', ''), 120),
    left(coalesce(m->>'name', ''), 120),
    left(coalesce(m->>'sector', ''), 20),
    case when app is not null then 'pro' else coalesce(nullif(m->>'plan', ''), 'growth') end,
    case when app is not null then 'monthly' when m->>'cycle' = 'yearly' then 'yearly' else 'monthly' end,
    app
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------
-- Admin: decide startup applications (also through admin_update_account's patch.startup_status)
-- ---------------------------------------------------------------
create or replace function public.admin_update_account(target uuid, patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare old public.accounts;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  select * into old from public.accounts where id = target;
  if patch ? 'startup_status' and patch->>'startup_status' not in ('pending', 'approved', 'rejected') then
    raise exception 'bad_startup_status';
  end if;
  update public.accounts set
    plan     = coalesce(patch->>'plan', plan),
    cycle    = coalesce(patch->>'cycle', cycle),
    status   = coalesce(patch->>'status', status),
    amount   = coalesce((patch->>'amount')::numeric, amount),
    currency = coalesce(patch->>'currency', currency),
    company  = coalesce(patch->>'company', company),
    name     = coalesce(patch->>'name', name),
    startup  = case when patch ? 'startup_status' and startup is not null
                    then jsonb_set(startup, '{status}', to_jsonb(patch->>'startup_status')) || jsonb_build_object('decided', now())
                    else startup end
  where id = target;
  -- a bank transfer the admin marked as received counts as a payment
  if old.id is not null and old.pay_method = 'transfer' and old.status in ('pending', 'trial') and patch->>'status' = 'active' then
    update public.accounts set renews = now() + case when old.cycle = 'yearly' then interval '365 days' else interval '30 days' end where id = target;
    insert into public.payments (account_id, company, plan, cycle, amount, currency, kind, ref)
    values (old.id, old.company, old.plan, old.cycle,
            -- launch offer: discounted while it lasts (monthly plans)
            case when to_jsonb(old)->'launch' is not null and old.cycle = 'monthly'
                      and (to_jsonb(old)->'launch'->>'until')::timestamptz > now()
                 then round(old.amount * (100 - (to_jsonb(old)->'launch'->>'pct')::numeric) / 100, 2)
                 else old.amount end,
            old.currency, 'transfer',
            'transfer-' || old.id || '-' || extract(epoch from now())::bigint);
  end if;
end $$;

-- the single admin may use the program for free (Pro, never expires)
create or replace function public.admin_self_comp() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.is_admin() then raise exception 'not_admin'; end if;
  insert into public.accounts (id, email, company, name)
    select u.id, lower(coalesce(u.email, '')), 'PriceScope', 'Admin' from auth.users u where u.id = me
  on conflict (id) do nothing;
  update public.accounts set plan = 'pro', cycle = 'monthly', status = 'active', comp = true, amount = 0,
         trial_ends = null, renews = null
   where id = me;
end $$;
revoke all on function public.admin_self_comp() from public, anon;
grant execute on function public.admin_self_comp() to authenticated;

-- free accounts don't count as customers
create or replace function public.track_peak_customers() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from public.accounts where status in ('trial', 'active') and not comp;
  update public.admin_settings
     set value = jsonb_build_object('peak', n, 'peakAt', now()), updated_at = now()
   where key = 'stats' and coalesce((value->>'peak')::int, 0) < n;
  return null;
end $$;
