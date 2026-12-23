import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { db, isDemo, type AutomationRule } from '../lib/db'
import { errorText, useOrg } from '../lib/session'
import { useAct, useList, useRefs, useRpc } from '../lib/hooks'
import { addMonths, monthStart, type Key } from '../lib/i18n'
import { analyse } from '../lib/analysis'
import type { Check } from '../lib/commands'
import { useTheme } from '../lib/theme'
import { Mic } from '../components/Mic'
import { Button, cx, Empty, Loading, Note, PageHead, Panel, Status } from '../components/ui'
import { AnnouncementDialog } from './Communication'
import type { Totals } from './Dashboard'
// Downloaded only in dark mode.
const Portfolio = lazy(() => import('./Command').then(m => ({ default: m.Portfolio })))

const rules = ['monthly_charges', 'payment_reminder', 'overdue_alert', 'maintenance_new', 'maintenance_status', 'monthly_summary', 'meeting_reminder'] as const
const needs: Record<string, string> = { monthly_charges: 'automation', payment_reminder: 'automation', overdue_alert: 'automation', monthly_summary: 'advanced_automation', meeting_reminder: 'advanced_automation' }, withDays = ['payment_reminder', 'overdue_alert', 'meeting_reminder']
export function Automations() {
  const { t, f, org, has } = useOrg(), act = useAct(), q = useList('automation_rules', { eq: { org_id: org.id } }), runs = useList('automation_runs', { eq: { org_id: org.id }, order: 'created_at', desc: true, limit: 12 })
  if (q.isPending) return <Loading />
  const set = (r: AutomationRule, p: Partial<AutomationRule>) => act(() => db.update('automation_rules', r.id, p), t('saved'))
  return <><PageHead title={t('automations')}><Button kind="primary" onClick={() => act(() => db.rpc('run_automations', { p_org: org.id }), t('saved'))}>{t('run_now')}</Button></PageHead><div className="mb-4 max-w-3xl"><Note>{t('auto_intro')} {isDemo && t('auto_demo')}</Note></div>
    <Panel flush className="mb-4"><ul>{rules.map(k => { const r = q.data?.find(x => x.key === k); if (!r) return null; const ok = !needs[k] || has(needs[k]); return <li key={k} className="flex items-start gap-3 border-b border-line px-4 py-4 last:border-0 sm:px-5">
      <input id={k} type="checkbox" className="mt-1 size-4.5 accent-action" disabled={!ok} checked={ok && r.enabled} onChange={e => set(r, { enabled: e.target.checked })} />
      <div className="min-w-0 flex-1"><label htmlFor={k} className="font-semibold">{t(`x_${k}`)}</label>{withDays.includes(k) ? <div className="mt-1.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14.5px] text-muted"><label className="flex items-center gap-2">{t(`xd_${k}`)}<input type="number" min={0} max={60} key={r.days} defaultValue={r.days} disabled={!ok} className="input w-20" onBlur={e => { const n = Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))); e.target.value = String(n); if (n !== r.days) void set(r, { days: n }) }} /></label>
        {k === 'overdue_alert' && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-action" disabled={!ok} checked={r.notify_resident} onChange={e => set(r, { notify_resident: e.target.checked })} />{t('also_resident')}</label>}</div> : <p className="text-[14.5px] text-muted">{t(`xd_${k}` as Key)}</p>}
        {!ok && <p className="mt-1 text-[14px]"><Link className="link" to="/settings/subscription">{t('not_in_plan')}</Link></p>}</div></li> })}</ul></Panel>
    <Panel title={t('run_log')}>{runs.data?.length ? <ul className="grid gap-2">{runs.data.map(r => { const done = Object.entries(r.result).filter(([, n]) => n > 0); return <li key={r.id} className="flex flex-wrap gap-x-4"><span className="text-muted">{f.dateTime(r.created_at)}</span><span>{done.length ? done.map(([k, n]) => `${t(`x_${k}` as Key)}: ${n}`).join('; ') : t('run_nothing')}</span></li> })}</ul> : <Empty>{t('run_nothing')}</Empty>}</Panel></>
}

/** One of the fixed calculations over the records. */
export function CheckView({ check }: { check: Check }) {
  const { t, f, org } = useOrg(), refs = useRefs(), today = f.today()
  const totals = useRpc<Totals[]>('finance_totals', { p_org: org.id, p_from: addMonths(today, -12), p_to: today }), due = useList('charge_balances', { eq: { org_id: org.id }, lte: { due_date: today }, order: 'due_date' }), rq = useList('maintenance_requests', { eq: { org_id: org.id }, order: 'created_at' })
  const a = useMemo(() => !refs.loading && totals.data ? analyse(totals.data, due.data ?? [], rq.data ?? [], refs, today) : null, [refs, totals.data, due.data, rq.data, today])
  const List = ({ rows }: { rows: React.ReactNode[] }) => rows.length ? <ul className="grid gap-2">{rows.map((r, i) => <li key={i} className="border-b border-line pb-2 last:border-0">{r}</li>)}</ul> : <p>{t('all_clear')}</p>
  return !a ? <Loading /> : check === 'k_summary' ? <table className="w-full max-w-2xl"><thead><tr className="border-b border-line text-[14px] text-muted"><th /><th className="py-1.5 text-end font-medium">{f.month(monthStart(today))}</th><th className="py-1.5 text-end font-medium">{t('average_6')}</th></tr></thead><tbody>{([['income', a.now.income, a.avg.income], ['expenses', a.now.expense, a.avg.expense], ['balance', a.now.income - a.now.expense, a.avg.income - a.avg.expense]] as [Key, number, number][]).map(([k, x, y]) => <tr key={k} className="border-b border-line last:border-0"><th scope="row" className="py-2 text-start font-normal">{t(k)}</th><td className="text-end font-semibold">{f.money(x)}</td><td className="text-end">{f.money(y)}</td></tr>)}</tbody></table>
        : check === 'k_unusual' ? <><List rows={a.unusual.map(u => t('unusual_row', { category: t(`c_${u.category}` as Key), building: refs.bm.get(u.building_id)?.name ?? '', month: f.month(u.month), amount: f.money(u.amount), usual: f.money(u.usual) }))} /><p className="mt-3 text-[14px] text-muted">{t('unusual_rule')}</p></>
        : check === 'k_outstanding' ? <List rows={a.outstanding.map(o => <span className="flex justify-between gap-3"><Link className="link" to={`/apartments/${o.apartment_id}`}>{refs.place(o.building_id, o.apartment_id)}, {refs.rm.get(o.resident_id)?.full_name}</Link><b className="font-semibold">{f.money(o.open)}</b></span>)} />
        : check === 'k_unresolved' ? <List rows={a.unresolved.map(r => <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Link className="link" to={`/maintenance/${r.id}`}>{r.title}</Link><Status k={'p_' + r.priority} /><span className="text-muted">{refs.place(r.building_id, r.apartment_id)}, {t('days_open', { n: r.days })}</span></span>)} />
        : <List rows={a.missing.map(m => <><b className="font-semibold">{t(m.key)}</b>: {m.names.join(', ')}</>)} />
}

export function Assistant() {
  const { t, org, has, lang } = useOrg(), dark = useTheme() === 'dark', [show, setShow] = useState<Check>('k_summary'), [log, setLog] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [draft, setDraft] = useState<string | null>(null), busyRef = useRef(false)
  async function send(text: string) {
    if (!text.trim() || busyRef.current) return
    const next = [...log, { role: 'user' as const, content: text.trim() }]; busyRef.current = true; setBusy(true); setErr(''); setLog(next); setQ('')
    try { const r = await db.askAI!(org.id, lang, next.slice(-11)); setLog([...next, { role: 'assistant', content: r.text }]) } catch (e) { setErr(errorText(t, e)); setLog(log); setQ(text) } finally { busyRef.current = false; setBusy(false) }
  }
  if (!has('ai_assistant')) return <><PageHead title={t('assistant')} /><Panel><Empty action={<Link to="/settings/subscription"><Button kind="primary">{t('see_plans')}</Button></Link>}>{t('e_plan_feature')}</Empty></Panel></>
  return <><PageHead title={t('assistant')} />{dark && <Suspense fallback={null}><Portfolio busy={busy} className="mx-auto -mt-6 mb-4 w-[min(78vw,340px)]" /></Suspense>}
    <Panel title={t('ai_checks')} className="mb-4"><p className="-mt-3 mb-4 text-muted">{t('ai_checks_hint')}</p><div className="mb-4 flex flex-wrap gap-2">{(['k_summary', 'k_unusual', 'k_outstanding', 'k_unresolved', 'k_missing'] as Check[]).map(k => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)} className={cx('min-h-9 rounded-full border px-3.5 text-[14.5px] font-semibold', show === k ? 'border-action bg-action text-onaction' : 'border-control bg-surface hover:bg-ground')}>{t(k)}</button>)}</div>
      <CheckView check={show} /></Panel>
    <Panel title={t('ai_ask')}>{isDemo ? <Note tone="amber">{t('ai_demo')}</Note> : <>
      {log.length === 0 && <div className="mb-4 flex flex-wrap gap-2">{(['q_summary', 'q_outstanding', 'q_unresolved', 'q_draft'] as Key[]).map(k => <button key={k} disabled={busy} onClick={() => send(t(k))} className="rounded-xl border border-control px-3.5 py-2 text-start text-[14.5px] hover:bg-ground">{t(k)}</button>)}</div>}
      <div className="grid gap-3" aria-live="polite">{log.map((m, i) => <div key={i} className={cx('max-w-[78ch] rounded-2xl px-4 py-3 whitespace-pre-line', m.role === 'user' ? 'justify-self-end bg-navy text-white' : 'bg-ground')}>{m.content}{m.role === 'assistant' && <div className="mt-2"><Button small onClick={() => setDraft(m.content)}>{t('new_announcement')}</Button></div>}</div>)}{busy && <p className="text-muted" role="status">{t('ai_thinking')}</p>}{err && <p role="alert" className="font-medium text-red">{err}</p>}</div>
      <form className="mt-4 flex items-end gap-2" onSubmit={e => { e.preventDefault(); void send(q) }}><textarea aria-label={t('ai_ask')} placeholder={t('ai_placeholder')} rows={2} maxLength={4000} className="input" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(q) } }} /><Mic onText={setQ} /><Button type="submit" kind="primary" disabled={busy || !q.trim()}>{t('send')}</Button></form></>}
      <p className="mt-3 text-[14px] text-muted">{t('ai_disclaimer')}</p></Panel>
    {draft && <AnnouncementDialog initial={{ body: draft.slice(0, 6000) }} onClose={() => setDraft(null)} />}</>
}
