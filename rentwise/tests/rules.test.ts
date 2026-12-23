import { beforeAll, describe, expect, test } from 'vitest'
import { createDb, HARBOUR, LINDEN, ORG, ORG2, users } from './setup'
let db: Awaited<ReturnType<typeof createDb>>
beforeAll(async () => { db = await createDb() }, 60000)
const M = users.manager
const newCharge = async (amount = 100, due = '2020-01-01') => {
  const [l] = await db.as(M, `select * from leases where status='active' order by id limit 1`)
  return (await db.as(M, `insert into charges (org_id,building_id,apartment_id,resident_id,kind,amount,due_date) values ($1,$2,$3,$4,'additional',$5,$6) returning *`, [ORG, l.building_id, l.apartment_id, l.resident_id, amount, due]))[0]
}
const pay = (c: any, amount: number, on = '2026-01-05') => db.as(M, `insert into payments (org_id,building_id,apartment_id,charge_id,amount,paid_on,method) values ($1,$2,$3,$4,$5,$6,'cash') returning *`, [c.org_id, c.building_id, c.apartment_id, c.id, amount, on])
const status = async (id: string) => (await db.as(M, `select status, balance::float b from charge_balances where id=$1`, [id]))[0]

describe('payments', () => {
  test('status follows the payment records', async () => {
    const c = await newCharge(100, '2020-01-01')
    expect(await status(c.id)).toEqual({ status: 'overdue', b: 100 })
    const f = await newCharge(100, '2099-01-01')
    expect((await status(f.id)).status).toBe('pending')
    const [p] = await pay(f, 40)
    expect(await status(f.id)).toEqual({ status: 'partial', b: 60 })
    await pay(f, 60)
    expect((await status(f.id)).status).toBe('paid')
    await db.as(M, `delete from payments where id=$1`, [p.id])
    expect((await status(f.id)).status).toBe('partial')
  })
  test('cannot exceed the balance or lie in the future; charge cannot drop below what was paid', async () => {
    const c = await newCharge(100)
    await expect(pay(c, 100.01)).rejects.toThrow(/payment_exceeds_balance/)
    await expect(pay(c, 10, '2099-01-01')).rejects.toThrow(/payment_in_future/)
    await pay(c, 70)
    await expect(db.as(M, `update charges set amount=50 where id=$1`, [c.id])).rejects.toThrow(/charge_below_paid/)
    await expect(db.as(M, `delete from charges where id=$1`, [c.id])).rejects.toThrow(/foreign key/)
  })
  test('ledger mirrors payments and expenses and cannot be forged', async () => {
    const c = await newCharge(100); const [p] = await pay(c, 70)
    const led = () => db.as(M, `select amount::float a, kind from transactions where payment_id=$1`, [p.id])
    expect(await led()).toEqual([{ a: 70, kind: 'income' }])
    await db.as(M, `update payments set amount=30 where id=$1`, [p.id])
    expect((await led())[0].a).toBe(30)
    expect((await db.as(M, `delete from transactions where payment_id=$1 returning id`, [p.id])).length).toBe(0)
    await db.as(M, `delete from payments where id=$1`, [p.id])
    expect(await led()).toEqual([])
    await expect(db.as(M, `insert into transactions (org_id,building_id,kind,category,amount,occurred_on,source) values ('${ORG}','${LINDEN}','expense','water',5,'2026-01-01','manual')`)).rejects.toThrow(/row-level/)
  })
  test('ledger equals payments + expenses + other income over all data', async () => {
    const [r] = await db.root(`select (select sum(amount) from payments) p, (select sum(amount) from transactions where source='payment') tp, (select sum(amount) from expenses) e, (select sum(amount) from transactions where kind='expense') te`)
    expect(r.p).toBe(r.tp); expect(r.e).toBe(r.te)
  })
  test('monthly charges are created once', async () => {
    const run = async () => (await db.as(M, `select generate_charges('${ORG}','2027-06-15') r`))[0].r.created
    expect(await run()).toBeGreaterThan(20); expect(await run()).toBe(0)
  })
  test('currency is locked once money is recorded', async () => {
    await expect(db.as(M, `update organisations set currency='USD' where id='${ORG}'`)).rejects.toThrow(/currency_locked/)
    await expect(db.as(M, `update organisations set timezone='Mars/Base' where id='${ORG}'`)).rejects.toThrow(/invalid_timezone/)
  })
})

describe('leases', () => {
  test('one active lease per apartment', async () => {
    const [l] = await db.as(M, `select * from leases where status='active' limit 1`)
    await expect(db.as(M, `insert into leases (org_id,building_id,apartment_id,resident_id,start_date) values ($1,$2,$3,$4,'2026-01-01')`, [ORG, l.building_id, l.apartment_id, l.resident_id])).rejects.toThrow(/leases_one_active/)
  })
  test('occupancy follows leases', async () => {
    const occ = async () => (await db.as(M, `select dashboard('${ORG}') d`))[0].d.occupied
    const before = await occ()
    await db.as(M, `update leases set status='ended', end_date=start_date where id=(select id from leases where status='active' order by id desc limit 1)`)
    expect(await occ()).toBe(before - 1)
  })
})

describe('maintenance', () => {
  test('status changes notify the resident and are recorded', async () => {
    const [r] = await db.as(users.resident, `select * from maintenance_requests where status='in_progress' limit 1`)
    const before = await db.count(users.resident, `notifications where type='maintenance_status'`)
    await db.as(M, `update maintenance_requests set status='completed' where id=$1`, [r.id])
    expect(await db.count(users.resident, `notifications where type='maintenance_status'`)).toBe(before + 1)
    expect((await db.as(users.resident, `select completed_at from maintenance_requests where id=$1`, [r.id]))[0].completed_at).not.toBeNull()
    expect(await db.count(users.resident, `maintenance_events where request_id='${r.id}' and status='completed'`)).toBe(1)
    await db.as(M, `update automation_rules set enabled=false where key='maintenance_status'`)
    await db.as(M, `update maintenance_requests set status='in_progress' where id=$1`, [r.id])
    expect(await db.count(users.resident, `notifications where type='maintenance_status'`)).toBe(before + 1)
  })
  test('assigning needs a person', async () => {
    const [r] = await db.as(M, `select * from maintenance_requests where assigned_staff_id is null limit 1`)
    await expect(db.as(M, `update maintenance_requests set status='assigned' where id=$1`, [r.id])).rejects.toThrow(/staff_required/)
    await db.as(M, `update maintenance_requests set assigned_staff_id=(select id from staff limit 1) where id=$1`, [r.id])
    expect((await db.as(M, `select status from maintenance_requests where id=$1`, [r.id]))[0].status).toBe('assigned')
  })
})

describe('communication', () => {
  test('announcements reach the chosen audience only', async () => {
    const [own] = await db.as(users.resident, 'select * from leases')
    const send = (b: string) => db.as(M, `insert into announcements (org_id,title,body,audience,building_id) values ('${ORG}','Hello there','Some text','building',$1) returning id`, [b])
    const [a] = await send(own.building_id); const [b] = await send(own.building_id === LINDEN ? HARBOUR : LINDEN)
    expect(await db.count(users.resident, `announcements where id='${a.id}'`)).toBe(1)
    expect(await db.count(users.resident, `announcements where id='${b.id}'`)).toBe(0)
    expect(await db.count(users.owner, `announcements where id='${a.id}'`)).toBe(0)
  })
  test('messages: side is decided by the server, other residents see nothing', async () => {
    const [c] = await db.as(users.resident, 'select * from conversations')
    const [m] = await db.as(users.resident, `insert into messages (org_id,conversation_id,body) values ($1,$2,'Hi') returning *`, [ORG, c.id])
    expect(m.from_management).toBe(false)
    const [n] = await db.as(M, `insert into messages (org_id,conversation_id,body) values ($1,$2,'Hello') returning *`, [ORG, c.id])
    expect(n.from_management).toBe(true)
    expect(await db.count(users.owner, 'messages')).toBe(0)
    await expect(db.as(users.owner, `insert into messages (org_id,conversation_id,body) values ('${ORG}','${c.id}','x')`)).rejects.toThrow(/row-level/)
    await db.as(users.resident, `select mark_conversation_read('${c.id}')`)
    await expect(db.as(users.owner, `select mark_conversation_read('${c.id}')`)).rejects.toThrow(/not_allowed/)
  })
  test('reminders say who could not be reached', async () => {
    const rows = await db.as(M, `select id from charge_balances where balance > 0`)
    const [{ r }] = await db.as(M, `select send_reminders($1) r`, [rows.map(x => x.id)])
    expect(r.sent + r.unreachable).toBe(rows.length); expect(r.unreachable).toBeGreaterThan(0)
  })
})

describe('plans', () => {
  test('building limit holds, also through archive and restore', async () => {
    const O = users.other
    const add = (n: string) => db.as(O, `insert into buildings (org_id,name,address) values ('${ORG2}',$1,'Street 1') returning id`, [n])
    const [b] = await add('Second'); await expect(add('Third')).rejects.toThrow(/plan_limit_buildings/)
    await db.as(O, `update buildings set archived_at=now() where id=$1`, [b.id]); await add('Third')
    await expect(db.as(O, `update buildings set archived_at=null where id=$1`, [b.id])).rejects.toThrow(/plan_limit_buildings/)
  })
  test('limits are configurable by the platform administrator and lapse to the fallback plan', async () => {
    await expect(db.as(M, `insert into plans (id,name) values ('free','Free')`)).rejects.toThrow(/row-level/)
    await db.as(users.platform, `update plans set max_buildings=5 where id='starter'`)
    expect((await db.as(users.other, `insert into buildings (org_id,name,address) values ('${ORG2}','Fourth','Street 1') returning id`)).length).toBe(1)
    await db.as(users.platform, `select admin_set_subscription('${ORG}','business','cancelled',null)`)
    const [{ p }] = await db.as(M, `select org_plan('${ORG}') p`); expect(p.plan.id).toBe('starter')
    await db.as(users.platform, `select admin_set_subscription('${ORG}','business','active',null)`)
    await expect(db.as(M, `update subscriptions set plan_id='enterprise'`)).rejects.toThrow(/permission denied/)
  })
})

describe('sign-up and invitations', () => {
  const signUp = async (email: string) => (await db.root(`insert into auth.users (email, raw_user_meta_data) values ($1, '{"full_name":"New Person","language":"tr"}') returning id`, [email]))[0].id as string
  test('new account can create one organisation and becomes its administrator', async () => {
    const u = await signUp('founder@x.example')
    const [{ o }] = await db.as(u, `select create_organisation('Yeni Site','Türkiye','TRY','Europe/Istanbul') o`)
    expect((await db.as(u, 'select * from memberships'))[0]).toMatchObject({ org_id: o, role: 'manager', is_admin: true })
    expect((await db.as(u, 'select language from profiles'))[0].language).toBe('tr')
    expect((await db.as(u, `insert into buildings (org_id,name,address) values ('${o}','A Blok','Cadde 1') returning name`))[0].name).toBe('A Blok')
    await expect(db.as(u, `select create_organisation('Second','','TRY','UTC')`)).rejects.toThrow(/plan_multi_org/)
  })
  test('invitation links the account to the resident and works once, for that address only', async () => {
    const [r] = await db.as(M, `select id from residents where user_id is null and email is not null limit 1`)
    const [{ i }] = await db.as(M, `select create_invitation('${ORG}','New.Resident@x.example','resident',false,'{}',$1) i`, [r.id])
    const wrong = await signUp('someone@x.example'), right = await signUp('new.resident@x.example')
    await expect(db.as(wrong, `select accept_invitation($1)`, [i.token])).rejects.toThrow(/invitation_other_email/)
    await db.as(right, `select accept_invitation($1)`, [i.token])
    expect((await db.as(right, 'select id from residents'))[0].id).toBe(r.id)
    await expect(db.as(right, `select accept_invitation($1)`, [i.token])).rejects.toThrow(/invitation_invalid/)
  })
  test('the last administrator cannot be removed or demoted', async () => {
    const [m] = await db.as(M, `select id from memberships where user_id='${M}'`)
    await expect(db.as(M, `select remove_member('${m.id}')`)).rejects.toThrow(/last_admin/)
    await expect(db.as(M, `select set_manager_access('${m.id}',false,'{}')`)).rejects.toThrow(/last_admin/)
  })
})

describe('automation and audit', () => {
  test('running twice sends nothing twice', async () => {
    await db.as(M, `select run_automations('${ORG}')`)
    const n = (await db.root('select count(*) c from notifications'))[0].c
    const [{ r }] = await db.as(M, `select run_automations('${ORG}') r`)
    expect((await db.root('select count(*) c from notifications'))[0].c).toBe(n)
    expect(r.monthly_charges).toBe(0); expect(r.payment_reminder).toBe(0)
  })
  test('financial changes are logged with who and what, and the log is read-only', async () => {
    const c = await newCharge(55); const [p] = await pay(c, 5)
    await db.as(M, `update payments set amount=6 where id=$1`, [p.id])
    const log = await db.as(M, `select * from audit_logs where entity_id=$1 order by created_at`, [p.id])
    expect(log.map(l => l.action).sort()).toEqual(['insert', 'update'])
    expect(log.find(l => l.action === 'update').changes.amount).toMatchObject({ from: 5, to: 6 })
    expect(log[0].actor_email).toBe('manager@demo.example')
    await expect(db.as(M, `delete from audit_logs`)).rejects.toThrow(/permission denied/)
    await expect(db.as(M, `update audit_logs set action='x'`)).rejects.toThrow(/permission denied/)
  })
})

test('next month is charged ten days ahead, so reminders can precede the due date', async () => {
  const [{ ahead }] = await db.root(`select date_trunc('month', private.org_today('${ORG}') + 10) > date_trunc('month', private.org_today('${ORG}')) ahead`)
  const n = Number((await db.root(`select count(*) c from charges where org_id='${ORG}' and period = (date_trunc('month', private.org_today('${ORG}')) + interval '1 month')::date`))[0].c)
  if (ahead) expect(n).toBeGreaterThan(20); else expect(n).toBe(0)
})
