-- PriceScope v4: admin monitoring, payout account, customer requests, customer limit.
-- Safe to run more than once.

-- ---------------------------------------------------------------
-- Admin-only settings: payout (where the money is paid to), limits, stats.
-- Unlike public.settings these are never readable by customers or visitors.
-- ---------------------------------------------------------------
create table if not exists public.admin_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security;
drop policy if exists admin_settings_all on public.admin_settings;
create policy admin_settings_all on public.admin_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.admin_settings from anon, authenticated;
grant select, insert, update, delete on public.admin_settings to authenticated;

insert into public.admin_settings (key, value) values
  ('limits', '{"maxCustomers": 0}'),
  ('stats',  '{"peak": 0, "peakAt": null}'),
  ('payout', '{}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------
-- Peak number of paying / trial customers, kept up to date automatically
-- ---------------------------------------------------------------
create or replace function public.track_peak_customers() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  select count(*) into n from public.accounts where status in ('trial', 'active');
  update public.admin_settings
     set value = jsonb_build_object('peak', n, 'peakAt', now()), updated_at = now()
   where key = 'stats' and coalesce((value->>'peak')::int, 0) < n;
  return null;
end $$;
drop trigger if exists accounts_peak on public.accounts;
create trigger accounts_peak after insert or update of status on public.accounts
  for each statement execute function public.track_peak_customers();

-- Company name is optional at signup: fall back to the person's name
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.accounts (id, email, company, name, sector, plan, cycle)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    left(coalesce(nullif(trim(m->>'company'), ''), m->>'name', ''), 120),
    left(coalesce(m->>'name', ''), 120),
    left(coalesce(m->>'sector', ''), 20),
    coalesce(nullif(m->>'plan', ''), 'growth'),
    case when m->>'cycle' = 'yearly' then 'yearly' else 'monthly' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------
-- Customer requests (contact form on the website and in the program)
-- ---------------------------------------------------------------
create table if not exists public.support_requests (
  id         bigint generated always as identity primary key,
  account_id uuid references public.accounts(id) on delete set null,
  name       text not null check (char_length(name) between 1 and 120),
  email      text not null check (char_length(email) between 3 and 200 and email like '%@%'),
  subject    text not null default '' check (char_length(subject) <= 200),
  message    text not null check (char_length(message) between 1 and 4000),
  status     text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now()
);
create index if not exists support_requests_status on public.support_requests (status, created_at desc);
alter table public.support_requests enable row level security;

drop policy if exists sr_insert on public.support_requests;
create policy sr_insert on public.support_requests for insert to anon, authenticated
  with check (status = 'open' and (account_id is null or account_id = auth.uid()));
drop policy if exists sr_admin_read on public.support_requests;
create policy sr_admin_read on public.support_requests for select to authenticated using (public.is_admin());
drop policy if exists sr_admin_update on public.support_requests;
create policy sr_admin_update on public.support_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists sr_admin_delete on public.support_requests;
create policy sr_admin_delete on public.support_requests for delete to authenticated using (public.is_admin());

revoke all on public.support_requests from anon, authenticated;
grant insert (account_id, name, email, subject, message) on public.support_requests to anon, authenticated;
grant select, delete on public.support_requests to authenticated;
grant update (status) on public.support_requests to authenticated;

-- Simple flood protection: at most 5 requests per email per hour
create or replace function public.support_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.support_requests
       where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too_many_requests';
  end if;
  return new;
end $$;
drop trigger if exists support_rate on public.support_requests;
create trigger support_rate before insert on public.support_requests
  for each row execute function public.support_rate_limit();
