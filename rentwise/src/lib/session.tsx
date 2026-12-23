import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { db, type Lang, type Membership, type Organisation, type Profile, type Plan, AppError } from './db'
import { formatters, guessLang, languages, translate, type Fmt, type Key, type T } from './i18n'

export interface Workspace { key: string; org: Organisation | null; member: Membership | null }
export interface OrgPlan { plan: Plan; subscription: { plan_id: string; status: string; trial_ends_at: string | null; current_period_end: string | null; requested_plan: string | null } | null; buildings: number; managers: number }
interface Ctx {
  state: 'loading' | 'signed-out' | 'ready' | 'error'
  profile: Profile | null; workspaces: Workspace[]; current: Workspace | null; plan: OrgPlan | null
  lang: Lang; setLang(l: Lang): void; t: T; f: Fmt
  open(key: string): void; reload(): Promise<void>
}
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)
/** For pages inside an organisation: these are always present there. */
export function useOrg() {
  const a = useApp()
  return { ...a, org: a.current!.org!, member: a.current!.member!, role: a.current!.member!.role, isAdmin: a.current!.member!.is_admin, has: (f: string) => !!a.plan?.plan.features.includes(f) }
}
export const errorText = (t: T, e: unknown) => { const k = `e_${(e as AppError)?.code ?? 'unknown'}` as Key; try { return t(k) } catch { return t('e_unknown') } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage blocked */ } }
const load = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [lang, setLangState] = useState<Lang>(guessLang)
  const [s, set] = useState<Pick<Ctx, 'state' | 'profile' | 'workspaces' | 'plan'> & { key: string | null }>({ state: 'loading', profile: null, workspaces: [], plan: null, key: null })

  const read = useCallback(async (wanted?: string) => {
    try {
      const ses = await db.session()
      if (!ses) { qc.clear(); return set({ state: 'signed-out', profile: null, workspaces: [], plan: null, key: null }) }
      const [profile] = await db.list('profiles', { eq: { id: ses.userId } })
      if (!profile) { await db.signOut(); return set({ state: 'signed-out', profile: null, workspaces: [], plan: null, key: null }) }
      const [members, orgs] = await Promise.all([db.list('memberships', { eq: { user_id: ses.userId } }), db.list('organisations', { order: 'name' })])
      const workspaces: Workspace[] = members.flatMap(m => { const org = orgs.find(o => o.id === m.org_id); return org ? [{ key: m.id, org, member: m }] : [] })
      if (profile.is_super_admin && profile.status === 'active') workspaces.push({ key: 'platform', org: null, member: null })
      const key = (workspaces.find(w => w.key === (wanted ?? load('rentwise-ws'))) ?? workspaces[0])?.key ?? null
      const org = workspaces.find(w => w.key === key)?.org
      const plan = org && org.status === 'active' ? await db.rpc<OrgPlan>('org_plan', { p_org: org.id }) : null
      setLangState(profile.language); save('rentwise-lang', profile.language)
      set({ state: 'ready', profile, workspaces, plan, key })
    } catch (e) { console.error(e); set(x => ({ ...x, state: x.state === 'ready' ? 'ready' : 'error' })) }
  }, [qc])
  useEffect(() => { void read(); return db.onSession(() => { qc.clear(); void read() }) }, [read, qc])
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr' }, [lang])

  const value = useMemo<Ctx>(() => {
    const current = s.workspaces.find(w => w.key === s.key) ?? null
    return {
      ...s, current, lang, t: (k, v) => translate(lang, k, v), f: formatters(lang, current?.org),
      setLang(l) { if (!(l in languages)) return; setLangState(l); save('rentwise-lang', l); if (s.profile) void db.update('profiles', s.profile.id, { language: l }).then(() => set(x => x.profile ? { ...x, profile: { ...x.profile, language: l } } : x)).catch(() => {}) },
      open(key) { save('rentwise-ws', key); qc.clear(); location.hash = '#/'; void read(key) },
      reload: () => read(s.key ?? undefined),
    }
  }, [s, lang, qc, read])
  return <C.Provider value={value}>{children}</C.Provider>
}
