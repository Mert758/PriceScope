import { beforeAll, describe, expect, test } from 'vitest'
import { CEDAR, createDb, HARBOUR, LINDEN, ORG, ORG2, users } from './setup'
let db: Awaited<ReturnType<typeof createDb>>
beforeAll(async () => { db = await createDb() }, 60000)
const tables = ['buildings','apartments','owners','residents','leases','charges','payments','expenses','transactions','staff','maintenance_requests','maintenance_events','announcements','conversations','messages','subscriptions','memberships','audit_logs','automation_rules','charge_balances']

describe('organisations are isolated', () => {
  test('every table shows a manager only their own organisation', async () => {
    for (const t of tables) {
      expect(await db.count(users.manager, `${t} where org_id = '${ORG2}'`), t).toBe(0)
      expect(await db.count(users.other, `${t} where org_id = '${ORG}'`), t).toBe(0)
    }
    expect(await db.count(users.other, 'buildings')).toBe(1)
  })
  test('writes into another organisation are refused', async () => {
    await expect(db.as(users.other, `insert into buildings (org_id,name,address) values ('${ORG}','X','Y')`)).rejects.toThrow(/row-level security/)
    await expect(db.as(users.other, `insert into expenses (org_id,building_id,category,amount,spent_on) values ('${ORG}','${LINDEN}','water',5,'2026-01-01')`)).rejects.toThrow(/row-level security/)
    // own org id with someone else's building: stopped by RLS or the composite foreign key
    await expect(db.as(users.other, `insert into expenses (org_id,building_id,category,amount,spent_on) values ('${ORG2}','${LINDEN}','water',5,'2026-01-01')`)).rejects.toThrow()
    await expect(db.as(users.manager, `insert into expenses (org_id,building_id,category,amount,spent_on) values ('${ORG2}','${LINDEN}','water',5,'2026-01-01')`)).rejects.toThrow()
    expect((await db.as(users.other, `update buildings set name='hacked' where id='${LINDEN}' returning id`)).length).toBe(0)
    await expect(db.as(users.manager, `update buildings set org_id='${ORG2}' where id='${LINDEN}'`)).rejects.toThrow()
  })
  test('RPCs check the caller', async () => {
    for (const f of [`run_automations('${ORG}')`, `generate_charges('${ORG}','2026-01-01')`, `org_plan('${ORG}')`, `request_plan('${ORG}','business')`, `create_invitation('${ORG}','a@b.co','manager',true)`, 'platform_overview()', `admin_set_org_status('${ORG}','suspended')`])
      await expect(db.as(users.other, `select ${f}`), f).rejects.toThrow(/not_allowed/)
    const [{ d }] = await db.as(users.other, `select dashboard('${ORG}') d`)
    expect(d?.income ?? 0).toBe(0)
    await expect(db.as(users.manager, `select private.run_all_automations()`)).rejects.toThrow(/permission denied/)
    await expect(db.as(users.manager, `select private.notify('${ORG}','${users.resident}','x','{}','/')`)).rejects.toThrow(/permission denied/)
  })
  test('signed-out visitors reach nothing', async () => {
    for (const t of tables) await expect(db.as(null, `select * from ${t}`), t).rejects.toThrow(/permission denied/)
    await expect(db.as(null, `select accept_invitation('x')`)).rejects.toThrow(/permission denied/)
  })
})

describe('residents', () => {
  test('see only their own records', async () => {
    const mine = `resident_id in (select id from residents)`
    expect(await db.count(users.resident, 'residents')).toBe(1)
    expect(await db.count(users.resident, 'leases')).toBe(1)
    expect(await db.count(users.resident, 'apartments')).toBe(1)
    expect(await db.count(users.resident, 'buildings')).toBe(1)
    expect(await db.count(users.resident, 'charges')).toBeGreaterThan(10)
    expect(await db.count(users.resident, `charges where not (${mine})`)).toBe(0)
    expect(await db.count(users.resident, 'payments')).toBeLessThanOrEqual(await db.count(users.resident, 'charges'))
    expect(await db.count(users.resident, `maintenance_requests where not (${mine})`)).toBe(0)
    for (const t of ['owners', 'expenses', 'transactions', 'staff', 'audit_logs', 'subscriptions', 'invitations', 'automation_rules', 'monthly_summaries']) expect(await db.count(users.resident, t), t).toBe(0)
    expect(await db.count(users.resident, 'profiles')).toBe(1)
  })
  test('cannot record payments, change charges or promote themselves', async () => {
    const [c] = await db.as(users.resident, 'select * from charges limit 1')
    await expect(db.as(users.resident, `insert into payments (org_id,building_id,apartment_id,charge_id,amount,paid_on,method) values ($1,$2,$3,$4,1,'2026-01-01','cash')`, [c.org_id, c.building_id, c.apartment_id, c.id])).rejects.toThrow()
    expect((await db.as(users.resident, `update charges set amount = 1 returning id`)).length).toBe(0)
    await expect(db.as(users.resident, `update profiles set is_super_admin = true`)).rejects.toThrow(/permission denied/)
    await expect(db.as(users.resident, `insert into memberships (org_id,user_id,role,is_admin) values ('${ORG}','${users.resident}','manager',true)`)).rejects.toThrow(/permission denied/)
    await expect(db.as(users.resident, `update residents set user_id = null`)).rejects.toThrow(/permission denied/)
  })
  test('can report a problem only for their own home, always as "submitted"', async () => {
    const [l] = await db.as(users.resident, 'select * from leases')
    const [foreign] = await db.root(`select * from leases where resident_id <> $1 and org_id = $2 and status='active' limit 1`, [l.resident_id, ORG])
    const sql = `insert into maintenance_requests (org_id,building_id,apartment_id,resident_id,title,description,category,status) values ($1,$2,$3,$4,'Test issue','Something broke','other',$5) returning id`
    expect((await db.as(users.resident, sql, [ORG, l.building_id, l.apartment_id, l.resident_id, 'submitted'])).length).toBe(1)
    await expect(db.as(users.resident, sql, [ORG, l.building_id, l.apartment_id, l.resident_id, 'completed'])).rejects.toThrow(/row-level/)
    await expect(db.as(users.resident, sql, [ORG, foreign.building_id, foreign.apartment_id, l.resident_id, 'submitted'])).rejects.toThrow(/row-level/)
    await expect(db.as(users.resident, sql, [ORG, l.building_id, l.apartment_id, foreign.resident_id, 'submitted'])).rejects.toThrow(/row-level/)
  })
})

describe('owners', () => {
  test('see their apartments, not the residents or other owners', async () => {
    const owned = await db.count(users.owner, 'apartments')
    expect(owned).toBeGreaterThan(3)
    expect(owned).toBe(Number((await db.root(`select count(*) c from apartments where owner_id = (select id from owners where user_id = $1)`, [users.owner]))[0].c))
    expect(await db.count(users.owner, 'residents')).toBe(0)
    expect(await db.count(users.owner, 'owners')).toBe(1)
    expect(await db.count(users.owner, `expenses where category = 'salaries'`)).toBe(0)
    expect(await db.count(users.owner, 'expenses')).toBeGreaterThan(0)
    expect(await db.count(users.owner, 'transactions where apartment_id is null')).toBe(0)
    expect((await db.as(users.owner, `update apartments set number = 'x' returning id`)).length).toBe(0)
  })
})

describe('building-limited managers', () => {
  test('work in their building only', async () => {
    expect((await db.as(users.limited, 'select id from buildings')).map(b => b.id)).toEqual([HARBOUR])
    for (const t of ['apartments', 'leases', 'charges', 'payments', 'expenses', 'transactions', 'maintenance_requests']) expect(await db.count(users.limited, `${t} where building_id <> '${HARBOUR}'`), t).toBe(0)
    const all = await db.count(users.manager, 'residents'), some = await db.count(users.limited, 'residents')
    expect(some).toBeGreaterThan(0); expect(some).toBeLessThan(all)
    await expect(db.as(users.limited, `insert into buildings (org_id,name,address) values ('${ORG}','X','Y')`)).rejects.toThrow(/row-level/)
    await expect(db.as(users.limited, `insert into expenses (org_id,building_id,category,amount,spent_on) values ('${ORG}','${LINDEN}','water',5,'2026-01-01')`)).rejects.toThrow(/row-level/)
    expect((await db.as(users.limited, `insert into expenses (org_id,building_id,category,amount,spent_on) values ('${ORG}','${HARBOUR}','water',5,'2026-01-01') returning id`)).length).toBe(1)
    await expect(db.as(users.limited, `insert into announcements (org_id,title,body,audience) values ('${ORG}','To everyone','Hello all','all')`)).rejects.toThrow(/row-level/)
    expect(await db.count(users.limited, 'audit_logs')).toBe(0)
  })
})

describe('platform administrator', () => {
  test('sees totals and accounts, never tenant records', async () => {
    for (const t of ['residents', 'owners', 'payments', 'charges', 'transactions', 'messages', 'buildings', 'maintenance_requests']) expect(await db.count(users.platform, t), t).toBe(0)
    const [{ o }] = await db.as(users.platform, 'select platform_overview() o')
    expect(o.organisations).toBe(2); expect(o.orgs[0].buildings).toBeGreaterThan(0)
    expect(await db.count(users.platform, 'profiles')).toBe(6)
  })
  test('suspending a user or organisation cuts access', async () => {
    await db.as(users.platform, `select admin_set_user('${users.other}','suspended',false)`)
    expect(await db.count(users.other, 'buildings')).toBe(0)
    await db.as(users.platform, `select admin_set_user('${users.other}','active',false)`)
    await db.as(users.platform, `select admin_set_org_status('${ORG2}','suspended')`)
    expect(await db.count(users.other, 'buildings')).toBe(0)
    await db.as(users.platform, `select admin_set_org_status('${ORG2}','active')`)
    expect((await db.as(users.other, 'select id from buildings'))[0].id).toBe(CEDAR)
    await expect(db.as(users.platform, `select admin_set_user('${users.platform}','suspended',false)`)).rejects.toThrow(/not_yourself/)
  })
})
