import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { Search, X } from 'lucide-react'
import { db } from '../lib/db'
import { errorText, useApp } from '../lib/session'
import type { Key, T } from '../lib/i18n'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function Button({ kind = 'plain', small, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'danger' | 'ghost'; small?: boolean }) {
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors disabled:opacity-55',
    small ? 'min-h-8 px-2.5 text-[13.5px]' : 'min-h-10 px-3.5',
    kind === 'primary' && 'bg-action text-onaction hover:bg-action-2', kind === 'plain' && 'border border-control bg-surface hover:bg-ground',
    kind === 'danger' && 'bg-red text-white hover:bg-[#962b22]', kind === 'ghost' && 'text-blue hover:bg-blue-soft', className)} />
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
    <div className="min-w-0"><h1 className="text-balance break-words">{title}</h1>{sub && <div className="mt-1 text-muted">{sub}</div>}</div>
    {children && <div className="no-print flex flex-wrap gap-2">{children}</div>}
  </header>
}
export function Panel({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return <section className={cx('panel min-w-0', className)}>
    {(title || action) && <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">{title && <h2>{title}</h2>}{action && <div className="no-print">{action}</div>}</div>}
    <div className={flush ? 'pt-2' : 'p-4 sm:p-5'}>{children}</div>
  </section>
}

type Tone = 'green' | 'blue' | 'amber' | 'red' | 'grey'
const tones: Record<Tone, string> = { green: 'bg-green-soft text-green', blue: 'bg-blue-soft text-blue', amber: 'bg-amber-soft text-amber', red: 'bg-red-soft text-red', grey: 'bg-ground text-muted' }
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) =>
  <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', tones[tone])}><i className="size-1.5 rounded-full bg-current" />{children}</span>
const toneOf: Record<string, Tone> = { s_paid: 'green', s_pending: 'blue', s_overdue: 'red', s_partial: 'amber', t_submitted: 'amber', t_under_review: 'blue', t_assigned: 'blue', t_in_progress: 'blue', t_completed: 'green',
  p_low: 'grey', p_normal: 'grey', p_high: 'amber', p_urgent: 'red', l_active: 'green', l_upcoming: 'blue', l_ended: 'grey', st_active: 'green', st_trialing: 'blue', st_past_due: 'amber', st_cancelled: 'grey', st_suspended: 'red',
  a_general: 'grey', a_news: 'grey', a_maintenance: 'blue', a_meeting: 'green', a_emergency: 'red' }
/** Status label: `k` is a text key such as s_overdue or t_completed. */
export function Status({ k }: { k: string }) { const { t } = useApp(); return <Badge tone={toneOf[k] ?? 'grey'}>{t(k as Key)}</Badge> }

export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) =>
  <div className="flex flex-col items-center gap-4 px-6 py-10 text-center text-muted"><p className="max-w-[46ch] text-pretty">{children}</p>{action}</div>
export function Loading() { const { t } = useApp(); return <div role="status" className="p-8 text-center text-muted">{t('loading')}</div> }
export function Failed({ error }: { error: unknown }) { const { t } = useApp(); return <Empty action={<Button onClick={() => location.reload()}>{t('retry')}</Button>}>{errorText(t, error)}</Empty> }
export const Note = ({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'amber' }) =>
  <p className={cx('rounded-lg px-3.5 py-2.5 text-[14px]', tones[tone])}>{children}</p>

export interface Column<R> { head: ReactNode; cell: (r: R) => ReactNode; num?: boolean; wide?: boolean }
/** `wide` columns are hidden on small screens. */
export function DataTable<R>({ rows, columns, rowKey, empty, onRow, pageSize = 25 }: { rows: R[]; columns: Column<R>[]; rowKey: (r: R) => string; empty: ReactNode; onRow?: (r: R) => void; pageSize?: number }) {
  const { t } = useApp(), [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / pageSize)), p = Math.min(page, pages - 1)
  if (!rows.length) return <Empty>{empty}</Empty>
  return <>
    <div className="overflow-x-auto"><table className="w-full border-collapse text-[14.5px]">
      <thead><tr className="border-b border-line text-start text-[13.5px] text-muted">{columns.map((c, i) => <th key={i} scope="col" className={cx('px-3 py-2 font-medium first:ps-4 last:pe-4 sm:first:ps-5 sm:last:pe-5', c.num ? 'text-end' : 'text-start', c.wide && 'hidden md:table-cell')}>{c.head}</th>)}</tr></thead>
      <tbody>{rows.slice(p * pageSize, (p + 1) * pageSize).map(r => <tr key={rowKey(r)} className={cx('border-b border-line last:border-0', onRow && 'cursor-pointer hover:bg-ground')}
        onClick={onRow && (e => { if (!(e.target as HTMLElement).closest('button,a,input,select')) onRow(r) })}>
        {columns.map((c, i) => <td key={i} className={cx('px-3 py-2.5 align-middle first:ps-4 last:pe-4 sm:first:ps-5 sm:last:pe-5', c.num && 'text-end whitespace-nowrap', c.wide && 'hidden md:table-cell')}>{c.cell(r)}</td>)}</tr>)}</tbody>
    </table></div>
    {pages > 1 && <div className="no-print flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[14px] text-muted sm:px-5">
      <span>{t('page_of', { from: p * pageSize + 1, to: Math.min(rows.length, (p + 1) * pageSize), total: rows.length })}</span>
      <span className="flex gap-2"><Button small disabled={p === 0} onClick={() => setPage(p - 1)}>{t('previous')}</Button><Button small disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>{t('next')}</Button></span></div>}
  </>
}

export function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useApp()
  return <label className="relative block min-w-44 flex-1 sm:max-w-72"><Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" /><span className="sr-only">{t('search')}</span>
    <input type="search" className="input ps-9" placeholder={t('search')} value={value} onChange={e => onChange(e.target.value)} /></label>
}
export function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <label className="max-w-full"><span className="sr-only">{label}</span><select aria-label={label} className="input w-auto max-w-full" value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
}
export function DatePick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="flex items-center gap-2 text-[14px] text-muted">{label}<input type="date" className="input w-auto text-ink" value={value} onChange={e => onChange(e.target.value)} /></label>
}
export const Filters = ({ children }: { children: ReactNode }) => <div className="no-print mb-4 flex flex-wrap items-center gap-2.5">{children}</div>
export function Tabs({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: [string, ReactNode][] }) {
  return <div role="tablist" className="no-print mb-5 flex gap-1 overflow-x-auto border-b border-line">{items.map(([v, l]) =>
    <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)} className={cx('-mb-px border-b-2 px-3 py-2.5 font-semibold whitespace-nowrap -outline-offset-2', v === value ? 'border-action text-ink' : 'border-transparent text-muted hover:text-ink')}>{l}</button>)}</div>
}
export const Facts = ({ items }: { items: [ReactNode, ReactNode][] }) => <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">{items.filter(i => i[1] !== null && i[1] !== undefined && i[1] !== '').map(([k, v], i) =>
  <div key={i} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words whitespace-pre-line">{v}</dd></div>)}</dl>

export function Photo({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const { data } = useQuery({ queryKey: ['photo', path], queryFn: () => db.photoUrl(path), staleTime: 45 * 60_000 })
  return data ? <img src={data} alt={alt} className={cx('object-cover', className)} /> : <div className={cx('bg-ground', className)} />
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useApp()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose() }} className={cx('max-h-[92dvh] w-[calc(100%-1.5rem)] rounded-2xl bg-surface p-0 shadow-xl', wide ? 'max-w-3xl' : 'max-w-xl')}>
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3.5"><h2>{title}</h2>
      <button type="button" aria-label={t('close')} onClick={onClose} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-ground"><X size={19} /></button></div>
    <div className="p-5">{children}</div>
  </dialog>
}

/** Asks before something is lost. Resolves to true when confirmed. */
export function ask(t: T, question: string, action: string): Promise<boolean> {
  return new Promise(res => {
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    const end = (v: boolean) => { root.unmount(); host.remove(); res(v) }
    root.render(<Confirm t={t} question={question} action={action} end={end} />)
  })
}
function Confirm({ t, question, action, end }: { t: T; question: string; action: string; end: (v: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} onCancel={e => { e.preventDefault(); end(false) }} className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl bg-surface p-6 shadow-xl"><p className="mb-5 text-pretty">{question}</p>
    <div className="flex justify-end gap-2"><Button onClick={() => end(false)} autoFocus>{t('cancel')}</Button><Button kind="danger" onClick={() => end(true)}>{action}</Button></div></dialog>
}

let host: HTMLElement | null = null
export function toast(text: string, kind: 'ok' | 'error' = 'ok') {
  // An error belongs to the dialog that stays open; other messages outlive it, so they use the top layer on their own.
  const dialog = kind === 'error' ? [...document.querySelectorAll('dialog[open]')].pop() : null
  host?.remove(); host = document.createElement('div')
  host.setAttribute('role', kind === 'error' ? 'alert' : 'status')
  host.className = `no-print fixed inset-x-3 top-auto bottom-5 z-50 mx-auto w-fit max-w-lg rounded-xl px-4 py-3 text-[14.5px] font-medium text-white shadow-lg ${kind === 'error' ? 'bg-red' : 'bg-navy'}`
  host.textContent = text; host.popover = 'manual'; (dialog ?? document.body).append(host); host.showPopover?.()
  const mine = host; setTimeout(() => mine.remove(), kind === 'error' ? 8000 : 4000)
}
