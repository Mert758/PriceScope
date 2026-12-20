-- Stripe webhook signing secret, kept in the private schema (written by the stripe-setup function).
create table if not exists private.stripe (id int primary key default 1 check (id = 1), webhook_secret text not null);
create or replace function public.stripe_secret_set(s text) returns void
language sql security definer set search_path = public, private as $$
  insert into private.stripe (id, webhook_secret) values (1, s) on conflict (id) do update set webhook_secret = excluded.webhook_secret;
$$;
create or replace function public.stripe_secret_get() returns text
language sql stable security definer set search_path = public, private as $$
  select webhook_secret from private.stripe where id = 1;
$$;
revoke all on function public.stripe_secret_set(text) from public, anon, authenticated;
revoke all on function public.stripe_secret_get() from public, anon, authenticated;
grant execute on function public.stripe_secret_set(text) to service_role;
grant execute on function public.stripe_secret_get() to service_role;
