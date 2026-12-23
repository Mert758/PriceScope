import { useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { db, type Apartment, type Building, type Lease } from '../lib/db'
import { useOrg } from '../lib/session'
import { useAct, useList, useRefs, useRpc, type Refs } from '../lib/hooks'
import { addMonths, monthsBetween, type Key, type T } from '../lib/i18n'
import { shrinkPhoto } from '../lib/export'
import { ask, Button, DataTable, Empty, Facts, Failed, Loading, PageHead, Panel, Photo, SearchBox, Filters, Status, Tabs } from '../components/ui'
import { FormDialog, type Field } from '../components/Form'
import { Chart, EXPENSE, INCOME } from '../components/charts'
import { Elevation } from '../components/Elevation'
import { useUnitState, type Totals } from './Dashboard'
import { ChargesTable, ExpenseDialog } from './Finance'
import { RequestTable } from './Maintenance'

const kinds = ['apartment_building', 'complex', 'house', 'mixed_use', 'commercial'] as const
function BuildingDialog({ b, onClose }: { b?: Building; onClose: (createdId?: string) => void }) {
  const { t, org } = useOrg(), created = useRef<string>(undefined)
  const fields: Field[] = [{ name: 'name', label: t('name'), required: true, maxLength: 120, half: true }, { name: 'kind', label: t('type'), type: 'select', required: true, half: true, options: kinds.map(k => [k, t(`k_${k}`)]) },
    { name: 'address', label: t('address'), required: true, maxLength: 200 }, { name: 'postal_code', label: t('postal_code'), half: true, maxLength: 20 }, { name: 'city', label: t('city'), half: true, maxLength: 80 }, { name: 'country', label: t('country'), maxLength: 80 },
    { name: 'floors', label: t('floors'), type: 'int', min: 1, max: 200, half: true }, { name: 'year_built', label: t('year_built'), type: 'int', min: 1000, max: 2200, half: true }, { name: 'resident_info', label: t('resident_info'), type: 'textarea', maxLength: 4000 }, { name: 'photo', label: t('photo'), type: 'photos' }]
  return <FormDialog title={t(b ? 'edit_building' : 'add_building')} fields={fields} initial={b ?? { kind: 'apartment_building', country: org.country }} onClose={() => onClose(created.current)} save={async ({ photo, ...v }) => {
    const blob = photo[0] ? await shrinkPhoto(photo[0]) : null
    const row = { ...v, city: v.city ?? '', postal_code: v.postal_code ?? '', country: v.country ?? '' }
    const saved = b ? await db.update('buildings', b.id, row) : await db.insert('buildings', { org_id: org.id, ...row })
    if (blob) { const path = `${org.id}/buildings/${saved.id}/${crypto.randomUUID()}.jpg`; await db.uploadPhoto(path, blob); await db.update('buildings', saved.id, { image_path: path }) }
    if (!b) created.current = saved.id
  }} />
}

export function Buildings() {
  const { t, role, isAdmin } = useOrg(), refs = useRefs(), state = useUnitState(refs), [params, setParams] = useSearchParams(), nav = useNavigate()
  const [q, setQ] = useState(''), [archived, setArchived] = useState('live')
  if (refs.error) return <Failed error={refs.error} />
  if (refs.loading) return <Loading />
  if (role === 'owner') return <OwnerApartments refs={refs} />
  const rows = (archived === 'live' ? refs.live : refs.buildings.filter(b => b.archived_at)).filter(b => `${b.name} ${b.address} ${b.city}`.toLocaleLowerCase().includes(q.toLocaleLowerCase()))
  return <><PageHead title={t('buildings')}>{isAdmin && <Button kind="primary" onClick={() => setParams({ new: '1' })}><Plus size={17} />{t('add_building')}</Button>}</PageHead>
    <Filters><SearchBox value={q} onChange={setQ} />{refs.live.length < refs.buildings.length && <select aria-label={t('status')} className="input w-auto" value={archived} onChange={e => setArchived(e.target.value)}><option value="live">{t('active')}</option><option value="archived">{t('archived')}</option></select>}</Filters>
    {rows.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map(b => { const apts = refs.apartments.filter(a => a.building_id === b.id), n = apts.filter(a => state(a) !== 'vacant').length
      return <Link key={b.id} to={`/buildings/${b.id}`} className="panel flex flex-col overflow-hidden hover:border-[#9fb0c3]">
        <div className="flex h-40 items-end justify-center overflow-hidden border-b-2 border-[#b9c4d0] bg-[#e4eaf1]">{b.image_path ? <Photo path={b.image_path} alt={b.name} className="size-full" /> : <Elevation small building={b} apartments={apts} state={state} />}</div>
        <div className="p-4"><h2>{b.name}</h2><p className="text-muted">{[b.address, b.city].filter(Boolean).join(', ')}</p><p className="mt-2 font-medium">{t('occupancy_of', { n, total: apts.length })}</p></div></Link> })}</div>
      : <Panel><Empty>{q || archived !== 'live' ? t('no_results') : t('start_building')}</Empty></Panel>}
    {params.has('new') && isAdmin && <BuildingDialog onClose={id => id ? nav(`/buildings/${id}`) : setParams({})} />}</>
}

export function BuildingPage() {
  const { id } = useParams(), { t, f, org, isAdmin } = useOrg(), refs = useRefs(), act = useAct(), nav = useNavigate(), state = useUnitState(refs)
  const [open, setOpen] = useState<'edit' | 'apt' | 'many' | null>(null), [tab, setTab] = useState('apartments'), today = f.today(), from = addMonths(today, -11)
  const totals = useRpc<Totals[]>('finance_totals', { p_org: org.id, p_from: from, p_to: today, p_building: id }), requests = useList('maintenance_requests', { eq: { building_id: id }, order: 'created_at', desc: true })
  if (refs.loading) return <Loading />
  const b = refs.bm.get(id!); if (!b) return <Panel><Empty>{t('no_results')}</Empty></Panel>
  const apts = refs.apartments.filter(a => a.building_id === id), months = monthsBetween(from, today)
  const sum = (k: string, m?: string) => (totals.data ?? []).filter(r => r.kind === k && (!m || r.month === m)).reduce((s, r) => s + r.amount, 0), inc = sum('income'), exp = sum('expense')
  return <><PageHead title={b.name} sub={<>{[b.address, [b.postal_code, b.city].filter(Boolean).join(' '), b.country].filter(Boolean).join(', ')} {b.archived_at && <Status k="l_ended" />}</>}>
    <Button onClick={() => setOpen('edit')}>{t('edit')}</Button>
    {isAdmin && <Button onClick={() => act(() => db.update('buildings', b.id, { archived_at: b.archived_at ? null : new Date().toISOString() }), t('saved'))}>{t(b.archived_at ? 'restore' : 'archive')}</Button>}
    {isAdmin && <Button onClick={async () => { if (await ask(t, t('delete_confirm', { name: b.name }), t('delete')) && await act(() => db.remove('buildings', b.id), t('deleted'))) nav('/buildings') }}>{t('delete')}</Button>}</PageHead>
    <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
      <Panel title={t('elevation')} action={<span className="flex gap-2"><Button small onClick={() => setOpen('many')}>{t('add_many')}</Button><Button small kind="primary" onClick={() => setOpen('apt')}>{t('add_apartment')}</Button></span>}>
        {apts.length ? <Elevation building={b} apartments={apts} state={state} /> : <Empty>{t('no_apartments')}</Empty>}</Panel>
      <div className="grid gap-4">{b.image_path && <Photo path={b.image_path} alt={b.name} className="panel h-52 w-full" />}
        <Panel title={t('performance')}><p className="-mt-2 mb-3 text-[14px] text-muted">{t('last_12')}</p><Facts items={[[t('income'), <b className="font-semibold">{f.money(inc)}</b>], [t('expenses'), <b className="font-semibold">{f.money(exp)}</b>], [t('balance'), <b className="font-semibold" dir="ltr">{f.money(inc - exp)}</b>], [t('occupancy'), t('occupancy_of', { n: apts.filter(a => state(a) !== 'vacant').length, total: apts.length })]]} /></Panel>
        <Panel title={t('details')}><Facts items={[[t('type'), t(`k_${b.kind}` as Key)], [t('floors'), b.floors], [t('year_built'), b.year_built], [t('resident_info'), b.resident_info]]} /></Panel></div>
    </div>
    <div className="mt-6"><Tabs value={tab} onChange={setTab} items={[['apartments', t('apartments')], ['finance', t('finance')], ['maintenance', t('maintenance')]]} /></div>
    {tab === 'apartments' ? <Panel flush><AptTable refs={refs} rows={apts} /></Panel> : tab === 'finance' ? <Panel><Chart title={t('income_expenses')} sub={t('last_12')} format={n => f.money(n)} axis={f.moneyAxis} series={[{ key: 'income', label: t('income'), color: INCOME }, { key: 'expense', label: t('expenses'), color: EXPENSE }]} data={months.map(m => ({ label: f.month(m, true), full: f.month(m), income: sum('income', m), expense: sum('expense', m) }))} /></Panel>
      : <Panel flush><RequestTable rows={requests.data ?? []} refs={refs} /></Panel>}
    {open === 'edit' && <BuildingDialog b={b} onClose={() => setOpen(null)} />}
    {open === 'apt' && <ApartmentDialog building={b} refs={refs} onClose={() => setOpen(null)} />}
    {open === 'many' && <FormDialog title={t('add_many')} onClose={() => setOpen(null)} submit={t('create')} initial={{ from: 1, to: b.floors ?? 3, per: 2 }} fields={[{ name: 'from', label: `${t('floor')}: ${t('from')}`, type: 'int', required: true, min: 0, max: 99, half: true }, { name: 'to', label: `${t('floor')}: ${t('to')}`, type: 'int', required: true, min: 0, max: 99, half: true }, { name: 'per', label: t('per_floor'), type: 'int', required: true, min: 1, max: 30, hint: t('add_many_hint') }, { name: 'target_rent', label: t('target_rent'), type: 'number', min: 0 }]}
      check={v => v.to < v.from ? { to: t('v_min', { n: v.from }) } : {} as Record<string, string>} save={async v => { const have = new Set(apts.map(a => a.number)); for (let fl = v.from; fl <= v.to; fl++) for (let u = 1; u <= v.per; u++) { const number = `${fl || ''}${String(u).padStart(2, '0')}`; if (!have.has(number)) await db.insert('apartments', { org_id: org.id, building_id: b.id, floor: fl, number, target_rent: v.target_rent }) } }} />}
  </>
}
function AptTable({ refs, rows }: { refs: Refs; rows: Apartment[] }) {
  const { t, f } = useOrg(), nav = useNavigate(), state = useUnitState(refs)
  return <DataTable rows={rows} rowKey={a => a.id} empty={t('no_apartments')} onRow={a => nav(`/apartments/${a.id}`)} pageSize={50} columns={[
    { head: t('number'), cell: a => <Link className="link" to={`/apartments/${a.id}`}>{a.number}</Link> }, { head: t('floor'), wide: true, cell: a => a.floor },
    { head: t('resident'), cell: a => { const l = refs.activeByApt.get(a.id); return l ? refs.rm.get(l.resident_id)?.full_name ?? t('occupied') : <span className="text-muted">{t('vacant')}</span> } },
    { head: t('owner'), wide: true, cell: a => refs.om.get(a.owner_id ?? '')?.full_name }, { head: t('rent'), num: true, cell: a => { const l = refs.activeByApt.get(a.id); return l ? f.money(l.rent_amount) : <span className="text-muted">{a.target_rent != null && f.money(a.target_rent)}</span> } },
    { head: t('payments'), cell: a => state(a) === 'overdue' ? <Status k="s_overdue" /> : null }]} />
}
function ApartmentDialog({ building, a, refs, onClose }: { building: Building; a?: Apartment; refs: Refs; onClose: () => void }) {
  const { t, org } = useOrg()
  return <FormDialog title={t(a ? 'edit_apartment' : 'add_apartment')} onClose={onClose} initial={a ?? { floor: 1 }} fields={[{ name: 'number', label: t('number'), required: true, maxLength: 20, half: true }, { name: 'floor', label: t('floor'), type: 'int', required: true, min: -10, max: 200, half: true },
    { name: 'bedrooms', label: t('bedrooms'), type: 'int', min: 0, max: 50, half: true }, { name: 'bathrooms', label: t('bathrooms'), type: 'int', min: 0, max: 50, half: true }, { name: 'area_sqm', label: t('area'), type: 'number', min: 1, max: 99999, half: true }, { name: 'target_rent', label: t('target_rent'), type: 'number', min: 0, half: true },
    { name: 'owner_id', label: t('owner'), type: 'select', options: refs.owners.map(o => [o.id, o.full_name]) }, { name: 'description', label: t('description'), type: 'textarea', maxLength: 2000 }]}
    save={v => a ? db.update('apartments', a.id, v) : db.insert('apartments', { org_id: org.id, building_id: building.id, ...v })} />
}
const leaseFields = (t: T): Field[] => [{ name: 'start_date', label: t('start_date'), type: 'date', required: true, half: true }, { name: 'end_date', label: t('end_date'), type: 'date', half: true, hint: t('open_ended') }, { name: 'rent_amount', label: t('rent'), type: 'number', required: true, min: 0, half: true }, { name: 'fee_amount', label: t('fee'), type: 'number', required: true, min: 0, half: true },
  { name: 'deposit_amount', label: t('deposit'), type: 'number', required: true, min: 0, half: true }, { name: 'due_day', label: t('due_day'), type: 'int', required: true, min: 1, max: 28, half: true }]
const endCheck = (t: T) => (v: Record<string, any>): Record<string, string> => v.end_date && v.end_date < v.start_date ? { end_date: t('v_end') } : {}
export function LeaseDialog({ apartment, lease, refs, onClose }: { apartment: Apartment; lease?: Lease; refs: Refs; onClose: () => void }) {
  const { t, f, org } = useOrg()
  if (lease) return <FormDialog title={t('edit_lease')} onClose={onClose} initial={lease} check={endCheck(t)} fields={leaseFields(t)} save={v => db.update('leases', lease.id, v)} />
  return <FormDialog title={t('add_lease')} onClose={onClose} initial={{ resident_id: refs.residents.length ? '' : 'new', start_date: f.today(), rent_amount: apartment.target_rent ?? '', fee_amount: 0, deposit_amount: 0, due_day: 1 }} check={endCheck(t)}
    fields={[{ name: 'resident_id', label: t('resident'), type: 'select', required: true, options: [['new', t('add_resident')], ...refs.residents.map((r): [string, string] => [r.id, r.full_name + (refs.activeByRes.has(r.id) ? ` (${refs.place(refs.activeByRes.get(r.id)!.building_id, refs.activeByRes.get(r.id)!.apartment_id)})` : '')])] },
      { name: 'full_name', label: t('full_name'), required: true, show: v => v.resident_id === 'new', maxLength: 120 }, { name: 'email', label: t('email'), type: 'email', half: true, show: v => v.resident_id === 'new' }, { name: 'phone', label: t('phone'), half: true, maxLength: 40, show: v => v.resident_id === 'new' }, ...leaseFields(t)]}
    save={async ({ full_name, email, phone, ...v }) => {
      if (refs.activeByApt.has(apartment.id) && v.start_date <= f.today()) throw Object.assign(new Error(), { code: 'leases_one_active' })
      if (v.resident_id === 'new') v.resident_id = (await db.insert('residents', { org_id: org.id, full_name, email, phone })).id
      await db.insert('leases', { org_id: org.id, building_id: apartment.building_id, apartment_id: apartment.id, ...v, status: v.start_date > f.today() ? 'upcoming' : 'active' }) }} />
}
export function ApartmentPage() {
  const { id } = useParams(), { t, f, role } = useOrg(), refs = useRefs(), act = useAct(), nav = useNavigate(), [open, setOpen] = useState<string | null>(null), [tab, setTab] = useState('payments')
  const charges = useList('charge_balances', { eq: { apartment_id: id }, order: 'due_date', desc: true }), requests = useList('maintenance_requests', { eq: { apartment_id: id }, order: 'created_at', desc: true })
  if (refs.loading) return <Loading />
  const a = refs.am.get(id!), b = a && refs.bm.get(a.building_id); if (!a || !b) return <Panel><Empty>{t('no_results')}</Empty></Panel>
  const manager = role === 'manager', leases = refs.leases.filter(l => l.apartment_id === id), l = refs.activeByApt.get(a.id), r = l && refs.rm.get(l.resident_id)
  return <><PageHead title={`${t('apartment')} ${a.number}`} sub={manager ? <Link className="link" to={`/buildings/${b.id}`}>{b.name}</Link> : `${b.name}, ${b.address}`}>{manager && <><Button onClick={() => setOpen('edit')}>{t('edit')}</Button><Button onClick={() => setOpen('expense')}>{t('add_expense')}</Button>
    <Button onClick={async () => { if (await ask(t, t('delete_confirm', { name: `${b.name}, ${a.number}` }), t('delete')) && await act(() => db.remove('apartments', a.id), t('deleted'))) nav(`/buildings/${b.id}`) }}>{t('delete')}</Button></>}</PageHead>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title={t('lease')} action={manager && <span className="flex gap-2">{l && <><Button small onClick={() => setOpen('lease')}>{t('edit')}</Button><Button small onClick={() => setOpen('end')}>{t('end_lease')}</Button></>}<Button small kind={l ? 'plain' : 'primary'} onClick={() => setOpen('new')}>{t('add_lease')}</Button></span>}>
        {l ? <Facts items={[[t('resident'), r && <Link className="link" to={`/residents/${r.id}`}>{r.full_name}</Link>], [t('start_date'), f.date(l.start_date)], [t('end_date'), l.end_date ? f.date(l.end_date) : t('open_ended')], [t('rent'), f.money(l.rent_amount)], [t('fee'), f.money(l.fee_amount)], [t('deposit'), f.money(l.deposit_amount)], [t('due_day'), l.due_day]]} /> : <Empty>{t('vacant')}</Empty>}</Panel>
      <Panel title={t('details')}><Facts items={[[t('owner'), refs.om.get(a.owner_id ?? '')?.full_name ?? t('none')], [t('floor'), a.floor], [t('bedrooms'), a.bedrooms], [t('bathrooms'), a.bathrooms], [t('area'), a.area_sqm && f.num(a.area_sqm)], [t('target_rent'), a.target_rent != null && f.money(a.target_rent)], [t('description'), a.description]]} /></Panel></div>
    <div className="mt-6"><Tabs value={tab} onChange={setTab} items={[['payments', t('payments')], ['maintenance', t('maintenance')], ['leases', t('leases')]]} /></div>
    <Panel flush>{tab === 'payments' ? <ChargesTable rows={charges.data ?? []} refs={refs} hidePlace /> : tab === 'maintenance' ? <RequestTable rows={requests.data ?? []} refs={refs} />
      : <DataTable rows={leases} rowKey={x => x.id} empty={t('no_lease')} columns={[...(manager ? [{ head: t('resident'), cell: (x: Lease) => <Link className="link" to={`/residents/${x.resident_id}`}>{refs.rm.get(x.resident_id)?.full_name}</Link> }] : []), { head: t('start_date'), cell: x => f.date(x.start_date) }, { head: t('end_date'), cell: x => x.end_date ? f.date(x.end_date) : t('open_ended') }, { head: t('rent'), num: true, cell: x => f.money(x.rent_amount) }, { head: t('status'), cell: x => <Status k={'l_' + x.status} /> }]} />}</Panel>
    {open === 'edit' && <ApartmentDialog building={b} a={a} refs={refs} onClose={() => setOpen(null)} />}{open === 'lease' && l && <LeaseDialog apartment={a} lease={l} refs={refs} onClose={() => setOpen(null)} />}{open === 'new' && <LeaseDialog apartment={a} refs={refs} onClose={() => setOpen(null)} />}{open === 'expense' && <ExpenseDialog refs={refs} preset={{ building_id: b.id, apartment_id: a.id }} onClose={() => setOpen(null)} />}
    {open === 'end' && l && <FormDialog title={t('end_lease')} submit={t('end_lease')} onClose={() => setOpen(null)} initial={{ end_date: f.today() }} fields={[{ name: 'end_date', label: t('end_date'), type: 'date', required: true }]} check={(v): Record<string, string> => v.end_date < l.start_date ? { end_date: t('v_end') } : {}} save={v => db.update('leases', l.id, { ...v, ...(v.end_date <= f.today() ? { status: 'ended' } : {}) })} />}
  </>
}
function OwnerApartments({ refs }: { refs: Refs }) {
  const { t, f } = useOrg(), nav = useNavigate(), mine = new Set(refs.owners.map(o => o.id))
  return <><PageHead title={t('my_apartments')} /><Panel flush><DataTable rows={refs.apartments.filter(a => a.owner_id && mine.has(a.owner_id))} rowKey={a => a.id} empty={t('no_apartments_owner')} onRow={a => nav(`/apartments/${a.id}`)} columns={[{ head: t('building'), cell: a => refs.bm.get(a.building_id)?.name }, { head: t('apartment'), cell: a => <Link className="link" to={`/apartments/${a.id}`}>{a.number}</Link> }, { head: t('area'), wide: true, num: true, cell: a => a.area_sqm && f.num(a.area_sqm) }, { head: t('rent'), num: true, cell: a => { const l = refs.activeByApt.get(a.id); return l && f.money(l.rent_amount) } }, { head: t('status'), cell: a => refs.activeByApt.has(a.id) ? t('occupied') : t('vacant') }]} /></Panel></>
}
