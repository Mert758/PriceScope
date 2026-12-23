import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { BarChart3, Bell, Building2, CreditCard, FileText, Home, LogOut, Megaphone, Menu, MessageSquare, Settings, Sparkles, Users, Wallet, Wrench, X, Zap, Layers, Moon, Sun, Orbit, Gavel, PanelLeftClose, PanelLeftOpen, Radar, type LucideIcon } from 'lucide-react'
import { db, isDemo } from '../lib/db'
import { useApp, type Workspace } from '../lib/session'
import { useList } from '../lib/hooks'
import { setTheme, useTheme } from '../lib/theme'
import { languages, type Key, type T } from '../lib/i18n'
import type { Lang } from '../lib/db'
import { ask, cx } from './ui'

type Item = [path: string, label: Key, icon: LucideIcon]
export function navFor(w: Workspace): Item[] {
  if (!w.org) return [['/', 'dashboard', Home], ['/platform/organisations', 'organisations', Building2], ['/platform/users', 'users', Users], ['/platform/plans', 'plans', Layers], ['/platform/log', 'audit_log', FileText], ['/settings', 'settings', Settings]]
  const m = w.member!
  if (m.role === 'manager') return [['/', 'dashboard', Home], ['/buildings', 'buildings', Building2], ['/finance', 'finance', Wallet], ['/people', 'people', Users], ['/maintenance', 'maintenance', Wrench], ['/announcements', 'announcements', Megaphone], ['/messages', 'messages', MessageSquare], ['/reports', 'reports', BarChart3],
    ...(m.is_admin ? [['/automations', 'automations', Zap] as Item] : []), ['/assistant', 'assistant', Sparkles], ['/settings', 'settings', Settings]]
  if (m.role === 'owner') return [['/', 'dashboard', Home], ['/buildings', 'my_apartments', Building2], ['/statements', 'statements', FileText], ['/maintenance', 'maintenance', Wrench], ['/announcements', 'announcements', Megaphone], ['/messages', 'messages', MessageSquare], ['/settings', 'settings', Settings]]
  return [['/', 'dashboard', Home], ['/payments', 'my_payments', CreditCard], ['/maintenance', 'maintenance', Wrench], ['/announcements', 'announcements', Megaphone], ['/building', 'my_building', Building2], ['/messages', 'messages', MessageSquare], ['/settings', 'settings', Settings]]
}
export const Logo = ({ light }: { light?: boolean }) => <span className="flex items-center gap-2.5"><svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="7" fill={light ? '#fff' : '#14233c'} /><g fill={light ? '#2a9168' : '#8fb8a4'}><rect x="8" y="7" width="6" height="7" rx="1" /><rect x="18" y="17" width="6" height="8" rx="1" /></g><g fill={light ? '#14233c' : '#fff'}><rect x="18" y="7" width="6" height="7" rx="1" /><rect x="8" y="17" width="6" height="8" rx="1" /></g></svg><b className="text-[17px] tracking-[.02em]">RENTWISE</b></span>
export const roleName = (t: T, w: Workspace) => !w.org ? t('r_super') : w.member!.role === 'manager' ? t(w.member!.is_admin ? 'r_admin' : 'r_manager_limited') : t(w.member!.role === 'owner' ? 'r_owner' : 'r_resident')
export function LangPick({ dark }: { dark?: boolean }) {
  const { lang, setLang, t } = useApp()
  return <select aria-label={t('language')} value={lang} onChange={e => setLang(e.target.value as Lang)} className={cx('min-h-9 rounded-lg border px-2 text-[14px]', dark ? 'border-white/20 bg-navy-2 text-white' : 'border-control bg-surface')}>{Object.entries(languages).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
}

export function ThemeButton() {
  const { t } = useApp(), dark = useTheme() === 'dark', label = t(dark ? 'theme_light' : 'theme_dark')
  return <button type="button" title={label} aria-label={label} onClick={() => setTheme(dark ? 'light' : 'dark')} className="grid size-10 place-items-center rounded-lg border border-line bg-surface hover:border-control">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
}
/** Dark mode's status line: real connection state and the organisation's local time. */
function SystemStatus() {
  const { t, lang, current } = useApp(), qc = useQueryClient(), [now, setNow] = useState(() => new Date())
  const online = useSyncExternalStore(f => { addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f) } }, () => navigator.onLine)
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i) }, [])
  const failed = qc.getQueryCache().getAll().some(q => q.state.status === 'error' && q.getObserversCount() > 0), k: Key = !online && !isDemo ? 'sys_offline' : failed ? 'sys_problem' : 'sys_online'
  return <div className="hud flex min-w-0 items-center gap-x-5 text-[14px] text-muted"><span className="hidden items-center gap-2 sm:flex"><i className={cx('size-2 rounded-full', k === 'sys_online' ? 'bg-green shadow-[0_0_8px_#39e6a0]' : 'bg-amber')} />{t(k)}</span>{isDemo && current?.member?.role === 'manager' && <span className="hidden xl:inline">{t('sys_ai_off')}</span>}
    <time dir="ltr" className="text-[16px] text-ink">{new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: current?.org?.timezone }).format(now)}</time></div>
}

export function DemoBar() {
  const { t } = useApp()
  if (!isDemo) return null
  return <div className="no-print flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 bg-amber-soft px-4 py-1.5 text-center text-[13.5px] font-medium text-amber"><span>{t('demo_bar')}</span>
    <button className="underline underline-offset-2" onClick={async () => { if (await ask(t, t('demo_reset_confirm'), t('demo_reset'))) await db.demoReset!() }}>{t('demo_reset')}</button></div>
}

const readSlim = () => { try { return localStorage.getItem('rentwise-slim') === '1' } catch { return false } }
export function Layout({ children }: { children: ReactNode }) {
  const dark = useTheme() === 'dark', go = useNavigate(), [slimWanted, setSlim] = useState(readSlim), slim = dark && slimWanted
  useEffect(() => { if (!dark) return; const f = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go('/'); setTimeout(() => document.getElementById('command')?.focus(), 350) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [dark, go])
  const { t, current, workspaces, open, profile } = useApp(), [menu, setMenu] = useState(false), loc = useLocation()
  const unread = (useList('notifications', { eq: { read_at: null } }, { refresh: 45_000 }).data ?? []).filter(n => !n.org_id || !current?.org || n.org_id === current.org.id).length
  const base = navFor(current!), items: Item[] = dark && current?.member?.role === 'manager' ? [['/', 'command_center', Orbit], ['/departments', 'departments', Radar], ['/decisions', 'decisions', Gavel], ...base.slice(1)] : base, wide = dark && ['/', '/departments'].includes(loc.pathname)
  const nav = (slim: boolean) => <>
    <div className={cx('flex items-center justify-between pt-5 pb-4 text-white', slim ? 'px-4.5 [&_b]:hidden' : 'px-5')}><Logo light /><button className="grid size-9 place-items-center lg:hidden" aria-label={t('close')} onClick={() => setMenu(false)}><X size={20} /></button></div>
    <div className={cx('px-3 pb-3', slim && 'hidden')}>{workspaces.length > 1
      ? <select aria-label={t('organisation')} className="w-full rounded-lg border border-white/20 bg-navy-2 px-2.5 py-2 text-[14.5px] text-white" value={current!.key} onChange={e => open(e.target.value)}>{workspaces.map(w => <option key={w.key} value={w.key}>{(w.org?.name ?? t('platform')) + ' (' + roleName(t, w) + ')'}</option>)}</select>
      : <div className="px-2 text-[14.5px] leading-snug text-white">{current!.org?.name ?? t('platform')}</div>}</div>
    <nav className="flex-1 overflow-y-auto px-3" aria-label={t('menu')}>{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenu(false)} title={slim ? t(label) : undefined}
      className={({ isActive }) => cx('mb-0.5 flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium', slim && 'justify-center', isActive || (to === '/buildings' && loc.pathname.startsWith('/apartments')) ? 'bg-white/14 text-white' : 'text-[#bcc9da] hover:bg-white/7 hover:text-white')}><Icon size={18} aria-hidden className="shrink-0" /><span className={slim ? 'sr-only' : undefined}>{t(label)}</span></NavLink>)}</nav>
    <div className="border-t border-white/12 p-3 text-[14px] text-[#bcc9da]">{dark && <button className="mb-1 hidden min-h-9 w-full items-center gap-3 rounded-lg px-3 hover:bg-white/7 hover:text-white lg:flex" aria-label={t(slim ? 'nav_expand' : 'nav_collapse')} onClick={() => { setSlim(!slim); try { localStorage.setItem('rentwise-slim', slim ? '0' : '1') } catch { /* storage blocked */ } }}>{slim ? <PanelLeftOpen size={17} className="rtl:-scale-x-100" /> : <><PanelLeftClose size={17} className="rtl:-scale-x-100" />{t('nav_collapse')}</>}</button>}<div className={cx('px-2 pb-2', slim && 'hidden')}><div className="truncate font-semibold text-white">{profile!.full_name || profile!.email}</div><div className="truncate">{roleName(t, current!)}</div></div>
      <button className="flex min-h-9 w-full items-center gap-3 rounded-lg px-3 hover:bg-white/7 hover:text-white" onClick={() => { location.hash = '#/'; void db.signOut() }}><LogOut size={17} aria-hidden className="shrink-0" /><span className={slim ? 'sr-only' : undefined}>{t('sign_out')}</span></button></div>
  </>
  return <div className={cx('min-h-dvh print:ps-0', slim ? 'lg:ps-18' : 'lg:ps-64')}>
    <aside className={'no-print fixed inset-y-0 start-0 z-30 hidden flex-col bg-navy lg:flex' + (slim ? ' w-18' : ' w-64') + (dark ? ' border-e border-line' : '')}>{nav(slim)}</aside>
    {menu && <div className="no-print fixed inset-0 z-40 lg:hidden"><button aria-label={t('close')} className="absolute inset-0 bg-navy/50" onClick={() => setMenu(false)} /><aside className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col bg-navy">{nav(false)}</aside></div>}
    <DemoBar />
    <div className="no-print flex items-center gap-2 px-4 py-3 sm:px-7">
      <button className="grid size-10 place-items-center rounded-lg border border-line bg-surface lg:hidden" aria-label={t('menu')} onClick={() => setMenu(true)}><Menu size={19} /></button>
      <span className="lg:hidden"><Logo /></span>{dark && <span className="max-lg:hidden"><SystemStatus /></span>}<span className="flex-1" /><span className="hidden sm:block"><LangPick /></span><ThemeButton />
      <NavLink to="/notifications" className="relative grid size-10 place-items-center rounded-lg border border-line bg-surface" aria-label={`${t('notifications')}${unread ? `: ${unread}` : ''}`}><Bell size={18} />{unread > 0 && <span className="absolute -end-1.5 -top-1.5 min-w-5 rounded-full bg-red px-1 text-center text-[12px] leading-5 font-bold text-white">{unread > 99 ? '99+' : unread}</span>}</NavLink>
    </div>
    <main className={cx('mx-auto px-4', wide ? 'max-w-[1760px]' : 'max-w-[1240px]')+' pt-1 pb-16 sm:px-7'}>{children}</main>
  </div>
}
