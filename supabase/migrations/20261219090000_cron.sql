-- Automatic price checks every 15 minutes (each account by its plan: daily / hourly / 15 min).
-- The secret the scheduler sends is random, kept in a private schema the API can't reach.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.cron (id int primary key default 1 check (id = 1), secret text not null, url text not null);

create or replace function public.cron_secret_ok(s text) returns boolean
language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from private.cron where secret = s);
$$;
revoke all on function public.cron_secret_ok(text) from public, anon, authenticated;
grant execute on function public.cron_secret_ok(text) to service_role;

-- Then, once per project (fills in the project's own address and a random secret, and starts the schedule):
--   insert into private.cron (id, secret, url) values (1, encode(gen_random_bytes(32), 'hex'),
--     'https://YOUR-PROJECT-REF.supabase.co/functions/v1/check-prices') on conflict (id) do nothing;
--   select cron.schedule('pricescope-check-prices', '*/15 * * * *', $job$
--     select net.http_post(url := (select url from private.cron where id = 1),
--       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select secret from private.cron where id = 1)),
--       body := '{"mode":"scheduled"}'::jsonb, timeout_milliseconds := 120000); $job$);
