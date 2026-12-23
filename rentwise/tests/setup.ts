import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
export const users = Object.fromEntries(['manager', 'owner', 'resident', 'platform', 'limited', 'other'].map((n, i) => [n, `00000000-0000-4000-8000-00000000000${i + 1}`])) as Record<string, string>
export const ORG = '10000000-0000-4000-8000-000000000001', ORG2 = '10000000-0000-4000-8000-000000000002'
export const LINDEN = '20000000-0000-4000-8000-000000000001', HARBOUR = '20000000-0000-4000-8000-000000000002', CEDAR = '20000000-0000-4000-8000-000000000009'

export async function createDb() {
  const pg = await PGlite.create({ relaxedDurability: true })
  await pg.exec(read('../src/lib/db/demo-auth.sql'))
  for (const f of ['100_schema', '200_security', '300_logic']) await pg.exec(read(`../supabase/migrations/20261223000${f}.sql`))
  await pg.exec(read('../src/lib/db/demo-seed.sql'))
  /** Runs SQL as a signed-in user, exactly as PostgREST would: role "authenticated" plus the user's id. */
  const as = <T = any>(user: string | null, sql: string, params: unknown[] = []) => pg.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
    return (await tx.query<T>(sql, params)).rows
  })
  const count = async (user: string, from: string) => Number((await as(user, `select count(*) c from ${from}`))[0].c)
  return { pg, as, count, root: async (sql: string, p: unknown[] = []) => (await pg.query<any>(sql, p)).rows }
}
