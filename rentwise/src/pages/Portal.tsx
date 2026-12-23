import { useState } from 'react'
import { Link } from 'react-router'
import { useOrg } from '../lib/session'
import { useList, useRefs } from '../lib/hooks'
import { addMonths, monthsBetween, type Key } from '../lib/i18n'
import { downloadCsv, savePdf } from '../lib/export'
import { Button, DataTable, DatePick, Empty, Facts, Filters, Loading, PageHead, Panel, Photo, Status } from '../components/ui'
import { Chart, INCOME } from '../components/charts'
import { ChargesTable } from './Finance'
import { RequestTable } from './Maintenance'
import { NoticeList } from './Communication'
import { Signed } from './Dashboard'

const Big = ({ label, value, note }: { label: string; value: string; note?: string }) => <div className="px-4 py-4 sm:px-5"><div className="text-[14px] text-muted">{label}</div><div className="text-[24px] leading-tight font-semibold break-words">{value}</div>{note && <div className="text-[14px] text-muted">{note}</div>}</div>

export function OwnerHome() {
  const { t, f, org, profile } = useOrg(), refs = useRefs(), today = f.today(), from = addMonths(today, -11), mine = refs.owners.map(o => o.id), apts = refs.apartments.filter(a => a.owner_id && mine.includes(a.owner_id))
  const tx = useList('transactions', { eq: { org_id: org.id }, gte: { occurred_on: from } }), charges = useList('charge_balances', { eq: { org_id: org.id, status: 'overdue' } }), rq = useList('maintenance_requests', { eq: { org_id: org.id }, order: 'created_at', desc: true })
  if (refs.loading) return <Loading />
  if (!apts.length) return <><PageHead title={t('hello', { name: profile!.full_name.split(' ')[0] })} /><Panel><Empty>{t('no_apartments_owner')}</Empty></Panel></>
  const rent = (tx.data ?? []).filter(x => x.kind === 'income' && x.category === 'rent'), own = new Set(apts.map(a => a.id)), sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0), open = (charges.data ?? []).filter(c => own.has(c.apartment_id))
  return <><PageHead title={t('hello', { name: profile!.full_name.split(' ')[0] })} sub={f.date(today)} />
    <section className="panel mb-4 grid divide-line sm:grid-cols-2 sm:divide-x lg:grid-cols-4 rtl:sm:divide-x-reverse"><Big label={t('my_apartments')} value={f.num(apts.length)} note={t('occupancy_of', { n: apts.filter(a => refs.activeByApt.has(a.id)).length, total: apts.length })} /><Big label={t('income_12')} value={f.moneyShort(sum(rent))} /><Big label={t('s_overdue')} value={f.moneyShort(open.reduce((s, c) => s + c.balance, 0))} /><Big label={t('open_requests')} value={f.num((rq.data ?? []).filter(r => r.status !== 'completed').length)} /></section>
    <div className="grid gap-4 lg:grid-cols-2"><Panel className="lg:col-span-2"><Chart title={t('income_12')} format={n => f.money(n)} axis={f.moneyAxis} series={[{ key: 'v', label: t('c_rent'), color: INCOME }]} data={monthsBetween(from, today).map(m => ({ label: f.month(m, true), full: f.month(m), v: sum(rent.filter(x => x.occurred_on.slice(0, 7) === m.slice(0, 7))) }))} /></Panel>
      <Panel flush title={t('recent_requests')}><RequestTable rows={(rq.data ?? []).slice(0, 5)} refs={refs} /></Panel><Panel flush title={t('recent_notifications')}><NoticeList limit={6} /></Panel></div></>
}
export function Statements() {
  const { t, f, org, profile, has } = useOrg(), refs = useRefs(), today = f.today(), [from, setFrom] = useState(today.slice(0, 4) + '-01-01'), [to, setTo] = useState(today), ok = !!from && !!to
  const tx = useList('transactions', { eq: { org_id: org.id }, gte: { occurred_on: from }, lte: { occurred_on: to }, order: 'occurred_on', desc: true }, { enabled: ok }), exp = useList('expenses', { eq: { org_id: org.id }, gte: { spent_on: from }, lte: { spent_on: to }, order: 'spent_on', desc: true }, { enabled: ok })
  if (refs.loading || tx.isPending) return <Loading />
  const rows = tx.data ?? [], sum = (k: string) => rows.filter(x => x.kind === k).reduce((s, x) => s + x.amount, 0), shared = (exp.data ?? []).filter(e => !e.apartment_id), title = `${t('statements')} ${from} – ${to}`
  return <><PageHead title={t('statements')} sub={<span className="print-only">{org.name}, {profile!.full_name}, {f.date(from)} – {f.date(to)}</span>}>{has('exports') && <Button onClick={() => downloadCsv(`rentwise-${title}`, [t('date'), t('apartment'), t('category'), t('description'), t('amount')], rows.map(x => [x.occurred_on, refs.place(x.building_id, x.apartment_id), t(`c_${x.category}` as Key), x.description, x.kind === 'income' ? x.amount : -x.amount]))}>{t('export_csv')}</Button>}<Button onClick={() => savePdf(title)}>{t('export_pdf')}</Button></PageHead>
    <Filters><DatePick label={t('from')} value={from} onChange={setFrom} /><DatePick label={t('to')} value={to} onChange={setTo} /></Filters>
    <section className="panel mb-4 grid sm:grid-cols-3"><Big label={t('income')} value={f.money(sum('income'))} /><Big label={t('expenses')} value={f.money(sum('expense'))} /><Big label={t('balance')} value={f.money(sum('income') - sum('expense'))} /></section>
    <Panel flush title={t('my_apartments')} className="mb-4"><DataTable rows={rows} rowKey={x => x.id} pageSize={200} empty={t('no_data')} columns={[{ head: t('date'), cell: x => f.date(x.occurred_on) }, { head: t('apartment'), cell: x => refs.place(x.building_id, x.apartment_id) }, { head: t('category'), wide: true, cell: x => t(`c_${x.category}` as Key) }, { head: t('amount'), num: true, cell: x => <Signed tx={x} /> }]} /></Panel>
    <Panel flush title={t('building_expenses')}><p className="px-4 pb-2 text-[14px] text-muted sm:px-5">{t('building_expenses_hint')}</p><DataTable rows={shared} rowKey={x => x.id} pageSize={200} empty={t('no_data')} columns={[{ head: t('date'), cell: x => f.date(x.spent_on) }, { head: t('building'), cell: x => refs.bm.get(x.building_id)?.name }, { head: t('category'), cell: x => <>{t(`c_${x.category}` as Key)}<span className="block text-[13.5px] text-muted">{x.description}</span></> }, { head: t('amount'), num: true, cell: x => f.money(x.amount) }]} /></Panel></>
}
export function ResidentHome() {
  const { t, f, org, profile } = useOrg(), refs = useRefs(), charges = useList('charge_balances', { eq: { org_id: org.id }, order: 'due_date' }), rq = useList('maintenance_requests', { eq: { org_id: org.id }, order: 'created_at', desc: true }), ann = useList('announcements', { eq: { org_id: org.id }, order: 'created_at', desc: true, limit: 3 })
  if (refs.loading) return <Loading />
  const l = refs.leases.find(x => x.status === 'active'), open = (charges.data ?? []).filter(c => c.balance > 0), next = open[0], owed = open.reduce((s, c) => s + c.balance, 0)
  return <><PageHead title={t('hello', { name: profile!.full_name.split(' ')[0] })} sub={l ? `${refs.place(l.building_id, l.apartment_id)}, ${refs.bm.get(l.building_id)?.address}` : t('no_lease')}>{l && <Link to="/maintenance"><Button>{t('new_request')}</Button></Link>}<Link to="/messages"><Button>{t('contact_management')}</Button></Link></PageHead>
    {ann.data?.filter(a => a.kind === 'emergency' && Date.now() - Date.parse(a.created_at) < 7 * 864e5).map(a => <Link key={a.id} to="/announcements" className="mb-4 block rounded-xl border border-red bg-red-soft p-4 text-red"><b>{a.title}</b><span className="block">{a.body}</span></Link>)}
    <section className="panel mb-4 grid sm:grid-cols-2"><Big label={t('you_owe')} value={owed ? f.money(owed) : t('all_paid')} note={open.some(c => c.status === 'overdue') ? t('s_overdue') : undefined} />{next && <Big label={t('next_payment')} value={f.money(next.balance)} note={`${t(`c_${next.kind}`)}, ${f.date(next.due_date)}`} />}</section>
    <div className="grid gap-4 lg:grid-cols-2"><Panel flush title={t('maintenance')} action={<Link className="link" to="/maintenance">{t('view_all')}</Link>}><RequestTable rows={(rq.data ?? []).slice(0, 4)} refs={refs} /></Panel><Panel flush title={t('recent_notifications')} action={<Link className="link" to="/notifications">{t('view_all')}</Link>}><NoticeList limit={5} /></Panel>
      <Panel title={t('announcements')} className="lg:col-span-2" action={<Link className="link" to="/announcements">{t('view_all')}</Link>}>{ann.data?.length ? <ul className="grid gap-3">{ann.data.map(a => <li key={a.id} className="flex flex-wrap items-baseline gap-x-3"><b className="font-semibold">{a.title}</b><span className="text-[14px] text-muted">{f.date(a.created_at)}</span><Status k={'a_' + a.kind} /></li>)}</ul> : <Empty>{t('no_announcements')}</Empty>}</Panel></div></>
}
export function MyPayments() {
  const { t, f, org } = useOrg(), refs = useRefs(), q = useList('charge_balances', { eq: { org_id: org.id }, order: 'due_date', desc: true })
  if (refs.loading || q.isPending) return <Loading />
  const rows = q.data ?? []
  return <><PageHead title={t('my_payments')} sub={t('pay_note')} /><section className="panel mb-4 grid sm:grid-cols-2"><Big label={t('you_owe')} value={f.money(rows.reduce((s, c) => s + c.balance, 0))} /><Big label={t('paid')} value={f.money(rows.reduce((s, c) => s + c.paid_amount, 0))} /></section><Panel flush><ChargesTable rows={rows} refs={refs} hidePlace /></Panel></>
}
export function MyBuilding() {
  const { t, f, org } = useOrg(), refs = useRefs()
  if (refs.loading) return <Loading />
  return <><PageHead title={t('my_building')} />{refs.leases.filter(l => l.status === 'active').map(l => { const b = refs.bm.get(l.building_id), a = refs.am.get(l.apartment_id); return b && <div key={l.id} className="mb-4 grid items-start gap-4 lg:grid-cols-2">
    <Panel title={b.name}>{b.image_path && <Photo path={b.image_path} alt={b.name} className="mb-4 h-52 w-full rounded-lg" />}<Facts items={[[t('address'), `${b.address}, ${b.postal_code} ${b.city}`], [t('type'), t(`k_${b.kind}` as Key)], [t('year_built'), b.year_built], [t('resident_info'), b.resident_info]]} /></Panel>
    <div className="grid gap-4"><Panel title={`${t('apartment')} ${a?.number}`}><Facts items={[[t('floor'), a?.floor], [t('area'), a?.area_sqm], [t('start_date'), f.date(l.start_date)], [t('end_date'), l.end_date ? f.date(l.end_date) : t('open_ended')], [t('rent'), f.money(l.rent_amount)], [t('fee'), f.money(l.fee_amount)]]} /></Panel>
      <Panel title={t('management')}><Facts items={[[t('name'), org.name], [t('phone'), org.contact_phone], [t('email'), org.contact_email], [t('address'), org.contact_address]]} /><Link to="/messages"><Button className="mt-4">{t('contact_management')}</Button></Link></Panel></div></div> })}
    {!refs.leases.some(l => l.status === 'active') && <Panel><Empty>{t('no_lease')}</Empty></Panel>}</>
}
