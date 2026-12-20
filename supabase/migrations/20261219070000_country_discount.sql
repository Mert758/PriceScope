-- Country discount (Türkiye 2% by default): the billing country chosen at checkout.
-- Only the billing function (service role) writes it; customers can't change it directly.
alter table public.accounts add column if not exists country text not null default '';
update public.settings set value = jsonb_set(value, '{country}', '{"enabled": true, "code": "TR", "pct": 2}'::jsonb)
 where key = 'pricing' and not (value ? 'country');
