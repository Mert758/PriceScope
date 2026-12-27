\set ON_ERROR_STOP 1
select public.add_staff('owner','owner-password','owner') as o, public.add_staff('shop','store-password','store') as s \gset
create function pg_temp.fails(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'ok: %', label; return; end;
  raise exception 'FAILED: %', label;
end $$;
create function pg_temp.is(a bigint, b bigint, label text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAILED: % (% / %)', label, a, b; end if; raise notice 'ok: %', label; end $$;
grant usage on schema extensions to public;

set role anon;
select public.submit_request('{"kind":"menu","shop":"A","name":"B","phone":"+90 555 000 00 00","plan":"monthly","once_usd":1,"lang":"tr"}') as r1 \gset
select public.submit_request('{"kind":"store","shop":"C","name":"D","email":"d@e.co","plan":"site","lang":"en"}') as r2 \gset
select pg_temp.is(public.submit_request('{"website2":"bot"}'), 0, 'bots are ignored');
select pg_temp.fails($$select * from public.requests$$, 'visitors cannot read requests');
select pg_temp.fails($$insert into public.requests(kind,shop,plan,once_usd,monthly_usd,name,phone) values('menu','a','site',1,1,'a','1234567')$$, 'visitors cannot write directly');
select pg_temp.fails($$select public.add_staff('evil','evil-password','owner')$$, 'visitors cannot make accounts');
select pg_temp.fails($$select public.submit_request('{"kind":"menu","shop":"A","name":"B","plan":"site","lang":"en"}')$$, 'contact details are required');
select pg_temp.fails($$select public.submit_request('{"kind":"menu","shop":"A","name":"B","phone":"5550000000","plan":"free","lang":"en"}')$$, 'unknown plan is refused');
select pg_temp.fails($$update public.plans set once_usd=1$$, 'visitors cannot change prices');
select pg_temp.fails($q$do $x$ begin for i in 1..6 loop perform public.submit_request('{"kind":"menu","shop":"A","name":"B","phone":"5550000000","plan":"site","lang":"en"}'); end loop; end $x$$q$, 'too many requests are refused');
reset role;
select pg_temp.is(once_usd, 549, 'price comes from the server') from public.requests where shop='A';

set role authenticated;
select pg_temp.is(count(*), 0, 'an unknown account sees nothing') from public.requests;
set request.uid = :'s';
select pg_temp.is(count(*), 0, 'a store owner sees nothing until given access') from public.requests;
select pg_temp.fails(format('insert into public.request_access values (1,%L)', current_setting('request.uid')), 'a store owner cannot give access');
select pg_temp.fails(format('insert into public.staff values (%L,''abc'',''owner'')', current_setting('request.uid')), 'a store owner cannot become owner');
set request.uid = :'o';
select pg_temp.is(count(*), 2, 'the owner sees every request') from public.requests;
insert into public.request_access values (:r1, :'s');
insert into public.request_notes values (:r1, 'private');
update public.requests set status='talking' where id=:r1;
update public.settings set whatsapp='905550000000';
set request.uid = :'s';
select pg_temp.is(count(*), 1, 'a store owner sees only the given request') from public.requests;
select pg_temp.is(count(*), 0, 'a store owner cannot read notes') from public.request_notes;
with u as (update public.requests set status='live' returning 1) select pg_temp.is(count(*), 0, 'a store owner cannot change status') from u;
with u as (update public.settings set whatsapp='1' returning 1) select pg_temp.is(count(*), 0, 'a store owner cannot change WhatsApp') from u;
with u as (delete from public.requests returning 1) select pg_temp.is(count(*), 0, 'a store owner cannot delete') from u;
