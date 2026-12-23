import { createClient } from '@supabase/supabase-js'
import { AppError, toAppError, type Backend, type Table } from './types'

export function supabaseBackend(url: string, key: string): Backend {
  const sb = createClient(url, key, { auth: { flowType: 'pkce' } })
  const ok = <T>(r: { data: T | null; error: unknown }): NonNullable<T> => { if (r.error) throw toAppError(r.error); return r.data as NonNullable<T> }
  const appUrl = () => location.origin + location.pathname
  const photos = () => sb.storage.from('photos')
  const signed = new Map<string, { url: string; until: number }>()
  return {
    demo: false,
    async list(table, q = {}) {
      // The API returns at most 1000 rows per call, so keep reading until a page comes back short.
      const page = 1000, out: any[] = []
      for (let from = 0; ; from += page) {
        const want = Math.min(page, (q.limit ?? Infinity) - from)
        let s = sb.from(table as string).select('*')
        for (const [k, v] of Object.entries(q.eq ?? {})) s = v === null ? s.is(k, null) : s.eq(k, v as any)
        for (const [k, v] of Object.entries(q.in ?? {})) s = s.in(k, v as any[])
        for (const [k, v] of Object.entries(q.gte ?? {})) s = s.gte(k, v as any)
        for (const [k, v] of Object.entries(q.lte ?? {})) s = s.lte(k, v as any)
        if (q.order) s = s.order(q.order, { ascending: !q.desc })
        s = s.order(table === 'manager_buildings' ? 'building_id' : 'id')   // makes paging stable
        const rows = ok(await s.range(from, from + want - 1)) as any[]
        out.push(...rows)
        if (rows.length < page || out.length >= (q.limit ?? Infinity)) return out
      }
    },
    async insert(table, row) { return ok(await sb.from(table as string).insert(row).select().single()) as any },
    async update(table, id, patch, key = 'id') {
      const rows = ok(await sb.from(table as string).update(patch).eq(key, id).select()) as any[]
      if (!rows.length) throw new AppError('not_allowed')
      return rows[0]
    },
    async remove(table: Table, id) { if (!(ok(await sb.from(table as string).delete().eq('id', id).select()) as any[]).length) throw new AppError('not_allowed') },
    async rpc(fn, args) { return ok(await sb.rpc(fn, args)) as any },
    async uploadPhoto(path, file) { ok(await photos().upload(path, file, { contentType: file.type })) },
    async photoUrl(path) {
      const hit = signed.get(path)
      if (hit && hit.until > Date.now()) return hit.url
      const { data } = await photos().createSignedUrl(path, 3600)
      if (data) signed.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60_000 })
      return data?.signedUrl ?? null
    },
    async session() {
      const { data } = await sb.auth.getSession()
      return data.session ? { userId: data.session.user.id, email: data.session.user.email ?? '' } : null
    },
    onSession(cb) { const { data } = sb.auth.onAuthStateChange(e => { if (e !== 'TOKEN_REFRESHED' && e !== 'INITIAL_SESSION') setTimeout(cb) }); return () => data.subscription.unsubscribe() },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password }) as { data: unknown; error: unknown }) },
    async signUp(email, password, full_name, language) {
      const invite = location.hash.match(/^#\/invite\/(\w+)/)?.[1]    // kept, so the confirmation e-mail leads back to the invitation
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { full_name, language }, emailRedirectTo: appUrl() + (invite ? '?invite=' + invite : '') } }))
      return !!d.session
    },
    async signOut() { signed.clear(); await sb.auth.signOut({ scope: 'local' }) },
    async requestPasswordReset(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() + '?reset=1' })) },
    async setPassword(password) { ok(await sb.auth.updateUser({ password }) as { data: unknown; error: unknown }) },
    async askAI(orgId, language, messages) {
      const { data, error } = await sb.functions.invoke('assistant', { body: { orgId, language, messages } })
      if (error) {
        const body = await (error as any).context?.json?.().catch(() => null)
        throw new AppError(['ai_not_configured', 'ai_limit', 'ai_declined', 'plan_feature', 'not_allowed'].includes(body?.code) ? body.code : 'ai_failed')
      }
      return data
    },
  }
}
