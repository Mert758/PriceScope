-- Launch offer: 10% (was 15%) for the first 100 customers, only on the Growth and Pro monthly plans.
-- Customers who already have the offer keep what they were given (accounts.launch).
update public.settings
   set value = value || jsonb_build_object('rev', 5, 'launch', coalesce(value->'launch', '{"enabled":true,"months":3}'::jsonb) || '{"pct":10,"limit":100,"plans":["growth","pro"]}'::jsonb), updated_at = now()
 where key = 'pricing' and coalesce((value->>'rev')::int, 0) < 5;
