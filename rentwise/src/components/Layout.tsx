import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import { BarChart3, Bell, Building2, CreditCard, FileText, Home, LogOut, Megaphone, Menu, MessageSquare, Settings, Sparkles, Users, Wallet, Wrench, X, Zap, Layers, type LucideIcon } from 'lucide-react'
import { db, isDemo } from '../lib/db'
import { useApp, type Workspace } from '../lib/session'
import { useList } from '../lib/hooks'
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
  return <select aria-label={t('language')} value={lang} onChange={e => setLang(e.target.value as Lang)} className={cx('min-h-9 rounded-lg border px-2 text-[14px]', dark ? 'border-white/20 bg-navy-2 text-white' : 'border-[#c6cfd9] bg-white')}>{Object.entries(languages).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
}

export function DemoBar() {
  const { t } = useApp()
  if (!isDemo) return null
  return <div className="no-print flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 bg-[#f7e3b5] px-4 py-1.5 text-center text-[13.5px] font-medium text-[#573a06]"><span>{t('demo_bar')}</span>
    <button className="underline underline-offset-2" onClick={async () => { if (await ask(t, t('demo_reset_confirm'), t('demo_reset'))) await db.demoReset!() }}>{t('demo_reset')}</button></div>
}

export function Layout({ children }: { children: ReactNode }) {
  const { t, current, workspaces, open, profile } = useApp(), [menu, setMenu] = useState(false), loc = useLocation()
  const unread = (useList('notifications', { eq: { read_at: null } }, { refresh: 45_000 }).data ?? []).filter(n => !n.org_id || !current?.org || n.org_id === current.org.id).length
  const items = navFor(current!)
  const nav = <>
    <div className="flex items-center justify-between px-5 pt-5 pb-4 text-white"><Logo light /><button className="grid size-9 place-items-center lg:hidden" aria-label={t('close')} onClick={() => setMenu(false)}><X size={20} /></button></div>
    <div className="px-3 pb-3">{workspaces.length > 1
      ? <select aria-label={t('organisation')} className="w-full rounded-lg border border-white/20 bg-navy-2 px-2.5 py-2 text-[14.5px] text-white" value={current!.key} onChange={e => open(e.target.value)}>{workspaces.map(w => <option key={w.key} value={w.key}>{(w.org?.name ?? t('platform')) + ' (' + roleName(t, w) + ')'}</option>)}</select>
      : <div className="px-2 text-[14.5px] leading-snug text-white">{current!.org?.name ?? t('platform')}</div>}</div>
    <nav className="flex-1 overflow-y-auto px-3" aria-label={t('menu')}>{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenu(false)}
      className={({ isActive }) => cx('mb-0.5 flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium', isActive || (to === '/buildings' && loc.pathname.startsWith('/apartments')) ? 'bg-white/14 text-white' : 'text-[#bcc9da] hover:bg-white/7 hover:text-white')}><Icon size={18} aria-hidden />{t(label)}</NavLink>)}</nav>
    <div className="border-t border-white/12 p-3 text-[14px] text-[#bcc9da]"><div className="px-2 pb-2"><div className="truncate font-semibold text-white">{profile!.full_name || profile!.email}</div><div className="truncate">{roleName(t, current!)}</div></div>
      <button className="flex min-h-9 w-full items-center gap-3 rounded-lg px-3 hover:bg-white/7 hover:text-white" onClick={() => { location.hash = '#/'; void db.signOut() }}><LogOut size={17} aria-hidden />{t('sign_out')}</button></div>
  </>
  return <div className="min-h-dvh lg:ps-64 print:ps-0">
    <aside className="no-print fixed inset-y-0 start-0 z-30 hidden w-64 flex-col bg-navy lg:flex">{nav}</aside>
    {menu && <div className="no-print fixed inset-0 z-40 lg:hidden"><button aria-label={t('close')} className="absolute inset-0 bg-navy/50" onClick={() => setMenu(false)} /><aside className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col bg-navy">{nav}</aside></div>}
    <DemoBar />
    <div className="no-print flex items-center gap-2 px-4 py-3 sm:px-7">
      <button className="grid size-10 place-items-center rounded-lg border border-line bg-white lg:hidden" aria-label={t('menu')} onClick={() => setMenu(true)}><Menu size={19} /></button>
      <span className="lg:hidden"><Logo /></span><span className="flex-1" /><span className="hidden sm:block"><LangPick /></span>
      <NavLink to="/notifications" className="relative grid size-10 place-items-center rounded-lg border border-line bg-white" aria-label={`${t('notifications')}${unread ? `: ${unread}` : ''}`}><Bell size={18} />{unread > 0 && <span className="absolute -end-1.5 -top-1.5 min-w-5 rounded-full bg-red px-1 text-center text-[12px] leading-5 font-bold text-white">{unread > 99 ? '99+' : unread}</span>}</NavLink>
    </div>
    <main className="mx-auto max-w-[1240px] px-4 pt-1 pb-16 sm:px-7">{children}</main>
  </div>
}
