// Demo mode: real PostgreSQL (PGlite) in the browser, stored in IndexedDB, running the same migrations and the same
// row-level security as production. Each call runs as role "authenticated" with the user's id, like Supabase's API does.
import { PGlite } from '@electric-sql/pglite'
import schema from '../../../supabase/migrations/20261223000100_schema.sql?raw'
import security from '../../../supabase/migrations/20261223000200_security.sql?raw'
import logic from '../../../supabase/migrations/20261223000300_logic.sql?raw'
import auth from './demo-auth.sql?raw'
import seed from './demo-seed.sql?raw'
import { AppError, toAppError, type Backend, type Query, type Table } from './types'

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
const NAME = 'rentwise-demo-' + hash(schema + security + logic + seed)   // a new version starts with a fresh database
const USER_KEY = 'rentwise-demo-user'
const memory: Record<string, string | null> = {}
const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return memory[k] ?? null } },
  set: (k: string, v: string | null) => { memory[k] = v; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* private window */ } },
}

/** PGlite saves to IndexedDB after every query, in the background, which can overlap with the next query and lose a write
 *  when the page is reloaded. Here reads never save, and each write saves completely before it counts as done. */
function saveExplicitly(pg: PGlite) {
  const fs = (pg as unknown as { fs: { syncToFs(): Promise<void> } }).fs
  pg.syncToFs = async () => {}
  save = () => pg.runExclusive(() => fs.syncToFs())
  return pg
}
let save = async () => {}

async function open(): Promise<PGlite> {
  const seeded = async (pg: PGlite) => (await pg.query<{ ok: boolean }>(`select to_regclass('demo.meta') is not null as ok`)).rows[0].ok
  const fresh = async () => { const pg = await PGlite.create(); for (const sql of [auth, schema, security, logic, seed]) await pg.exec(sql); return pg }
  try {
    const olds = (await indexedDB.databases?.()) ?? []
    for (const d of olds) if (d.name?.includes('rentwise-demo-') && !d.name.endsWith(NAME)) indexedDB.deleteDatabase(d.name)
    const dataDir = 'idb://' + NAME, stored = olds.some(d => d.name?.endsWith(NAME))
    if (stored) {
      const pg = await PGlite.create({ dataDir })
      if (await seeded(pg)) {
        // Stands in for the hosted version's daily job.
        await pg.exec(`select private.run_automations(o.id, false) from organisations o where not exists (select 1 from automation_runs r where r.org_id = o.id and r.created_at > date_trunc('day', now()))`)
        saveExplicitly(pg); await save()
        return pg
      }
      await pg.close(); indexedDB.deleteDatabase('/pglite/' + NAME)
    }
    // Built in memory and stored in one piece, so an interrupted first start never leaves half a database.
    const pg = await fresh(), image = await pg.dumpDataDir('none')
    await pg.close()
    return saveExplicitly(await PGlite.create({ dataDir, loadDataDir: image }))
  } catch (e) {
    console.warn('Demo data cannot be stored in this browser; it will last until the page is closed.', e)
    return fresh()
  }
}

const ident = (s: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('bad identifier ' + s); return `"${s}"` }
const quote = (s: string) => `'${s.replaceAll("'", "''")}'`
function literal(v: unknown): string {
  if (v === null || v === undefined) return 'null'
  if (Array.isArray(v)) return quote('{' + v.map(x => `"${String(x).replace(/["\\]/g, '\\$&')}"`).join(',') + '}')
  if (typeof v === 'object') return quote(JSON.stringify(v))
  return quote(String(v))
}

export function demoBackend(): Backend {
  const db = open()
  const listeners = new Set<() => void>()
  const user = () => store.get(USER_KEY)
  const setUser = (id: string | null) => { store.set(USER_KEY, id); listeners.forEach(f => f()) }

  async function run(sql: string, params: unknown[] = [], writes = true): Promise<any[]> {
    const pg = await db, id = user()
    if (!id) throw new AppError('not_allowed')
    try {
      const rows = await pg.transaction(async tx => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [id])
        await tx.exec('set local role authenticated')
        return (await tx.query<{ r: any }>(sql, params)).rows.map(x => x.r)
      })
      if (writes) await save()
      return rows
    } catch (e) { throw toAppError(e) }
  }
  const self: Backend = {
    demo: true,
    async list(table, q: Query = {}) {
      const p: unknown[] = [], w: string[] = []
      const add = (v: unknown) => `$${p.push(typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v))}`
      for (const [k, v] of Object.entries(q.eq ?? {})) w.push(v === null ? `${ident(k)} is null` : `${ident(k)}::text = ${add(v)}`)
      for (const [k, v] of Object.entries(q.in ?? {})) w.push(`${ident(k)}::text in (select jsonb_array_elements_text(${add(v)}::jsonb))`)
      for (const [k, v] of Object.entries(q.gte ?? {})) w.push(`${ident(k)} >= ${literal(v)}`)
      for (const [k, v] of Object.entries(q.lte ?? {})) w.push(`${ident(k)} <= ${literal(v)}`)
      return run(`select to_jsonb(t) r from public.${ident(table)} t ${w.length ? 'where ' + w.join(' and ') : ''}
        ${q.order ? `order by ${ident(q.order)} ${q.desc ? 'desc' : 'asc'}` : ''} ${q.limit ? `limit ${Number(q.limit)}` : ''}`, p, false)
    },
    async insert(table, row) {
      const cols = Object.keys(row).filter(k => row[k] !== undefined).map(ident).join(',')
      return (await run(`insert into public.${ident(table)} as t (${cols}) select ${cols} from jsonb_populate_record(null::public.${ident(table)}, $1::jsonb) returning to_jsonb(t.*) r`, [JSON.stringify(row)]))[0]
    },
    async update(table, id, patch, key = 'id') {
      const cols = Object.keys(patch).filter(k => patch[k] !== undefined).map(ident).join(',')
      const rows = await run(`update public.${ident(table)} t set (${cols}) = (select ${cols} from jsonb_populate_record(null::public.${ident(table)}, $1::jsonb)) where t.${ident(key)}::text = $2 returning to_jsonb(t.*) r`, [JSON.stringify(patch), String(id)])
      if (!rows.length) throw new AppError('not_allowed')
      return rows[0]
    },
    async remove(table: Table, id) { if (!(await run(`delete from public.${ident(table)} t where t.id::text = $1 returning to_jsonb(t.id) r`, [id])).length) throw new AppError('not_allowed') },
    async rpc(fn, args = {}) {
      const list = Object.entries(args).filter(([, v]) => v !== undefined).map(([k, v]) => `${ident(k)} => ${literal(v)}`).join(', ')
      return (await run(`select to_jsonb(public.${ident(fn)}(${list})) r`, [], !['dashboard', 'finance_totals', 'collection_totals', 'org_plan', 'platform_overview'].includes(fn)))[0]
    },
    async uploadPhoto(path, file) {
      const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(file) })
      await (await db).query('insert into demo.files values ($1, $2) on conflict (path) do update set data = excluded.data', [path, data]); await save()
    },
    async photoUrl(path) { return (await (await db).query<{ data: string }>('select data from demo.files where path = $1', [path])).rows[0]?.data ?? null },
    async session() {
      const id = user(); if (!id) return null
      const u = (await (await db).query<any>('select id, email from auth.users where id::text = $1', [id])).rows[0]
      return u ? { userId: u.id, email: u.email } : null
    },
    onSession(cb) { listeners.add(cb); return () => { listeners.delete(cb) } },
    async signIn(email) {
      const u = (await (await db).query<any>('select id from auth.users where lower(email) = lower($1)', [email.trim()])).rows[0]
      if (!u) throw new AppError('bad_login')
      setUser(u.id)
    },
    async signUp(email, _password, full_name, language) {
      try {
        const u = (await (await db).query<any>('insert into auth.users (email, raw_user_meta_data) values (lower($1), $2) returning id', [email.trim(), JSON.stringify({ full_name, language })])).rows[0]
        await save(); setUser(u.id); return true
      } catch (e) { const x = toAppError(e); throw x.code === 'duplicate' ? new AppError('email_taken') : x }
    },
    async signOut() { setUser(null) },
    async requestPasswordReset() { throw new AppError('demo_no_email') },
    async setPassword() { throw new AppError('demo_no_password') },
    async demoAccounts() { return (await (await db).query<any>('select id, email, full_name from public.profiles order by created_at, id')).rows },
    async demoReset() {
      const pg = await db; store.set(USER_KEY, null)
      await pg.close()
      try { await new Promise<void>(done => { const r = indexedDB.deleteDatabase('/pglite/' + NAME); r.onsuccess = r.onerror = r.onblocked = () => done() }) } catch { /* nothing was stored */ }
      location.hash = '#/'; location.reload()
    },
  }
  return self
}
