// Dark mode's control room: the core, typed commands, the map of departments, live activity and decisions.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowUp, Check as Done, ChevronRight, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { db, isDemo, type AppError } from '../lib/db'
import { errorText, useApp, useOrg } from '../lib/session'
import { useAct, useList, useRefs, useRpc } from '../lib/hooks'
import { addMonths, monthStart, type Key } from '../lib/i18n'
import { interpret, type Check, type Command } from '../lib/commands'
import { useSystem, type Area, type Event } from '../lib/system'
import { dismiss } from '../lib/dismissed'
import type { Decision } from '../lib/decisions'
import { Button, cx, Dialog, Empty, Failed, Loading, PageHead, Panel, Pick, toast } from '../components/ui'
import { Core, type Tick } from '../components/Core'
import { navFor } from '../components/Layout'
import { Mic } from '../components/Mic'
import { CheckView } from './Automation'
import { useUnitState, type Totals } from './Dashboard'

const areaKey: Record<string, Key> = { payments: 'payments', expenses: 'expenses', transactions: 'transactions', maintenance: 'maintenance', buildings: 'buildings', people: 'people', leases: 'leases' }
const checkAreas: Record<Check, string[]> = { k_summary: ['payments', 'expenses'], k_unusual: ['expenses'], k_outstanding: ['payments'], k_unresolved: ['maintenance'], k_missing: ['people', 'leases'] }
const toolAreas: Record<string, string> = { get_buildings: 'buildings', get_finances: 'transactions', get_expenses: 'expenses', get_outstanding_payments: 'payments', get_maintenance_requests: 'maintenance', get_missing_information: 'people' }

/** The core with one mark per apartment, for managers and owners. */
export function Portfolio({ busy, className, children, share }: { busy?: boolean; className?: string; children?: React.ReactNode; share?: number | null }) {
  const { t, role } = useOrg(), refs = useRefs(), state = useUnitState(refs), mine = new Set(refs.owners.map(o => o.id))
  const key = refs.apartments.filter(a => role !== 'owner' || mine.has(a.owner_id ?? '')).sort((a, b) => a.building_id.localeCompare(b.building_id) || a.floor - b.floor).map(a => ({ occupied: 'on', vacant: 'off', overdue: 'late' } as const)[state(a)]).join()
  const ticks = useMemo(() => (key ? key.split(',') : []) as Tick[], [key])
  return <Core ticks={ticks} busy={busy} share={share} className={className} label={`${t('core_legend')}. ${t('occupied')}: ${ticks.filter(x => x !== 'off').length}, ${t('vacant')}: ${ticks.filter(x => x === 'off').length}, ${t('legend_overdue')}: ${ticks.filter(x => x === 'late').length}`}>{children}</Core>
}
const Legend = ({ k }: { k: Key }) => { const { t } = useApp(); return <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13.5px] text-muted"><span>{t(k)}</span>{k !== 'core_legend_org' && ([['#00c8ff', k === 'core_legend' ? 'occupied' : 's_paid'], ['#24445a', k === 'core_legend' ? 'vacant' : 's_pending'], ['#ff9b42', 's_overdue']] as [string, Key][]).map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><i className="h-1 w-4 rounded-full" style={{ background: c }} />{t(l)}</span>)}</p> }

type Step = { k: Key; state: 'done' | 'active' | 'failed'; note?: string }
type Result = { title: string; steps: Step[]; body?: { check: Check } | { spend: Extract<Command, { kind: 'spend' }> } | { ai: string } | { list: Command[] } | { error: string } }

function useCommands(manager: boolean) {
  const { t, org, has, lang, current } = useOrg(), refs = useRefs(), nav = useNavigate(), [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false)
  const pages = useMemo(() => [...navFor(current!).map(([to, k]): [string, Key] => [to, k]), ...(manager ? [['/departments', 'departments'], ['/decisions', 'decisions'], ['/finance/expenses', 'expenses'], ['/finance/transactions', 'transactions'], ['/people/owners', 'owners'], ['/people/staff', 'staff']] as [string, Key][] : []), ['/notifications', 'notifications'] as [string, Key]], [current, manager])
  const suggest = (text: string) => interpret(text, t, refs.loading ? null : refs, pages, manager), ai = !isDemo && manager && has('ai_assistant') && !!db.askAI
  const names = (ids: string[]) => [...new Set(ids)].map(i => t(areaKey[i])).join(', ')
  function run(c: Command, asked = c.label) {
    if (c.kind === 'open') { setResult(null); return nav(c.to) }
    const areas = c.kind === 'check' ? checkAreas[c.check] : ['expenses']
    setResult({ title: asked, steps: [{ k: 'st_received', state: 'done' }, { k: 'st_analysed', state: 'done', note: c.label }, { k: 'st_areas', state: 'done', note: names(areas) }, { k: 'st_ready', state: 'done' }], body: c.kind === 'check' ? { check: c.check } : { spend: c } })
  }
  async function submit(text: string) {
    const q = text.trim(); if (!q || busy) return
    const found = suggest(q), exact = found[0]?.kind === 'open' && q.split(/\s+/).length <= 5
    if (!ai || exact) { if (found[0]) return run(found[0], q); return setResult({ title: q, steps: [{ k: 'st_received', state: 'done' }, { k: 'st_analysed', state: 'failed' }], body: { list: [] } }) }
    // The steps follow the real request: "consulted" is filled in only from what the server reports it read.
    const base: Step[] = [{ k: 'st_received', state: 'done' }]
    setBusy(true); setResult({ title: q, steps: [...base, { k: 'st_analysed', state: 'active' }] })
    try { const r = await db.askAI!(org.id, lang, [{ role: 'user', content: q }]); setResult({ title: q, steps: [...base, { k: 'st_analysed', state: 'done' }, ...(r.used?.length ? [{ k: 'st_areas' as Key, state: 'done' as const, note: names(r.used.map(u => toolAreas[u]).filter(Boolean)) }] : []), { k: 'st_ready', state: 'done' }], body: { ai: r.text } }) }
    catch (e) { const local = found.find(c => c.kind !== 'open'); if (local && (e as AppError).code === 'ai_not_configured') { toast(errorText(t, e), 'error'); run(local, q) } else setResult({ title: q, steps: [...base, { k: 'st_failed', state: 'failed' }], body: { error: errorText(t, e) } }) }
    finally { setBusy(false) }
  }
  return { result, close: () => setResult(null), busy, run, submit, suggest }
}
type Commands = ReturnType<typeof useCommands>

function CommandBar({ c, manager }: { c: Commands; manager: boolean }) {
  const { t, org } = useOrg(), [q, setQ] = useState(''), [at, setAt] = useState(0), [focus, setFocus] = useState(false), list = q.trim() ? c.suggest(q) : [], ref = useRef<HTMLInputElement>(null)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: org.timezone }).format(new Date())), greeting = t(hour < 5 || hour >= 18 ? 'g_evening' : hour < 12 ? 'g_morning' : 'g_day')
  const chosen = at > 0 ? list[at - 1] : null, send = () => { const text = q; setQ(''); setAt(0); ref.current?.blur(); if (chosen) c.run(chosen); else void c.submit(text) }
  return <div className="relative mx-auto w-full max-w-3xl">
    {focus && list.length > 0 && <ul id="cmd-list" role="listbox" className="absolute inset-x-0 bottom-full z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border border-control bg-[#0a141f] p-1.5 shadow-[0_0_40px_rgb(0_200_255/.12)]">{list.map((x, i) => <li key={i} id={`cmd-${i + 1}`} role="option" aria-selected={at === i + 1} onPointerDown={e => { e.preventDefault(); setQ(''); setAt(0); ref.current?.blur(); c.run(x) }} className={cx('flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 hover:bg-blue-soft', at === i + 1 && 'bg-blue-soft')}><span className="truncate font-medium">{x.label}</span><span className="shrink-0 text-[13.5px] text-muted">{x.hint}</span></li>)}</ul>}
    <form onSubmit={e => { e.preventDefault(); if (q.trim()) send() }} className="flex items-center gap-2 rounded-2xl border border-control bg-[#0a141f] p-2 shadow-[0_0_34px_rgb(0_200_255/.1)] focus-within:border-action">
      <input ref={ref} id="command" autoComplete="off" role="combobox" aria-expanded={focus && list.length > 0} aria-controls="cmd-list" aria-activedescendant={at ? `cmd-${at}` : undefined} aria-label={t('cmd_label')} placeholder={t('cmd_placeholder', { greeting })} maxLength={2000} value={q} className="min-h-12 min-w-0 flex-1 bg-transparent px-3 text-[17px] outline-none placeholder:text-muted"
        onChange={e => { setQ(e.target.value); setAt(0) }} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(list.length, at + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) } else if (e.key === 'Escape') { setQ(''); ref.current?.blur() } }} />
      <Mic onText={setQ} /><button type="submit" aria-label={t('send')} disabled={!q.trim() || c.busy} className="grid size-11 shrink-0 place-items-center rounded-lg bg-action text-onaction disabled:opacity-40"><ArrowUp size={20} /></button></form>
    {manager && <div className="mt-2.5 flex gap-x-5 gap-y-1 overflow-x-auto whitespace-nowrap sm:flex-wrap sm:justify-center">{(['k_outstanding', 'k_unresolved', 'k_unusual', 'k_summary'] as Check[]).map(k => <button key={k} className="link text-[14px]" onClick={() => c.run({ kind: 'check', check: k, label: t(k), hint: '' })}>{t(k)}</button>)}</div>}</div>
}
function Steps({ steps }: { steps: Step[] }) {
  const { t } = useApp()
  return <ol className="flex flex-wrap gap-x-5 gap-y-1.5 text-[14px]" aria-live="polite">{steps.map(s => <li key={s.k} className="enter flex items-center gap-1.5">{s.state === 'done' ? <Done size={15} className="text-green" /> : s.state === 'active' ? <LoaderCircle size={15} className="animate-spin text-blue" /> : <CircleAlert size={15} className="text-amber" />}<span className={s.state === 'active' ? '' : 'text-muted'}>{t(s.k)}{s.note && <b className="font-semibold text-ink">: {s.note}</b>}</span></li>)}</ol>
}
function Spend({ c }: { c: Extract<Command, { kind: 'spend' }> }) {
  const { t, f, org } = useOrg(), today = f.today(), q = useRpc<Totals[]>('finance_totals', { p_org: org.id, p_from: addMonths(today, -11), p_to: today, p_building: c.building ?? undefined })
  if (q.isPending) return <Loading />
  const rows = (q.data ?? []).filter(r => r.kind === 'expense' && (!c.category || r.category === c.category)), sum = (m?: string) => rows.filter(r => !m || r.month === m).reduce((s, r) => s + r.amount, 0)
  return <dl className="grid max-w-md grid-cols-[1fr_auto] gap-y-2">{([[f.month(monthStart(today)), sum(monthStart(today))], [f.month(addMonths(today, -1)), sum(addMonths(today, -1))], [t('last_12'), sum()]] as [string, number][]).map(([l, v]) => <div key={l} className="contents"><dt className="text-muted">{l}</dt><dd className="text-end text-[18px] font-semibold">{f.money(v)}</dd></div>)}</dl>
}
function ResultPanel({ c }: { c: Commands }) {
  const { t } = useApp(), r = c.result!, b = r.body
  return <section className="panel enter mx-auto w-full max-w-3xl p-4 sm:p-5" aria-label={r.title}><div className="mb-3 flex items-start justify-between gap-3"><h2 className="break-words">{r.title}</h2><button aria-label={t('close')} className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-blue-soft" onClick={c.close}><X size={18} /></button></div><Steps steps={r.steps} />
    {b && <div className="mt-4 max-h-[44dvh] overflow-y-auto border-t border-line pt-4">{'check' in b ? <CheckView check={b.check} /> : 'spend' in b ? <Spend c={b.spend} /> : 'ai' in b ? <p className="max-w-[72ch] whitespace-pre-line">{b.ai}</p> : 'error' in b ? <p role="alert">{b.error}</p> : <><p className="mb-3">{t('cmd_none')}</p><div className="flex flex-wrap gap-2">{(['k_summary', 'k_outstanding', 'k_unresolved', 'k_missing'] as Check[]).map(k => <Button key={k} small onClick={() => c.run({ kind: 'check', check: k, label: t(k), hint: '' })}>{t(k)}</Button>)}</div></>}</div>}
    {b && ('check' in b || 'spend' in b || 'ai' in b) && <p className="mt-3 text-[13.5px] text-muted">{t('ai' in b ? 'cmd_ai_answer' : 'cmd_records')}</p>}</section>
}
function Activity({ events, areas, limit }: { events: Event[]; areas: Area[]; limit: number }) {
  const { t, f } = useApp(), [area, setArea] = useState(''), used = areas.filter(a => events.some(e => e.area === a.id)), rows = events.filter(e => !area || e.area === area).slice(0, limit)
  return <Panel flush title={<span className="flex items-center gap-2"><i className="size-2 rounded-full bg-green shadow-[0_0_8px_#39e6a0]" />{t('live_activity')}</span>} action={<Pick label={t('departments')} value={area} onChange={setArea} options={[['', t('all')], ...used.map((a): [string, string] => [a.id, a.label])]} />}>
    {rows.length ? <ul className="max-h-[calc(100dvh-20rem)] min-h-40 overflow-y-auto pb-2">{rows.map(e => { const A = areas.find(a => a.id === e.area)?.icon, body = <><span className={cx('mt-0.5 grid size-7 shrink-0 place-items-center rounded-md', e.tone === 'late' ? 'bg-amber-soft text-amber' : 'bg-blue-soft text-blue')}>{A && <A size={15} />}</span><span className="min-w-0"><span className="block break-words">{e.text}</span><span className="text-[13px] text-muted">{f.dateTime(e.at)}</span></span></>; return <li key={e.id} className="enter">{e.to ? <Link to={e.to} className="flex gap-3 px-4 py-2 text-[14.5px] hover:bg-blue-soft">{body}</Link> : <div className="flex gap-3 px-4 py-2 text-[14.5px]">{body}</div>}</li> })}</ul> : <Empty>{t('no_activity')}</Empty>}</Panel>
}

export function CommandCenter() {
  const { t, f, org } = useOrg(), s = useSystem(), c = useCommands(true), d = useRpc<any>('dashboard', { p_org: org.id })
  if (s.refs.error || d.error) return <Failed error={s.refs.error ?? d.error} />
  if (s.loading || d.isPending) return <Loading />
  const x = d.data, share = x.charged ? x.collected / x.charged : null
  const vital = (k: Key, v: string, to: string, n?: string, warn = true) => <Link key={k} to={to} className="group block border-s-2 border-control ps-3.5 hover:border-action"><span className="block text-[14px] text-muted">{t(k)}</span><b className="hud block text-[21px] leading-tight font-semibold">{v}</b>{n && <span className={cx('text-[13.5px]', warn ? 'text-amber' : 'text-muted')}>{n}</span>}</Link>
  return <div className="grid gap-x-6 gap-y-6 xl:grid-cols-[minmax(0,1fr)_19rem]"><h1 className="sr-only">{t('command_center')}</h1>
    <div className="flex min-w-0 flex-col xl:min-h-[calc(100dvh-8.5rem)]">
      {c.result ? <div className="flex flex-1 items-center"><ResultPanel c={c} /></div> : <div className="grid flex-1 items-center gap-5 lg:grid-cols-[9.25rem_minmax(0,1fr)_9.25rem]">
        <div className="order-2 grid grid-cols-2 gap-5 lg:order-1 lg:grid-cols-1 lg:gap-8">{vital('income_month', f.moneyShort(x.income), '/finance/transactions')}{vital('expenses_month', f.moneyShort(x.expenses), '/finance/expenses')}{vital('outstanding', f.moneyShort(x.outstanding), '/finance?status=overdue', x.overdue > 0 ? t('overdue_part', { amount: f.moneyShort(x.overdue) }) : undefined)}</div>
        <div className="order-1 min-w-0 lg:order-2"><Portfolio busy={c.busy} share={share} className="mx-auto w-full max-w-[min(58dvh,560px)]"><span className="text-[14px] text-ink">{t('collected_month')}</span><b className="text-[clamp(34px,5.4vw,56px)] leading-none font-semibold">{share === null ? t('none') : f.percent(share)}</b><span className="mt-1.5 text-[14px] text-ink">{x.occupied} / {x.apartments} {t('occupied').toLocaleLowerCase()}</span></Portfolio><Legend k="core_legend" /></div>
        <div className="order-3 grid grid-cols-2 gap-5 lg:grid-cols-1 lg:gap-8">{vital('decisions', f.num(s.decisions.length), '/decisions')}{vital('open_requests', f.num(x.open_requests), '/maintenance', x.urgent_requests ? t('urgent_part', { n: x.urgent_requests }) : undefined)}{vital('departments', f.num(s.areas.length), '/departments', `${t('dept_attention')}: ${s.areas.filter(a => a.attention).length}`, false)}</div>
      </div>}
      <div className="sticky bottom-0 z-10 -mx-4 bg-gradient-to-t from-[#05080d] via-[#05080d]/95 to-transparent px-4 pt-6 pb-4"><CommandBar c={c} manager /></div></div>
    <Activity events={s.events} areas={s.areas} limit={40} /></div>
}
/** The core above the usual start page for owners and residents. */
export function Hero() {
  const { t, f, org, role } = useOrg(), c = useCommands(false), mine = useList('charge_balances', { eq: { org_id: org.id }, order: 'due_date' }), rows = mine.data ?? []
  const key = rows.slice(-48).map(x => x.status === 'paid' ? 'on' : x.status === 'overdue' ? 'late' : 'off').join(), ticks = useMemo(() => (key ? key.split(',') : []) as Tick[], [key]), owed = rows.reduce((s, x) => s + x.balance, 0), size = 'mx-auto w-[min(84vw,46dvh,430px)]'
  return <div className="mb-8">{c.result ? <ResultPanel c={c} /> : role === 'owner' ? <><Portfolio busy={c.busy} className={size}><OwnerFigure /></Portfolio><Legend k="core_legend" /></> : <><Core ticks={ticks} busy={c.busy} share={rows.length ? rows.reduce((s, x) => s + x.paid_amount, 0) / rows.reduce((s, x) => s + x.amount, 0) : null} className={size} label={t('core_legend_pay')}><span className="text-[14px] text-muted">{t('you_owe')}</span><b className="text-[clamp(26px,4vw,38px)] leading-tight font-semibold">{owed ? f.money(owed) : t('all_paid')}</b></Core><Legend k="core_legend_pay" /></>}<div className="mt-6"><CommandBar c={c} manager={false} /></div></div>
}
function OwnerFigure() { const { t } = useOrg(), refs = useRefs(), own = new Set(refs.owners.map(o => o.id)), a = refs.apartments.filter(x => own.has(x.owner_id ?? '')); return <><b className="text-[44px] leading-none font-semibold">{a.filter(x => refs.activeByApt.has(x.id)).length} / {a.length}</b><span className="mt-1 text-[14px] text-muted">{t('occupied')}</span></> }
export function PlatformHero({ orgs }: { orgs: { status: string; subscription_status: string }[] }) {
  const { t, f } = useApp(), key = orgs.map(o => o.status === 'suspended' ? 'off' : o.subscription_status === 'past_due' ? 'late' : 'on').join(), ticks = useMemo(() => (key ? key.split(',') : []) as Tick[], [key])
  return <div className="mb-8"><Core ticks={ticks} className="mx-auto w-[min(84vw,46dvh,430px)]" label={t('core_legend_org')}><b className="text-[52px] leading-none font-semibold">{f.num(orgs.length)}</b><span className="text-[14px] text-muted">{t('organisations')}</span></Core><Legend k="core_legend_org" /></div>
}

function Node({ a, className, style, open }: { a: Area; className?: string; style?: React.CSSProperties; open: (id: string) => void }) {
  const { t } = useApp()
  return <button onClick={() => open(a.id)} style={style} className={cx('group flex items-center gap-2.5 rounded-xl border bg-[#0a141f] px-3 py-2 text-start transition-[border-color,box-shadow] hover:shadow-[0_0_22px_rgb(0_200_255/.28)]', a.attention ? 'border-amber/60 hover:border-amber' : 'border-control hover:border-action', className)}><a.icon size={19} aria-hidden className={cx('shrink-0', a.attention ? 'text-amber' : 'text-blue')} /><span className="min-w-0"><span className="block truncate text-[13.5px] text-muted">{a.label}</span><b className="hud block truncate text-[15.5px] leading-tight font-semibold">{a.value}</b></span>{a.attention && <span className="sr-only">{t('dept_attention')}</span>}</button>
}
export function Departments() {
  const { t } = useOrg(), s = useSystem(), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLDivElement>(null)
  if (s.refs.error) return <Failed error={s.refs.error} />
  if (s.loading) return <Loading />
  const area = s.areas.find(a => a.id === open), inner = 8, spot = (i: number) => { const isIn = i < inner, n = isIn ? inner : s.areas.length - inner, k = isIn ? i : i - inner, a = -Math.PI / 2 + ((k + (isIn ? 0.5 : 0)) / n) * Math.PI * 2; return { x: 50 + Math.cos(a) * (isIn ? 24.5 : 43), y: 50 + Math.sin(a) * (isIn ? 27 : 43.5) } }
  // Areas that need attention sit closest to the core.
  const order = [...s.areas].sort((a, b) => Number(!!b.attention) - Number(!!a.attention))
  return <><PageHead title={t('departments')} sub={<span className="flex items-center gap-2"><i className="size-2.5 rounded-full bg-amber" />{t('dept_attention')}: {s.areas.filter(a => a.attention).length}</span>} />
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:hidden">{order.map(a => <Node key={a.id} a={a} open={setOpen} />)}</div>
    <div ref={box} className="relative hidden h-[max(620px,calc(100dvh-13rem))] lg:block" dir="ltr">
      <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>{order.map((a, i) => { const p = spot(i); return <path key={a.id} d={`M50 50 Q ${50 + (p.x - 50) * 0.55 + (p.y - 50) * 0.12} ${50 + (p.y - 50) * 0.55 - (p.x - 50) * 0.12} ${p.x} ${p.y}`} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={a.attention ? 1.4 : 1} strokeDasharray={a.attention ? '5 7' : '2 6'} style={{ stroke: a.attention ? '#ff9b42' : '#00c8ff', opacity: a.attention ? 0.75 : 0.38, animation: `flow ${a.attention ? 1.1 : 2.6}s linear infinite` }} /> })}</svg>
      <Portfolio className="absolute top-1/2 left-1/2 w-[min(30%,250px)] -translate-1/2" />
      {order.map((a, i) => { const p = spot(i); return <Node key={a.id} a={a} open={setOpen} className="absolute w-40 -translate-1/2 xl:w-44" style={{ left: `${p.x}%`, top: `${p.y}%` }} /> })}</div>
    {area && <AreaDialog a={area} decisions={s.decisions.filter(d => d.area === area.id)} onClose={() => setOpen(null)} />}</>
}
function AreaDialog({ a, decisions, onClose }: { a: Area; decisions: Decision[]; onClose: () => void }) {
  const { t } = useOrg()
  const List = ({ title, rows }: { title: string; rows: Area['active'] }) => rows.length ? <section><h2 className="mb-1.5">{title}</h2><ul>{rows.map((r, i) => <li key={i}><Link to={r.to} onClick={onClose} className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 hover:bg-blue-soft"><span className="min-w-0"><span className="block break-words">{r.text}</span>{r.note && <span className="text-[13.5px] text-muted">{r.note}</span>}</span><ChevronRight size={16} aria-hidden className="shrink-0 text-muted rtl:rotate-180" /></Link></li>)}</ul></section> : null
  return <Dialog wide title={a.label} onClose={onClose}><div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><b className="hud text-[32px] leading-none font-semibold">{a.value}</b>{a.note && <span className="ms-3 text-muted">{a.note}</span>}</div><Link to={a.to}><Button kind="primary">{t('open_dept', { name: a.label })}</Button></Link></div>
    {a.id !== 'decisions' && <List title={t('decisions')} rows={decisions.map(d => ({ text: d.title, note: d.recommendation, to: '/decisions' }))} />}<List title={t('dept_active')} rows={a.active} /><List title={t('dept_done')} rows={a.done} />{!a.active.length && !a.done.length && !decisions.length && <p className="text-muted">{t('d_none')}</p>}</div></Dialog>
}

export function Decisions() {
  const { t, org } = useOrg(), s = useSystem(), act = useAct(), nav = useNavigate(), [id, setId] = useState<string | null>(null), [busy, setBusy] = useState(false), panel = useRef<HTMLDivElement>(null)
  useEffect(() => { if (id && innerWidth < 1024) panel.current?.scrollIntoView({ block: 'start' }) }, [id])
  if (s.refs.error) return <Failed error={s.refs.error} />
  if (s.loading) return <Loading />
  const d = s.decisions.find(x => x.id === id) ?? s.decisions[0], label = (x: Decision) => t(x.area as Key)
  if (!d) return <><PageHead title={t('decisions')} sub={t('d_intro')} /><Panel><Empty>{t('d_none')}</Empty></Panel></>
  async function approve() { setBusy(true); if (await act(d.approve!, t('saved'))) { dismiss(org.id, d.id); setId(null) } setBusy(false) }
  return <><PageHead title={t('decisions')} sub={t('d_intro')} /><div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
    <Panel flush title={t('d_waiting', { n: s.decisions.length })}><ul className="max-h-[calc(100dvh-17rem)] overflow-y-auto pb-2">{s.decisions.map(x => <li key={x.id}><button aria-current={x.id === d.id || undefined} onClick={() => setId(x.id)} className={cx('w-full border-s-2 px-4 py-2.5 text-start hover:bg-blue-soft', x.id === d.id ? 'border-action bg-blue-soft' : 'border-transparent')}><span className="block font-semibold break-words">{x.title}</span><span className="text-[13.5px] text-muted">{label(x)}</span></button></li>)}</ul></Panel>
    <div ref={panel} key={d.id} className="enter scroll-mt-4"><Panel title={d.title}><div className="grid gap-6"><section><h3 className="mb-1.5 text-[14px] font-semibold text-muted">{t('d_evidence')}</h3><ul className="grid gap-1.5">{d.evidence.map((e, i) => <li key={i} className="border-s-2 border-control ps-3 break-words">{e}</li>)}</ul></section>
      <div className="grid gap-5 sm:grid-cols-2"><section><h3 className="mb-1 text-[14px] font-semibold text-green">{t('d_opportunity')}</h3><p>{d.opportunity}</p></section><section><h3 className="mb-1 text-[14px] font-semibold text-amber">{t('d_risk')}</h3><p>{d.risk}</p></section></div>
      <section className="rounded-xl border border-control bg-blue-soft p-4"><h3 className="mb-1 text-[14px] font-semibold text-blue">{t('d_recommendation')}</h3><p className="hud text-[19px] font-semibold">{d.recommendation}</p><p className="mt-1.5 text-[14px] text-muted">{t('d_confidence')}: {t(d.confidence)}</p></section>
      <div className="flex flex-wrap gap-2.5">{d.approve && <Button kind="primary" disabled={busy} onClick={approve}>{t('approve')}</Button>}<Button kind={d.approve ? 'plain' : 'primary'} onClick={() => nav(d.link)}>{t('review')}</Button><Button disabled={busy} onClick={() => { dismiss(org.id, d.id); setId(null); toast(t('d_rejected')) }}>{t('reject')}</Button></div></div></Panel></div></div></>
}
