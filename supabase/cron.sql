-- PriceScope: automatic price checks every 15 minutes.
-- Run this ONCE in the Supabase SQL editor AFTER deploying the Edge Functions.
-- Replace the two values below first:
--   YOUR-PROJECT-REF : the id in your project URL (https://YOUR-PROJECT-REF.supabase.co)
--   YOUR-CRON-SECRET : the same random text you set with  supabase secrets set CRON_SECRET=...

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'pricescope_project_url');
select vault.create_secret('YOUR-CRON-SECRET', 'pricescope_cron_secret');

select cron.schedule(
  'pricescope-check-prices',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pricescope_project_url') || '/functions/v1/check-prices',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pricescope_cron_secret')
    ),
    body := '{"mode":"scheduled"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- To stop:  select cron.unschedule('pricescope-check-prices');
