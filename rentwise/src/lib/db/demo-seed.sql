-- Fictional sample data for demo mode, dated relative to today. Nobody here is a real person or customer.
alter table payments disable trigger audit; alter table charges disable trigger audit; alter table expenses disable trigger audit;
alter table leases disable trigger audit; alter table residents disable trigger audit; alter table owners disable trigger audit; alter table apartments disable trigger audit;

insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001','manager@demo.example','{"full_name":"Sofia Lindqvist"}'),
 ('00000000-0000-4000-8000-000000000002','owner@demo.example','{"full_name":"Elena Marchetti"}'),
 ('00000000-0000-4000-8000-000000000003','resident@demo.example','{"full_name":"Marc Dubois"}'),
 ('00000000-0000-4000-8000-000000000004','platform@demo.example','{"full_name":"Platform administrator"}'),
 ('00000000-0000-4000-8000-000000000005','building.manager@demo.example','{"full_name":"Jonas Weber"}'),
 ('00000000-0000-4000-8000-000000000006','association@demo.example','{"full_name":"Grace Okafor"}');
update profiles set is_super_admin = true where id = '00000000-0000-4000-8000-000000000004';

insert into organisations (id, name, country, currency, timezone, contact_email, contact_phone, contact_address, is_demo) values
 ('10000000-0000-4000-8000-000000000001','Harbour & Linden Property Management','Germany','EUR','Europe/Berlin','office@demo.example','+49 30 5550 0100','Demoallee 1, Berlin',true),
 ('10000000-0000-4000-8000-000000000002','Cedar Court Residents'' Association','United States','USD','America/New_York','board@demo.example',null,null,true);
insert into subscriptions (org_id, plan_id, status, trial_ends_at, current_period_end) values
 ('10000000-0000-4000-8000-000000000001','business','active',null, now() + interval '20 days'),
 ('10000000-0000-4000-8000-000000000002','starter','trialing', now() + interval '9 days',null);
insert into memberships (org_id, user_id, role, is_admin) values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','manager',true),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','owner',false),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','resident',false),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000005','manager',false),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000006','manager',true);

insert into buildings (id, org_id, name, kind, address, city, postal_code, country, floors, year_built, resident_info) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Linden Court','complex','Lindenstrasse 48','Berlin','10969','Germany',5,1998,
  E'Quiet hours: 22:00–07:00.\nRecycling is collected on Tuesdays.\nThe bicycle room is on level -1; ask the caretaker for a key.'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Harbour House','apartment_building','Kaistrasse 7','Hamburg','20457','Germany',6,2014,
  E'Parcel lockers are next to the main entrance.\nLift emergency phone: press and hold the bell for three seconds.'),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','Mill Lane 12','house','Mühlenweg 12','Potsdam','14467','Germany',3,1931,'The garden is shared by all apartments.'),
 ('20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000002','Cedar Court','apartment_building','310 Cedar Avenue','Albany','12203','United States',3,1976,null);
insert into manager_buildings select m.org_id, m.id, '20000000-0000-4000-8000-000000000002' from memberships m where user_id = '00000000-0000-4000-8000-000000000005';

insert into owners (id, org_id, user_id, full_name, email, phone, created_by)
select ('30000000-0000-4000-8000-00000000000' || i)::uuid, '10000000-0000-4000-8000-000000000001', case when i = 1 then '00000000-0000-4000-8000-000000000002'::uuid end,
  (array['Elena Marchetti','Henrik Aalto','Nadia Rahman','Tomasz Zielinski'])[i], case when i = 1 then 'owner@demo.example' when i < 4 then 'owner' || i || '@demo.example' end,
  case when i <> 3 then '+49 30 5550 02' || i || '0' end, null from generate_series(1,4) i;

insert into apartments (org_id, building_id, owner_id, number, floor, bedrooms, bathrooms, area_sqm, target_rent)
select '10000000-0000-4000-8000-000000000001', b.id, ('30000000-0000-4000-8000-00000000000' || (1 + (b.n * 7 + f * 3 + u) % 4))::uuid,
  case when b.n = 3 then (f * 2 + u)::text else (f + 1) || lpad(u::text, 2, '0') end, f, 1 + (u + f) % 3, 1 + (u + f) % 2, 44 + ((u * 17 + f * 5) % 4) * 14, 780 + ((u * 17 + f * 5) % 4) * 190 + b.n * 45 + f * 15
from (values ('20000000-0000-4000-8000-000000000001'::uuid,1,5,4),('20000000-0000-4000-8000-000000000002',2,6,3),('20000000-0000-4000-8000-000000000003',3,3,2)) b(id,n,floors,units),
  generate_series(0, b.floors - 1) f, generate_series(1, b.units) u;
insert into apartments (org_id, building_id, number, floor, bedrooms, bathrooms, target_rent)
select '10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000009', f || chr(64 + u), f, 2, 1, 1450 from generate_series(1,3) f, generate_series(1,2) u;

do $$
declare
  org uuid := '10000000-0000-4000-8000-000000000001'; today date := (now() at time zone 'Europe/Berlin')::date; m0 date := date_trunc('month', now() at time zone 'Europe/Berlin')::date;
  first text[] := array['Marc','Aylin','Peter','Ines','Oskar','Leila','Pavel','Hanna','Diego','Mira','Samuel','Yuki','Clara','Emre','Lucia','Finn','Amara','Viktor','Noor','Jana'];
  last text[] := array['Dubois','Kaya','Novak','Ferreira','Berg','Haddad','Sokolov','Vogel','Ramos','Petrov','Adeyemi','Tanaka','Winter','Demir','Costa','Larsen','Diallo','Kowalski','Aziz','Schmidt'];
  a record; r uuid; l uuid; i int := 0; h int; mo date; c record; since int; p date; staff_ids uuid[]; req uuid; res record;
begin
  for a in select x.*, row_number() over (order by b.name desc, x.floor, x.number) rn from apartments x join buildings b on b.id = x.building_id where x.org_id = org order by rn loop
    continue when a.rn in (5, 13, 22, 30, 39);  -- vacant
    i := i + 1; h := ('x' || substr(md5(a.rn::text), 1, 6))::bit(24)::int;
    insert into residents (org_id, user_id, full_name, email, phone, created_by) values (org, case when i = 1 then '00000000-0000-4000-8000-000000000003'::uuid end,
      first[1 + (i - 1) % 20] || ' ' || last[1 + ((i - 1) * 7 + (i - 1) / 20) % 20], case when i = 1 then 'resident@demo.example' when i % 9 <> 0 then 'resident' || i || '@demo.example' end,
      case when i % 11 <> 0 then '+49 30 5551 ' || lpad(i::text, 4, '0') end, null) returning id into r;
    since := case when i = 1 then 14 else 3 + h % 26 end;
    insert into leases (org_id, building_id, apartment_id, resident_id, start_date, end_date, rent_amount, fee_amount, deposit_amount, due_day, status)
    values (org, a.building_id, a.id, r, m0 - make_interval(months => since), case when i % 3 = 0 then m0 + make_interval(months => 1 + h % 14) end, a.target_rent, 95 + a.area_sqm * 0.75, a.target_rent * 2, case when i % 4 = 0 then 5 else 1 end, 'active') returning id into l;
    for mo in select generate_series(m0 - make_interval(months => least(since, 11)), m0, '1 month')::date loop
      for c in insert into charges (org_id, building_id, apartment_id, resident_id, lease_id, kind, amount, period, due_date)
        select org, a.building_id, a.id, r, l, k, case k when 'rent' then a.target_rent else 95 + a.area_sqm * 0.75 end, mo, mo + (case when i % 4 = 0 then 4 else 0 end)
        from unnest(array['rent','maintenance_fee']) k returning * loop
        p := c.due_date + (h + extract(month from mo)::int * 3) % 5;
        continue when p > today;
        continue when i in (8, 21) and mo >= m0 - interval '1 month';                        -- behind on payments
        continue when i % 13 = 4 and mo = m0 and c.kind = 'maintenance_fee';
        insert into payments (org_id, building_id, apartment_id, charge_id, amount, paid_on, method, recorded_by)
        values (org, a.building_id, a.id, c.id, case when i in (15, 33) and mo = m0 and c.kind = 'rent' then 400 else c.amount end, p, case when h % 5 = 0 then 'cash' when h % 3 = 0 then 'direct_debit' else 'bank_transfer' end, '00000000-0000-4000-8000-000000000001');
      end loop;
    end loop;
  end loop;

  insert into staff (org_id, full_name, job, email, phone) values (org,'Bruno Keller','caretaker','bruno@demo.example','+49 30 5552 0001'),(org,'Magda Nowak','plumber','magda@demo.example','+49 30 5552 0002'),
    (org,'Ravi Patel','electrician','ravi@demo.example','+49 30 5552 0003'),(org,'Lena Hoffmann','cleaner',null,'+49 30 5552 0004');
  select array_agg(id order by full_name) into staff_ids from staff where org_id = org;

  insert into expenses (org_id, building_id, category, vendor, description, amount, spent_on, shared_with_owners)
  select org, b.id, e.cat, e.vendor, e.descr, round((e.base * b.f * (1 + ((extract(month from d)::int * 5 + b.n * 3 + length(e.cat)) % 7 - 3) * 0.04) * case when e.cat = 'electricity' and extract(month from d) in (11,12,1,2) then 1.25 else 1 end)::numeric, 2), d + e.day, e.cat <> 'salaries'
  from (values ('20000000-0000-4000-8000-000000000001'::uuid,1,1.0),('20000000-0000-4000-8000-000000000002',2,0.9),('20000000-0000-4000-8000-000000000003',3,0.32)) b(id,n,f),
    (values ('electricity','Nordlicht Energie (demo)','Common-area electricity',940,6),('water','Stadtwerke (demo)','Water and sewage',1180,9),('cleaning','Klar & Rein (demo)','Stairwell cleaning',760,12),
            ('security','Wachdienst Nord (demo)','Night patrol and alarm line',520,14),('salaries','Payroll','Caretaker share',1650,26),('maintenance','Aufzug Service (demo)','Lift and heating service contract',610,18)) e(cat,vendor,descr,base,day),
    generate_series(m0 - interval '11 months', m0, '1 month') g(ts), lateral (select g.ts::date d) x
  where d + e.day <= today and not (b.n = 3 and e.cat = 'security');
  insert into expenses (org_id, building_id, category, vendor, description, amount, spent_on) values
    (org,'20000000-0000-4000-8000-000000000001','repairs','Dach & Fach (demo)','Roof membrane repair',4850, m0 - interval '4 months' + interval '11 days'),
    (org,'20000000-0000-4000-8000-000000000002','repairs','Glas Express (demo)','Lobby door glass replaced',1290, m0 - interval '2 months' + interval '19 days'),
    (org,'20000000-0000-4000-8000-000000000001','repairs','Keller Sanitär (demo)','Burst riser pipe, ground floor',3720, greatest(m0, today - 6)),
    (org,'20000000-0000-4000-8000-000000000003','repairs','Holzwerk (demo)','Front stairs',980, m0 - interval '7 months' + interval '3 days');
  insert into transactions (org_id, building_id, kind, category, amount, occurred_on, description)
  select org, '20000000-0000-4000-8000-000000000002', 'income', 'other_income', 320, (g + interval '2 days')::date, 'Rooftop antenna lease' from generate_series(m0 - interval '11 months', m0, '1 month') g where (g + interval '2 days')::date <= today;

  for res in select * from (values
    (1,'Kitchen tap keeps dripping','The tap drips constantly, even when fully closed. A bowl fills up overnight.','plumbing','normal','in_progress',4),
    (7,'No hot water since this morning','Neither the kitchen nor the bathroom has hot water. The boiler display shows an error.','heating','urgent','submitted',0),
    (11,'Hallway light flickering','The light outside my door flickers and goes out for several minutes.','electricity','normal','assigned',3),
    (16,'Lift stops between floors','The lift stopped twice today between the second and third floor.','elevator','high','under_review',1),
    (24,'Window handle broken','The bedroom window no longer closes properly.','other','normal','submitted',2),
    (28,'Bathroom drain blocked','Water stands in the shower after a few minutes.','plumbing','high','completed',12),
    (3,'Intercom not working','Visitors ring but there is no sound in the apartment.','electricity','low','completed',25),
    (18,'Stairwell not cleaned','The stairwell was skipped for two weeks.','cleaning','low','completed',39),
    (33,'Radiator stays cold','The living-room radiator does not warm up.','heating','high','completed',52),
    (12,'Front door lock sticks','The key has to be forced.','security','normal','completed',70),
    (1,'Extractor fan noisy','The bathroom fan rattles loudly.','electricity','low','completed',95)) v(n,title,descr,cat,pri,st,ago) loop
    insert into maintenance_requests (org_id, building_id, apartment_id, resident_id, title, description, category, priority, status, assigned_staff_id, created_by, created_at, completed_at)
    select org, x.building_id, x.apartment_id, x.resident_id, res.title, res.descr, res.cat, res.pri, res.st,
      case when res.st in ('assigned','in_progress','completed') then staff_ids[case res.cat when 'plumbing' then 3 when 'heating' then 3 when 'electricity' then 4 when 'cleaning' then 2 else 1 end] end,
      x.user_id, now() - make_interval(days => res.ago, hours => 5), case when res.st = 'completed' then now() - make_interval(days => res.ago - 2 - res.ago % 5) end
    from (select l.*, y.user_id, row_number() over (order by y.phone nulls last, y.id) n from leases l join residents y on y.id = l.resident_id where l.org_id = org) x where x.n = res.n returning id into req;
  end loop;
  update maintenance_events e set created_at = r.created_at from maintenance_requests r where r.id = e.request_id;

  insert into announcements (org_id, kind, title, body, audience, building_id, include_owners, meeting_at, created_by, created_at) values
    (org,'meeting','Annual residents'' meeting','Agenda: heating upgrade, garden plan and house rules. Refreshments are provided. Please bring your questions.','building','20000000-0000-4000-8000-000000000001',true, date_trunc('day', now()) + interval '9 days 18 hours','00000000-0000-4000-8000-000000000001', now() - interval '3 days'),
    (org,'maintenance','Water shut-off on Thursday morning','The water supply in Harbour House will be off between 09:00 and 11:30 while a valve is replaced.','building','20000000-0000-4000-8000-000000000002',false,null,'00000000-0000-4000-8000-000000000001', now() - interval '6 days'),
    (org,'general','Office hours over the holidays','The office is closed on public holidays. For emergencies, call the number on the notice board.','all',null,true,null,'00000000-0000-4000-8000-000000000001', now() - interval '16 days');
  insert into conversations (id, org_id, resident_id) select '40000000-0000-4000-8000-000000000001', org, id from residents where user_id = '00000000-0000-4000-8000-000000000003';
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', false);
  insert into messages (org_id, conversation_id, body, created_at) values (org,'40000000-0000-4000-8000-000000000001','Hello, could I get a second key for the bicycle room?', now() - interval '26 hours');
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
  insert into messages (org_id, conversation_id, body, created_at) values (org,'40000000-0000-4000-8000-000000000001','Of course. Bruno can hand it over on weekday mornings; please bring your ID.', now() - interval '22 hours');
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', false);
  insert into messages (org_id, conversation_id, body, created_at) values (org,'40000000-0000-4000-8000-000000000001','Perfect, I will come by tomorrow. Thank you!', now() - interval '2 hours');
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

insert into automation_rules (org_id, key, days)
select o.id, k.key, k.days from organisations o, (values ('monthly_charges',0),('payment_reminder',5),('overdue_alert',3),('maintenance_new',0),('maintenance_status',0),('monthly_summary',0),('meeting_reminder',2)) k(key, days);
delete from notifications where type = 'message' and user_id <> '00000000-0000-4000-8000-000000000001';
select private.notify(r.org_id, m.user_id, 'maintenance_new', jsonb_build_object('title', r.title, 'priority', r.priority), '/maintenance/' || r.id)
  from maintenance_requests r join memberships m on m.org_id = r.org_id and m.is_admin where r.status = 'submitted';
select private.run_automations('10000000-0000-4000-8000-000000000001', false);
-- The first run may create this month's missing charges; nothing else is pre-filled.
alter table payments enable trigger audit; alter table charges enable trigger audit; alter table expenses enable trigger audit;
alter table leases enable trigger audit; alter table residents enable trigger audit; alter table owners enable trigger audit; alter table apartments enable trigger audit;
delete from audit_logs;
insert into demo.meta values ('seeded', '1');
