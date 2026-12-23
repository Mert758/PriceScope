import { lazy, Suspense, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { db, isDemo } from './lib/db'
import { errorText, useApp } from './lib/session'
import { useTheme } from './lib/theme'
import { Layout } from './components/Layout'
import { Button, Empty, Loading, toast } from './components/ui'
import { Auth, Centered, NewPassword, Onboarding } from './pages/Auth'
import { Dashboard } from './pages/Dashboard'
import { ApartmentPage, BuildingPage, Buildings } from './pages/Property'
import { Finance } from './pages/Finance'
import { People, ResidentPage } from './pages/People'
import { Maintenance, RequestPage } from './pages/Maintenance'
import { Announcements, Messages, Notifications } from './pages/Communication'
import { Assistant, Automations } from './pages/Automation'
import { MyBuilding, MyPayments, Statements } from './pages/Portal'
import { Settings } from './pages/Settings'
import { PlatformHome, PlatformLog, PlatformOrgs, PlatformPlans, PlatformUsers } from './pages/Platform'
// The dark-mode control room is downloaded only when it is used.
const Command = lazy(() => import('./pages/Command').then(m => ({ default: m.CommandCenter }))), Departments = lazy(() => import('./pages/Command').then(m => ({ default: m.Departments }))), Decisions = lazy(() => import('./pages/Command').then(m => ({ default: m.Decisions }))), Hero = lazy(() => import('./pages/Command').then(m => ({ default: m.Hero })))
const Reports = lazy(() => import('./pages/Reports').then(m => ({ default: m.Reports })))

export function App() {
  const { state, t } = useApp()
  if (state === 'loading') return <div className="grid min-h-dvh place-items-center text-muted" role="status">{t(isDemo ? 'demo_starting' : 'loading')}</div>
  if (state === 'error') return <Empty action={<Button onClick={() => location.reload()}>{t('retry')}</Button>}>{t('e_offline')}</Empty>
  return <HashRouter><Gate /></HashRouter>
}
function Gate() {
  const { state, profile, current, t, open } = useApp(), dark = useTheme() === 'dark', loc = useLocation(), nav = useNavigate()
  const query = new URLSearchParams(location.search), [reset, setReset] = useState(query.has('reset'))
  const token = loc.pathname.match(/^\/invite\/(\w+)$/)?.[1] ?? (loc.pathname === '/' ? query.get('invite') : null)
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  const clean = () => history.replaceState(null, '', location.pathname + '#/')
  if (state === 'signed-out') return <Auth invited={!!token} />
  if (reset) return <NewPassword done={() => { clean(); setReset(false) }} />
  if (profile!.status !== 'active') return <Centered><p>{t('suspended')}</p></Centered>
  if (token) return <Centered title={t('accept_invite')}><p className="mb-6 text-muted">{profile!.email}</p><div className="flex gap-2"><Button onClick={() => { clean(); nav('/') }}>{t('cancel')}</Button>
    <Button kind="primary" onClick={async () => { try { await db.rpc('accept_invitation', { p_token: token }); clean(); nav('/'); open('') } catch (e) { toast(errorText(t, e), 'error') } }}>{t('accept_invite')}</Button></div></Centered>
  if (!current) return <Onboarding />
  if (current.org?.status === 'suspended') return <Layout><Empty>{t('org_suspended')}</Empty></Layout>
  const role = current.member?.role ?? 'platform'
  return <Layout><Suspense fallback={<Loading />}><Routes>
    {role === 'platform' && <><Route path="/" element={<PlatformHome />} /><Route path="/platform/organisations" element={<PlatformOrgs />} /><Route path="/platform/users" element={<PlatformUsers />} /><Route path="/platform/plans" element={<PlatformPlans />} /><Route path="/platform/log" element={<PlatformLog />} /></>}
    {role !== 'platform' && <><Route path="/" element={dark && role === 'manager' ? <Command /> : dark ? <><Hero /><Dashboard /></> : <Dashboard />} /><Route path="/maintenance" element={<Maintenance />} /><Route path="/maintenance/:id" element={<RequestPage />} /><Route path="/announcements" element={<Announcements />} /><Route path="/messages/:id?" element={<Messages />} /></>}
    {(role === 'manager' || role === 'owner') && <><Route path="/buildings" element={<Buildings />} /><Route path="/apartments/:id" element={<ApartmentPage />} /></>}
    {role === 'manager' && <><Route path="/departments" element={<Departments />} /><Route path="/decisions" element={<Decisions />} /><Route path="/buildings/:id" element={<BuildingPage />} /><Route path="/finance/:tab?" element={<Finance />} /><Route path="/people/:tab?" element={<People />} /><Route path="/residents/:id" element={<ResidentPage />} /><Route path="/reports" element={<Reports />} /><Route path="/automations" element={<Automations />} /><Route path="/assistant" element={<Assistant />} /></>}
    {role === 'owner' && <Route path="/statements" element={<Statements />} />}
    {role === 'resident' && <><Route path="/payments" element={<MyPayments />} /><Route path="/building" element={<MyBuilding />} /></>}
    <Route path="/notifications" element={<Notifications />} /><Route path="/settings/:tab?" element={<Settings />} /><Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></Layout>
}
