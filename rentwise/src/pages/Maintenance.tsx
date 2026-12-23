import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, type MaintenanceRequest, type RequestStatus } from '../lib/db'
import { useOrg } from '../lib/session'
import { useAct, useList, useRefs, type Refs } from '../lib/hooks'
import type { Key } from '../lib/i18n'
import { shrinkPhoto } from '../lib/export'
import { Button, cx, DataTable, Empty, Facts, Failed, Filters, Loading, PageHead, Panel, Photo, Pick, SearchBox, Status, toast } from '../components/ui'
import { FormDialog, type Field } from '../components/Form'
import { ExpenseDialog } from './Finance'

export const categories = ['plumbing', 'electricity', 'heating', 'cleaning', 'elevator', 'security', 'other'] as const
const priorities = ['low', 'normal', 'high', 'urgent'] as const
export const statuses: RequestStatus[] = ['submitted', 'under_review', 'assigned', 'in_progress', 'completed']

export function RequestTable({ rows, refs }: { rows: MaintenanceRequest[]; refs: Refs }) {
  const { t, f } = useOrg(), nav = useNavigate()
  return <DataTable rows={rows} rowKey={r => r.id} empty={t('no_requests')} onRow={r => nav(`/maintenance/${r.id}`)} columns={[{ head: t('title'), cell: r => <><Link className="link" to={`/maintenance/${r.id}`}>{r.title}</Link><span className="block text-[13.5px] text-muted">{refs.place(r.building_id, r.apartment_id)}</span></> }, { head: t('category'), wide: true, cell: r => t(`c_${r.category}` as Key) }, { head: t('priority'), wide: true, cell: r => <Status k={'p_' + r.priority} /> }, { head: t('submitted_on'), wide: true, cell: r => <span className="whitespace-nowrap">{f.date(r.created_at)}</span> }, { head: t('status'), cell: r => <Status k={'t_' + r.status} /> }]} />
}
export function Maintenance() {
  const { t, org, role } = useOrg(), refs = useRefs(), [q, setQ] = useState(''), [st, setSt] = useState('open'), [cat, setCat] = useState(''), [b, setB] = useState(''), [params] = useSearchParams(), [add, setAdd] = useState(params.has('new'))
  const all = useList('maintenance_requests', { eq: { org_id: org.id }, order: 'created_at', desc: true })
  if (refs.error || all.error) return <Failed error={refs.error ?? all.error} />
  if (refs.loading || all.isPending) return <Loading />
  const rows = all.data.filter(r => (st === '' || (st === 'open' ? r.status !== 'completed' : r.status === st)) && (!cat || r.category === cat) && (!b || r.building_id === b) && [r.title, r.description, refs.place(r.building_id, r.apartment_id), refs.rm.get(r.resident_id ?? '')?.full_name].join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase()))
  const can = role === 'manager' ? refs.live.length > 0 : role === 'resident' && refs.leases.some(l => l.status === 'active')
  return <><PageHead title={t('maintenance')}>{can && <Button kind="primary" onClick={() => setAdd(true)}>{t('new_request')}</Button>}</PageHead>
    <Filters><SearchBox value={q} onChange={setQ} /><Pick label={t('status')} value={st} onChange={setSt} options={[['open', t('open_only')], ['', t('all')], ...statuses.map((s): [string, string] => [s, t(`t_${s}`)])]} /><Pick label={t('category')} value={cat} onChange={setCat} options={[['', t('category')], ...categories.map((c): [string, string] => [c, t(`c_${c}`)])]} />{refs.buildings.length > 1 && <Pick label={t('building')} value={b} onChange={setB} options={[['', t('all_buildings')], ...refs.buildings.map((x): [string, string] => [x.id, x.name])]} />}</Filters>
    <Panel flush><RequestTable rows={rows} refs={refs} /></Panel>{add && can && <NewRequest refs={refs} onClose={() => setAdd(false)} />}</>
}
function NewRequest({ refs, onClose }: { refs: Refs; onClose: () => void }) {
  const { t, org, role } = useOrg(), nav = useNavigate(), manager = role === 'manager', homes = refs.leases.filter(l => l.status === 'active'), [b, setB] = useState(manager ? refs.live[0]?.id : homes[0]?.building_id)
  const buildings = manager ? refs.live : refs.buildings.filter(x => homes.some(h => h.building_id === x.id)), apts = refs.apartments.filter(a => a.building_id === b && (manager || homes.some(h => h.apartment_id === a.id)))
  const fields: Field[] = [{ name: 'title', label: t('title'), required: true, minLength: 3, maxLength: 140 }, { name: 'description', label: t('description'), type: 'textarea', required: true, minLength: 3, maxLength: 4000 }, { name: 'building_id', label: t('building'), type: 'select', required: true, half: true, options: buildings.map(x => [x.id, x.name]) }, { name: 'apartment_id', label: t('apartment'), type: 'select', half: true, options: [...apts.map((a): [string, string] => [a.id, a.number]), ['', t('common_area')]] },
    { name: 'category', label: t('category'), type: 'select', required: true, half: true, options: categories.map(c => [c, t(`c_${c}`)]) }, { name: 'priority', label: t('priority'), type: 'select', required: true, half: true, options: priorities.map(p => [p, t(`p_${p}`)]) }, { name: 'photos', label: t('photos'), type: 'photos', multiple: true }]
  return <FormDialog title={t('new_request')} submit={t('send')} onClose={onClose} fields={fields} initial={{ building_id: b, apartment_id: manager ? '' : homes[0]?.apartment_id, category: 'plumbing', priority: 'normal' }} onChange={(v, n) => { if (n === 'building_id') { setB(v.building_id); return { ...v, apartment_id: '' } } return v }}
    save={async ({ photos, ...v }) => {
      const blobs = await Promise.all((photos as File[]).map(shrinkPhoto)), resident_id = manager ? refs.activeByApt.get(v.apartment_id)?.resident_id ?? null : homes.find(h => h.building_id === v.building_id)!.resident_id
      const r = await db.insert('maintenance_requests', { org_id: org.id, ...v, resident_id })
      try { for (const x of blobs) { const path = `${org.id}/maintenance/${r.id}/${crypto.randomUUID()}.jpg`; await db.uploadPhoto(path, x); await db.insert('maintenance_images', { org_id: org.id, request_id: r.id, path }) } } catch (e) { console.warn(e); setTimeout(() => toast(t('photo_failed'), 'error')) }
      nav(`/maintenance/${r.id}`) }} />
}
export function RequestPage() {
  const { id } = useParams(), { t, f, org, role } = useOrg(), refs = useRefs(), act = useAct(), manager = role === 'manager', [cost, setCost] = useState(false), [text, setText] = useState('')
  const rq = useList('maintenance_requests', { eq: { id } }), ev = useList('maintenance_events', { eq: { request_id: id }, order: 'created_at' }, { refresh: 30_000 }), img = useList('maintenance_images', { eq: { request_id: id } }), staff = useList('staff', { eq: { org_id: org.id }, order: 'full_name' }, { enabled: manager }), costs = useList('expenses', { eq: { maintenance_request_id: id } }, { enabled: manager })
  if (refs.loading || rq.isPending) return <Loading />
  const r = rq.data?.[0]; if (!r) return <Panel><Empty>{t('no_results')}</Empty></Panel>
  const step = statuses.indexOf(r.status), set = (p: Record<string, unknown>) => act(() => db.update('maintenance_requests', r.id, p), t('saved'))
  return <><PageHead title={r.title} sub={<span className="flex flex-wrap items-center gap-2">{refs.place(r.building_id, r.apartment_id)}{!r.apartment_id && `, ${t('common_area')}`}<Status k={'p_' + r.priority} /></span>}><Link to="/maintenance"><Button>{t('back')}</Button></Link></PageHead>
    <Panel className="mb-4"><ol className="grid gap-3 sm:grid-cols-5">{statuses.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className={cx('border-t-4 pt-2 font-semibold', i <= step ? 'border-green text-ink' : 'border-line text-muted')}>{t(`t_${s}`)}</li>)}</ol></Panel>
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="grid gap-4"><Panel title={t('description')}><p className="whitespace-pre-line">{r.description}</p>{!!img.data?.length && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{img.data.map(i => <Photo key={i.id} path={i.path} alt={r.title} className="aspect-square w-full rounded-lg" />)}</div>}</Panel>
        <Panel title={t('progress')}><ol className="grid gap-3">{(ev.data ?? []).map(e => <li key={e.id} className={cx(e.kind === 'comment' && 'rounded-lg bg-ground p-3')}><div className="flex flex-wrap items-center gap-2 text-[14px] text-muted">{e.kind === 'status' ? <Status k={'t_' + e.status} /> : <b className="font-semibold text-ink">{e.by_management ? t('management') : refs.rm.get(r.resident_id ?? '')?.full_name ?? t('resident')}</b>}<span>{f.dateTime(e.created_at)}</span></div>{e.body && <p className="mt-1 whitespace-pre-line">{e.body}</p>}</li>)}</ol>
          {role !== 'owner' && <form className="mt-4 flex items-end gap-2" onSubmit={async e => { e.preventDefault(); if (text.trim() && await act(() => db.insert('maintenance_events', { org_id: org.id, request_id: r.id, kind: 'comment', body: text.trim() }))) setText('') }}><textarea aria-label={t('add_comment')} placeholder={t('add_comment')} rows={2} maxLength={2000} className="input" value={text} onChange={e => setText(e.target.value)} /><Button type="submit" kind="primary" disabled={!text.trim()}>{t('send')}</Button></form>}</Panel></div>
      <div className="grid gap-4">{manager && <Panel title={t('manage')}><div className="grid gap-4"><label className="grid gap-1 text-[14px] font-semibold">{t('assigned_to')}<select className="input text-[15px] font-normal" value={r.assigned_staff_id ?? ''} onChange={e => set({ assigned_staff_id: e.target.value || null })}><option value="">{t('none')}</option>{(staff.data ?? []).filter(s => s.active || s.id === r.assigned_staff_id).map(s => <option key={s.id} value={s.id}>{s.full_name} ({t(`j_${s.job}` as Key)})</option>)}</select></label>
          <label className="grid gap-1 text-[14px] font-semibold">{t('status')}<select className="input text-[15px] font-normal" value={r.status} onChange={e => set({ status: e.target.value })}>{statuses.map(s => <option key={s} value={s}>{t(`t_${s}`)}</option>)}</select></label>
          <label className="grid gap-1 text-[14px] font-semibold">{t('priority')}<select className="input text-[15px] font-normal" value={r.priority} onChange={e => set({ priority: e.target.value })}>{priorities.map(s => <option key={s} value={s}>{t(`p_${s}`)}</option>)}</select></label><Button onClick={() => setCost(true)}>{t('record_cost')}</Button></div></Panel>}
        <Panel title={t('details')}><Facts items={[[t('category'), t(`c_${r.category}` as Key)], [t('submitted_on'), f.dateTime(r.created_at)], [t('completed'), r.completed_at && f.dateTime(r.completed_at)], [t('resident'), manager && r.resident_id ? <Link className="link" to={`/residents/${r.resident_id}`}>{refs.rm.get(r.resident_id)?.full_name}</Link> : null], [t('expenses'), costs.data?.length ? f.money(costs.data.reduce((s, c) => s + c.amount, 0)) : null]]} /></Panel></div></div>
    {cost && <ExpenseDialog refs={refs} preset={{ building_id: r.building_id, apartment_id: r.apartment_id ?? '', maintenance_request_id: r.id, description: r.title }} onClose={() => setCost(false)} />}</>
}
