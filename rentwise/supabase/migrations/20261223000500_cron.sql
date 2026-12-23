-- Runs the enabled automations every day at 05:10 UTC.
create extension if not exists pg_cron;
select cron.schedule('rentwise-automations', '10 5 * * *', 'select private.run_all_automations()');
