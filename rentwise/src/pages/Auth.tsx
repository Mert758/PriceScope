import { useEffect, useState } from 'react'
import { db, isDemo } from '../lib/db'
import { errorText, useApp } from '../lib/session'
import { DemoBar, LangPick, Logo, ThemeButton } from '../components/Layout'
import { FormBody } from '../components/Form'
import { Note, toast } from '../components/ui'
import type { Key } from '../lib/i18n'

const demoRoles: Record<string, Key> = { 'manager@demo.example': 'r_manager', 'building.manager@demo.example': 'r_manager_limited', 'owner@demo.example': 'r_owner', 'resident@demo.example': 'r_resident', 'platform@demo.example': 'r_super', 'association@demo.example': 'r_admin' }
/** The sign-in picture: a street of buildings whose windows are apartments. */
function Street() {
  const houses = [[4, 3], [7, 3], [5, 4], [8, 2], [3, 3]]
  return <div aria-hidden className="flex items-end gap-3 self-stretch px-8 xl:px-12">{houses.map(([floors, units], h) => <div key={h} className="flex-1 rounded-t-md bg-navy-2 px-2.5 pt-3"><div className="grid gap-2 pb-3" style={{ gridTemplateColumns: `repeat(${units},1fr)` }}>
    {Array.from({ length: floors * units }, (_, i) => <i key={i} className={'h-6 rounded-[3px] ' + ((i * 7 + h * 5) % 6 === 0 ? 'bg-[#33486a]' : (i * 5 + h) % 11 === 0 ? 'bg-[#7fa6d6]' : 'bg-[#a8cbb9]')} />)}</div><div className="mx-auto h-7 w-5 rounded-t-[3px] bg-[#0d1a2e]" /></div>)}</div>
}

export function Auth({ invited }: { invited: boolean }) {
  const { t, lang } = useApp(), [mode, setMode] = useState<'in' | 'up' | 'forgot'>(isDemo && invited ? 'up' : 'in'), [info, setInfo] = useState('')
  const [accounts, setAccounts] = useState<{ id: string; email: string; full_name: string }[] | null>(null)
  useEffect(() => { if (isDemo) db.demoAccounts!().then(setAccounts, e => toast(errorText(t, e), 'error')) }, [])
  const run = async (fn: () => Promise<unknown>) => { try { await fn() } catch (e) { toast(errorText(t, e), 'error') } }
  const email = { name: 'email', label: t('email'), type: 'email' as const, required: true }, name = { name: 'name', label: t('full_name'), required: true, maxLength: 120 }
  return <div className="flex min-h-dvh flex-col"><DemoBar /><div className="grid flex-1 lg:grid-cols-[1.1fr_1fr]">
    <div className="hidden flex-col justify-between bg-navy pt-10 text-white lg:flex"><div className="px-8 xl:px-12"><Logo light /><p className="mt-14 max-w-[20ch] text-[38px] leading-[1.15] font-semibold tracking-[-.02em] text-balance">{t('sign_in_title')}</p></div><Street /></div>
    <div className="flex flex-col bg-surface px-5 py-6 sm:px-10"><div className="flex items-center justify-between lg:justify-end"><span className="lg:hidden"><Logo /></span><span className="flex gap-2"><LangPick /><ThemeButton /></span></div>
      <div className="m-auto w-full max-w-sm py-8">
        {invited && <div className="mb-6"><Note>{t('invite_signin')}</Note></div>}
        {isDemo && mode === 'in' ? <>
          <h1 className="mb-4">{t('demo_choose')}</h1>
          {!accounts ? <p role="status" className="text-muted">{t('demo_starting')}</p> : <ul className="grid gap-2">{accounts.map(a => <li key={a.id}><button onClick={() => run(() => db.signIn(a.email, ''))} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-line px-4 py-2 text-start hover:border-action hover:bg-ground"><span><b className="block font-semibold">{demoRoles[a.email] ? t(demoRoles[a.email]) : a.full_name}</b><span className="text-[14px] text-muted">{demoRoles[a.email] ? a.full_name : a.email}</span></span></button></li>)}</ul>}
          {accounts && <button className="link mt-5" onClick={() => setMode('up')}>{t('demo_own')}</button>}
        </> : mode === 'in' ? <>
          <h1 className="mb-5">{t('sign_in')}</h1>
          {info && <div className="mb-5"><Note>{info}</Note></div>}
          <SignIn run={run} />
          <div className="mt-6 grid justify-items-start gap-2"><button className="link" onClick={() => setMode('up')}>{t('no_account')}</button><button className="link" onClick={() => { setInfo(''); setMode('forgot') }}>{t('forgot')}</button></div>
        </> : mode === 'up' ? <>
          <h1 className="mb-2">{t(isDemo ? 'demo_own' : 'sign_up')}</h1>{isDemo && <p className="mb-5 text-muted">{t('demo_own_hint')}</p>}<div className="mt-5" />
          <FormBody key="up" fields={[name, email, ...(isDemo ? [] : [{ name: 'password', label: t('password'), type: 'password' as const, required: true, minLength: 8 }])]} submit={t('sign_up')}
            onSubmit={v => run(async () => { if (!(await db.signUp(v.email, v.password ?? '', v.name, lang))) { setInfo(t('confirm_email')); setMode('in') } })} />
          <button className="link mt-6" onClick={() => setMode('in')}>{t(isDemo ? 'back' : 'have_account')}</button>
        </> : <>
          <h1 className="mb-5">{t('forgot')}</h1>
          <FormBody key="forgot" fields={[email]} submit={t('send_reset')} onSubmit={v => run(async () => { await db.requestPasswordReset(v.email); setInfo(t('reset_requested')); setMode('in') })} />
          <button className="link mt-6" onClick={() => setMode('in')}>{t('back')}</button></>}
      </div></div></div></div>
}
function SignIn({ run }: { run: (f: () => Promise<unknown>) => Promise<void> }) {
  const { t } = useApp(), [busy, setBusy] = useState(false)
  return <form className="grid gap-4" onSubmit={async e => { e.preventDefault(); const d = new FormData(e.currentTarget); setBusy(true); await run(() => db.signIn(String(d.get('email')), String(d.get('password')))); setBusy(false) }}>
    <label className="grid gap-1 text-[14px] font-semibold">{t('email')}<input name="email" type="email" required autoComplete="email" className="input text-[15px] font-normal" /></label>
    <label className="grid gap-1 text-[14px] font-semibold">{t('password')}<input name="password" type="password" required autoComplete="current-password" className="input text-[15px] font-normal" /></label>
    <button disabled={busy} className="min-h-11 rounded-lg bg-action font-semibold text-onaction hover:bg-action-2 disabled:opacity-55">{t('sign_in')}</button></form>
}
export function NewPassword({ done }: { done: () => void }) {
  const { t } = useApp()
  return <Centered title={t('new_password')}><FormBody fields={[{ name: 'password', label: t('new_password'), type: 'password', required: true, minLength: 8 }]} submit={t('change_password')} onSubmit={async v => { try { await db.setPassword(v.password); toast(t('saved')); done() } catch (e) { toast(errorText(t, e), 'error') } }} /></Centered>
}
export function Centered({ title, children }: { title?: string; children: React.ReactNode }) {
  const { t, profile } = useApp()
  return <div className="flex min-h-dvh flex-col"><DemoBar /><div className="flex items-center justify-between px-5 py-4"><Logo /><span className="flex items-center gap-3"><LangPick />{profile && <button className="link" onClick={() => db.signOut()}>{t('sign_out')}</button>}</span></div>
    <div className="m-auto w-full max-w-lg px-4 pb-20"><div className="panel p-6 sm:p-8">{title && <h1 className="mb-3">{title}</h1>}{children}</div></div></div>
}
const zones = () => (Intl as any).supportedValuesOf?.('timeZone') as string[] ?? ['UTC']
export const zoneOptions = (): [string, string][] => [...new Set([Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC', ...zones()])].map(z => [z, z.replaceAll('_', ' ')])
export function currencyOptions(lang: string): [string, string][] {
  const names = new Intl.DisplayNames([lang], { type: 'currency' })
  return ((Intl as any).supportedValuesOf?.('currency') as string[] ?? ['EUR', 'USD', 'GBP', 'TRY', 'AED', 'SAR']).map((c): [string, string] => [c, `${c}, ${names.of(c)}`])
}
export function Onboarding() {
  const { t, lang, open } = useApp()
  const region = (navigator.language.split('-')[1] ?? '').toUpperCase(), guess: Record<string, string> = { TR: 'TRY', GB: 'GBP', US: 'USD', AE: 'AED', SA: 'SAR', MX: 'MXN', CH: 'CHF' }
  return <Centered title={t('create_org')}><p className="mb-6 text-pretty text-muted">{t('create_org_hint')}</p>
    <FormBody fields={[{ name: 'name', label: t('org_name'), required: true, maxLength: 120 }, { name: 'country', label: t('country'), maxLength: 80 }, { name: 'currency', label: t('currency'), type: 'select', required: true, options: currencyOptions(lang) }, { name: 'timezone', label: t('timezone'), type: 'select', required: true, options: zoneOptions() }]}
      initial={{ currency: guess[region] ?? 'EUR', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }} submit={t('create')}
      onSubmit={async v => { try { await db.rpc('create_organisation', { p_name: v.name, p_country: v.country ?? '', p_currency: v.currency, p_timezone: v.timezone }); open('') } catch (e) { toast(errorText(t, e), 'error') } }} /></Centered>
}
