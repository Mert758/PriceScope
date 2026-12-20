-- Sign-up without a confirmation e-mail (signup Edge Function): a small log for the per-address limit,
-- and a helper that tells the function whether an address is already taken.
create table if not exists public.signup_log (id bigint generated always as identity primary key, ip text not null, ts timestamptz not null default now());
create index if not exists signup_log_ip_ts on public.signup_log (ip, ts desc);
alter table public.signup_log enable row level security;   -- no policies: only the server uses it
revoke all on public.signup_log from anon, authenticated;

create or replace function public.auth_user_state(e text) returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select jsonb_build_object('id', u.id, 'confirmed', u.email_confirmed_at is not null, 'status', a.status)
  from auth.users u left join public.accounts a on a.id = u.id where lower(u.email) = lower(e) limit 1;
$$;
revoke all on function public.auth_user_state(text) from public, anon, authenticated;
grant execute on function public.auth_user_state(text) to service_role;
