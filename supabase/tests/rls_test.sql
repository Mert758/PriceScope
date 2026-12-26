-- Security rules of the database: run with supabase/tests/run_db_tests.sh. Any failed check stops with an error.
\set ON_ERROR_STOP 1
\set QUIET 1
create function public.t_act(u text) returns void language sql security definer as $$ select set_config('request.uid', coalesce((select id::text from auth.users where email = u), ''), false) $$;
create function public.t_ok(cond boolean, what text) returns void language plpgsql as $$ begin
  if cond is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok  %', what; end $$;
-- runs a statement as the given role; returns the error text, or the number of rows it touched
create function public.t_try(q text) returns text language plpgsql as $$ declare n int; begin
  execute q; get diagnostics n = row_count; return n::text; exception when others then return sqlerrm; end $$;
grant execute on function public.t_ok(boolean, text), public.t_try(text) to anon, authenticated;
create schema if not exists t; grant usage on schema t to authenticated;

insert into auth.users (email, raw_user_meta_data) values
  ('owner@a.test', '{"name":"Owner","company":"A Ltd","plan":"growth"}'), ('ana@a.test', '{"name":"Ana","company":"x"}'),
  ('vi@a.test', '{"name":"Vi","company":"x"}'), ('third@a.test', '{"name":"T","company":"x"}'), ('owner@b.test', '{"name":"B","company":"B Ltd","plan":"basic"}'), ('boss@p.test', '{"name":"P"}');
update public.accounts set status = 'active', stripe_customer = 'cus_secret' where email in ('owner@a.test', 'owner@b.test');
insert into public.admins select id from auth.users where email = 'boss@p.test';
create table t.ids as select email, id from auth.users; grant select on t.ids to authenticated;
create table t.tok (k text, v text); grant select, insert on t.tok to authenticated;
insert into public.link_status (account_id, product_id, cid, status) select id, 'p1', 'c1', 'ok' from t.ids where email = 'owner@a.test';

set role authenticated;
select public.t_act('owner@a.test');
insert into public.workspaces (account_id, data) select id, '{"products":[{"id":"p1","name":"Lamp","me":10}],"competitors":[]}' from t.ids where email = 'owner@a.test';
insert into public.price_history (account_id, product_id, me, c) select id, 'p1', 10, '{"c1":9}' from t.ids where email = 'owner@a.test';

-- invitations
insert into t.tok select 'ana', public.org_invite('Ana@a.test', 'analyst');
insert into t.tok select 'vi', public.org_invite('vi@a.test', 'viewer');
select public.t_ok(public.t_try($$select public.org_invite('third@a.test','viewer')$$) = 'team_limit', 'plan team limit counts open invitations');
select public.t_ok(public.t_try($$select public.org_invite('nope','viewer')$$) = 'bad_email', 'bad e-mail refused');
select public.t_ok(public.t_try('select token_hash from public.org_invites') like 'permission denied%', 'token hash is not readable');
select public.t_act('third@a.test');
select public.t_ok(public.t_try($$select public.org_accept((select v from t.tok where k='ana'))$$) = 'invite_other_email', 'someone else can not use the invitation');
select public.t_ok(public.t_try($$select public.org_accept('wrong')$$) = 'invite_invalid', 'made-up token refused');
select public.t_act('ana@a.test'); select public.org_accept((select v from t.tok where k = 'ana'));
select public.t_ok(public.t_try($$select public.org_accept((select v from t.tok where k='ana'))$$) = 'invite_invalid', 'an invitation works once');
select public.t_act('vi@a.test'); select public.org_accept((select v from t.tok where k = 'vi'));
select public.t_ok(public.org_account()->>'company' = 'A Ltd' and public.org_account()->>'role' = 'viewer', 'member sees the organisation');
select public.t_ok(not public.org_account() ? 'stripe_customer', 'payment ids are hidden from members');

-- viewer: reads, never writes
select public.t_ok((select count(*) from public.workspaces) = 1 and (select count(*) from public.price_history) = 1 and (select count(*) from public.link_status) = 1, 'viewer reads shared data');
select public.t_ok(public.t_try($$update public.workspaces set data = '{}'$$) = '0', 'viewer can not change products');
select public.t_ok(public.t_try($$insert into public.price_history (account_id, product_id, me) select id, 'p1', 1 from t.ids where email='owner@a.test'$$) like '%row-level security%', 'viewer can not write prices');
select public.t_ok(public.t_try('delete from public.price_history') = '0', 'viewer can not delete history');
select public.t_ok(public.t_try($$select public.org_invite('z@a.test','admin')$$) = 'not_allowed', 'viewer can not invite');
select public.t_ok(public.t_try($$select public.org_set_role((select id from t.ids where email='vi@a.test'),'admin')$$) = 'not_allowed', 'viewer can not promote themselves');
select public.t_ok((select count(*) from public.audit_log) = 0 and (select count(*) from public.payments) = 0, 'viewer sees no audit log or payments');

-- analyst: writes data, no management
select public.t_act('ana@a.test');
select public.t_ok(public.t_try($$update public.workspaces set data = jsonb_set(data, '{products,0,me}', '12') where rev = 1$$) = '1', 'analyst changes products');
select public.t_ok(public.t_try($$update public.workspaces set data = '{"products":[]}' where rev = 1$$) = '0', 'an outdated copy can not overwrite newer data');
select public.t_ok(public.t_try($$update public.workspaces set rev = 1$$) like 'permission denied%', 'revision can not be set by hand');
select public.t_ok(public.t_try($$select public.org_remove((select id from t.ids where email='vi@a.test'))$$) = 'not_allowed', 'analyst can not remove members');
select public.t_ok(public.t_try($$select public.api_key_create('x')$$) = 'not_allowed', 'analyst can not create API keys');
select public.t_ok((select count(*) from public.latest_prices((select id from t.ids where email = 'owner@a.test'))) = 1, 'latest prices for a member');

-- an old browser window: read prices stay the newest ones, typed ones are kept, no record in the future
reset role; select set_config('request.uid', '', false);
insert into public.price_history (account_id, product_id, me, c, source, t) select id, 'p1', 12, '{"c1":5,"c2":7}', 'check', now() from t.ids where email = 'owner@a.test';
set role authenticated; select public.t_act('ana@a.test');
insert into public.price_history (account_id, product_id, me, c, t) select id, 'p1', 13, '{"c1":9,"c2":8}', now() + interval '3 hours' from t.ids where email = 'owner@a.test';
select public.t_ok((select c->>'c1' = '5' and c->>'c2' = '8' and me = 13 and t <= now() from public.latest_prices((select id from t.ids where email = 'owner@a.test'))), 'an old window can not bring back old competitor prices');
select public.t_ok(public.t_try($$select public.claim_check((select id from t.ids where email='owner@a.test'))$$) like 'permission denied%', 'the check lock belongs to the server');
reset role; select public.t_ok(public.claim_check((select id from t.ids where email = 'owner@a.test')), 'a check can start'); select public.t_ok(not public.claim_check((select id from t.ids where email = 'owner@a.test')), 'but not twice at once'); set role authenticated;

-- another customer sees nothing
select public.t_act('owner@b.test');
select public.t_ok((select count(*) from public.workspaces) + (select count(*) from public.price_history) + (select count(*) from public.link_status) + (select count(*) from public.org_members)
  + (select count(*) from public.org_invites) + (select count(*) from public.audit_log where account_id is distinct from auth.uid()) + (select count(*) from public.monitor_runs) + (select count(*) from public.discount_codes) = 0, 'other organisations are invisible');
select public.t_ok((select count(*) from public.latest_prices((select id from t.ids where email = 'owner@a.test'))) = 0, 'latest prices of another account are empty');
select public.t_ok(public.t_try($$insert into public.push_subscriptions (account_id, endpoint, p256dh, auth) select id, 'e', 'p', 'a' from t.ids where email='owner@a.test'$$) like '%row-level security%', 'can not subscribe to another account''s alarms');
select public.t_ok(public.t_try($$select public.org_invite('q@b.test','viewer')$$) = 'team_limit', 'basic plan is for one person');
select public.t_ok(public.t_try($$insert into public.discount_codes (code,pct,months) values ('FREE',90,24)$$) like '%row-level security%', 'customers can not create discount codes');
select public.t_ok(public.t_try($$select public.redeem_code('X', auth.uid())$$) like 'permission denied%', 'customers can not redeem codes directly');
select public.t_ok(public.t_try($$select public.audit(auth.uid(),'x')$$) like 'permission denied%', 'the audit log can not be forged');

-- owner
select public.t_act('owner@a.test');
select public.t_ok((select detail->>'to' from public.audit_log where action = 'product.price') = '12' and (select actor from public.audit_log where action = 'product.price') = 'ana@a.test', 'audit log records who changed a price');
select public.org_set_role((select id from t.ids where email = 'ana@a.test'), 'admin');
select public.t_ok(public.t_try($$select public.api_key_create('x')$$) = 'plan_feature', 'API keys need a plan with API access');
select public.t_ok(public.t_try($$delete from public.audit_log$$) like 'permission denied%', 'the audit log can not be deleted');
select public.org_remove((select id from t.ids where email = 'vi@a.test'));
select public.t_act('vi@a.test');
select public.t_ok((select count(*) from public.workspaces) = 0 and public.org_account() is null, 'a removed member loses access at once');

-- platform admin: codes and API keys
select public.t_act('boss@p.test');
insert into public.discount_codes (code, pct, months, max_uses) values ('SAVE20', 20, 3, 1);
reset role;
select public.t_ok(public.redeem_code(' save20 ', (select id from t.ids where email = 'owner@a.test'))->>'pct' = '20.00', 'code redeemed');
select public.t_ok(public.redeem_code('SAVE20', (select id from t.ids where email = 'owner@a.test')) is not null, 'same customer may retry the checkout');
select public.t_ok(public.redeem_code('SAVE20', (select id from t.ids where email = 'owner@b.test')) is null, 'usage limit holds');
update public.accounts set plan = 'pro' where email = 'owner@a.test';
set role authenticated;
select public.t_act('owner@a.test');
insert into t.tok select 'api', public.api_key_create('erp');
select public.t_ok(public.t_try('select key_hash from public.api_keys') like 'permission denied%', 'API key hash is not readable');
reset role;
select public.t_ok((public.api_key_use(encode(sha256((select v from t.tok where k = 'api')::bytea), 'hex'))->>'allowed')::boolean, 'API key opens its account');
select public.t_ok(public.api_key_use('nope') is null, 'unknown API key refused');
do $$ begin for i in 1..60 loop perform public.api_key_use(encode(sha256((select v from t.tok where k = 'api')::bytea), 'hex')); end loop; end $$;
select public.t_ok((public.api_key_use(encode(sha256((select v from t.tok where k = 'api')::bytea), 'hex'))->>'limited')::boolean, 'API rate limit');
-- Shopify payments
insert into auth.users (email, raw_user_meta_data) values ('shop@c.test', '{"name":"S","company":"S Ltd","plan":"basic"}'), ('other@d.test', '{"name":"O","company":"O Ltd"}');
create function public.t_ord(i text, em text, cu text, pl text) returns text language sql as $$ select public.shopify_record(jsonb_build_object('id', i, 'name', '#' || i, 'email', em, 'customer', cu, 'plan', pl, 'cycle', 'monthly', 'amount', 350, 'currency', 'TRY')) $$;
create function public.t_acc(em text) returns public.accounts language sql as $$ select a from public.accounts a where email = em $$;
update public.accounts set status = 'trial', trial_ends = now() + interval '5 days' where email = 'shop@c.test';
select public.t_ok(public.t_ord('1', 'Shop@C.test', '77', 'growth') = 'applied', 'Shopify order finds its account by e-mail');
select public.t_ok((public.t_acc('shop@c.test')).status = 'active' and (public.t_acc('shop@c.test')).plan = 'growth' and (public.t_acc('shop@c.test')).renews > now() + interval '1 month 1 day', 'plan of the bought product, trial days are kept');
select public.t_ok(public.t_ord('1', 'shop@c.test', '77', 'growth') = 'known', 'a repeated notification counts once');
select public.t_ok((select count(*) from public.payments where ref = 'shopify-1') = 1, 'one payment recorded');
select public.t_ok(public.t_ord('2', 'new@address.test', '77', 'growth') = 'applied', 'renewal is accepted');
select public.t_ok((public.t_acc('shop@c.test')).renews > now() + interval '2 months' and (select kind from public.payments where ref = 'shopify-2') = 'renewal', 'renewal is found by the Shopify customer');
select public.t_ok(public.t_ord('3', 'wife@d.test', '88', 'pro') = 'unmatched', 'unknown e-mail waits');
select public.t_ok(not public.shopify_claim((public.t_acc('other@d.test')).id, 'x@d.test', '3') and public.shopify_claim((public.t_acc('other@d.test')).id, 'Wife@d.test', '#3') and (public.t_acc('other@d.test')).status = 'active', 'order number and e-mail together connect it');
select public.t_ok(not public.shopify_claim((public.t_acc('shop@c.test')).id, 'wife@d.test', '3'), 'an order can not be used twice');
select public.shopify_refund('3', 350, 'r1'); select public.shopify_refund('3', 350, 'r1');
select public.t_ok((select count(*) from public.payments where kind = 'refund') = 1 and (select refunded from public.shopify_orders where id = '3') = 350, 'a repeated refund notification counts once');
select public.t_ok((public.t_acc('other@d.test')).status = 'past_due', 'a full refund ends the access');
update public.accounts set renews = now() - interval '2 days' where email = 'shop@c.test'; select public.shopify_expire();
select public.t_ok((public.t_acc('shop@c.test')).status = 'active', 'three days of grace');
update public.accounts set renews = now() - interval '4 days' where email = 'shop@c.test'; select public.shopify_expire();
select public.t_ok((public.t_acc('shop@c.test')).status = 'past_due', 'then unpaid accounts are locked');
update public.accounts set status = 'suspended' where email = 'shop@c.test'; select public.t_ord('4', 'shop@c.test', '77', 'growth');
select public.t_ok((public.t_acc('shop@c.test')).status = 'suspended', 'a payment never lifts a suspension');
-- a closed account: its order can not open a new one, only a hash of the address stays
insert into auth.users (email, raw_user_meta_data) values ('bye@e.test', '{"name":"B","company":"B Ltd"}');
select public.t_ord('70', 'bye@e.test', '70', 'pro'); select public.t_ok((public.t_acc('bye@e.test')).status = 'active', 'bought before closing');
delete from auth.users where email = 'bye@e.test'; select public.t_ok((public.t_acc('bye@e.test')).id is null and (select count(*) from public.payments where ref = 'shopify-70') = 1, 'closing deletes the account, the payment record stays');
insert into auth.users (email, raw_user_meta_data) values ('bye@e.test', '{"name":"B","company":"B Ltd"}');
select public.t_ok(not public.shopify_claim((public.t_acc('bye@e.test')).id, 'bye@e.test', '#70') and (public.t_acc('bye@e.test')).status <> 'active', 'the old order opens nothing again');
set role authenticated; select public.t_ok(public.t_try('select 1 from public.closed_accounts') like 'permission denied%', 'nobody reads the closed accounts'); reset role;
-- launch offer: places go down with the sales that used the code
update public.accounts set launch = null;
insert into public.settings (key, value) values ('payment', '{}') on conflict (key) do nothing;
update public.settings set value = value || '{"shopify":{"enabled":true,"products":{},"code":"PS10"}}'::jsonb where key = 'payment';
create function public.t_sale(i text, cu text, em text, code text) returns text language sql as $$ select public.shopify_record(jsonb_build_object('id', i, 'name', '#' || i, 'email', em, 'customer', cu, 'plan', 'growth', 'cycle', 'monthly', 'amount', 18, 'currency', 'USD', 'codes', code)) $$;
select public.t_ok((select value->'launch' = '{"enabled":true,"months":3,"pct":10,"limit":100,"plans":["growth","pro"]}'::jsonb from public.settings where key = 'pricing'), 'launch offer is 10%, 100 places, Growth and Pro');
select public.t_ok(public.launch_spots_left() = 100, 'sales without the code take no place');
select public.t_sale('91', '901', 'n1@x.test', 'ps10'); select public.t_ok(public.launch_spots_left() = 99, 'a sale with the code takes a place');
select public.t_sale('91', '901', 'n1@x.test', 'ps10'); select public.t_sale('92', '901', 'n1@x.test', 'ps10'); select public.t_ok(public.launch_spots_left() = 99, 'a repeated notification or a renewal does not');
select public.t_sale('93', '', 'n2@x.test', 'vip,ps10'); select public.t_sale('94', '903', 'n3@x.test', 'other'); select public.t_ok(public.launch_spots_left() = 98, 'only this code counts');
select public.t_sale((1000 + g)::text, (5000 + g)::text, 'm' || g || '@x.test', 'ps10') from generate_series(1, 120) g; select public.t_ok(public.launch_spots_left() = 0, 'never below zero');
set role anon; select public.t_ok(public.launch_spots_left() = 0, 'every visitor can read the number'); reset role;
set role authenticated; select public.t_act('owner@b.test');
select public.t_ok((select count(*) from public.shopify_orders) = 0 and public.t_try($$select public.shopify_claim(auth.uid(),'a','b')$$) like 'permission denied%', 'customers see no orders and can not call the payment functions');
reset role;
set role anon; select set_config('request.uid', '', false);
select public.t_ok(public.t_try('select 1 from public.org_members') like 'permission denied%', 'visitors read no member data');
select public.t_ok(public.t_try($$select public.org_invite('a@b.co','viewer')$$) like 'permission denied%', 'visitors can not invite');
\echo 'All database checks passed.'
