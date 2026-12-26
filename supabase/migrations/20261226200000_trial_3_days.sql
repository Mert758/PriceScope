-- The free trial is 3 days (was 7). Running trials keep the end date they were given.
-- If the admin has set another length, it stays.
update public.settings set value = value || '{"trialDays": 3, "rev": 4}'::jsonb, updated_at = now()
 where key = 'pricing' and (value->>'trialDays')::numeric = 7 and coalesce((value->>'rev')::int, 0) < 4;
