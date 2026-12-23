import { Link } from 'react-router'
import { useOrg } from '../lib/session'
import { useList, useRefs, useRpc, type Refs } from '../lib/hooks'
import { addMonths, monthsBetween, type Key } from '../lib/i18n'
import type { Transaction } from '../lib/db'
import { Button, DataTable, Empty, Failed, Loading, PageHead, Panel, Status } from '../components/ui'
import { Chart, EXPENSE, INCOME, Meter } from '../components/charts'
import { Elevation } from '../components/Elevation'
import { NoticeList } from './Communication'
import { OwnerHome, ResidentHome } from './Portal'

export interface Totals { month: string; building_id: string; kind: 'income' | 'expense'; category: string; amount: number; count: number }
interface Dash { month: string; today: string; buildings: number; apartments: number; occupied: number; income: number; expenses: number; outstanding: number; overdue: number; overdue_count: number; charged: number; collected: number; open_requests: number; urgent_requests: number }

export function useUnitState(refs: Refs) {
  const { org } = useOrg()
  const overdue = new Set((useList('charge_balances', { eq: { org_id: org.id, status: 'overdue' } }).data ?? []).map(c => c.apartment_id))
  return (a: { id: string }) => !refs.activeByApt.has(a.id) ? 'vacant' as const : overdue.has(a.id) ? 'overdue' as const : 'occupied' as const
}
export function Dashboard() { const { role } = useOrg(); return role === 'manager' ? <ManagerHome /> : role === 'owner' ? <OwnerHome /> : <ResidentHome /> }

function ManagerHome() {
  const { t, f, org, profile, isAdmin } = useOrg(), refs = useRefs(), eq = { org_id: org.id }
  const d = useRpc<Dash>('dashboard', { p_org: org.id }), today = f.today(), from = addMonths(today, -11)
  const totals = useRpc<Totals[]>('finance_totals', { p_org: org.id, p_from: from, p_to: today })
  const tx = useList('transactions', { eq, order: 'occurred_on', desc: true, limit: 6 }), req = useList('maintenance_requests', { eq, order: 'created_at', desc: true, limit: 5 })
  const due = useList('charge_balances', { eq: { ...eq, status: 'pending' }, order: 'due_date', limit: 5 }), state = useUnitState(refs)
  if (d.error || refs.error) return <Failed error={d.error ?? refs.error} />
  if (d.isPending || refs.loading) return <Loading />
  const x = d.data
  if (!refs.live.length) return <><PageHead title={t('hello', { name: profile!.full_name.split(' ')[0] || profile!.email })} /><Panel><Empty action={isAdmin && <Link to="/buildings?new=1"><Button kind="primary">{t('add_building')}</Button></Link>}>{t('start_building')}</Empty></Panel></>
  const months = monthsBetween(from, today), sum = (m: string, k: string) => (totals.data ?? []).filter(r => r.month === m && r.kind === k).reduce((s, r) => s + r.amount, 0)
  const Fig = ({ label, value, note, to, bad }: { label: Key; value: string; note?: string; to: string; bad?: boolean }) => <Link to={to} className="block min-w-0 border-line px-4 py-3.5 hover:bg-ground sm:px-5"><div className="text-[14px] text-muted">{t(label)}</div><div className="text-[23px] leading-tight font-semibold tracking-[-.01em] break-words">{value}</div>{note && <div className={bad ? 'text-[13.5px] font-medium text-red' : 'text-[13.5px] text-muted'}>{note}</div>}</Link>
  return <>
    <PageHead title={t('hello', { name: profile!.full_name.split(' ')[0] || profile!.email })} sub={f.date(today)} />
    <div className="grid gap-4 lg:grid-cols-[1.12fr_1fr]">
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-line border-b border-line rtl:divide-x-reverse"><Fig label="buildings" value={f.num(x.buildings)} to="/buildings" /><Fig label="apartments" value={f.num(x.apartments)} to="/buildings" /><Fig label="occupied" value={f.num(x.occupied)} note={`${f.num(x.apartments - x.occupied)} ${t('vacant').toLocaleLowerCase()}`} to="/buildings" /></div>
        <div className="flex gap-3 overflow-x-auto px-4 pt-5 sm:px-5">{refs.live.slice(0, 8).map(b => { const apts = refs.apartments.filter(a => a.building_id === b.id), n = apts.filter(a => state(a) !== 'vacant').length
          return <Link key={b.id} to={`/buildings/${b.id}`} className="group flex min-w-24 flex-1 flex-col justify-end"><div className="flex flex-1 items-end justify-center border-b-2 border-[#b9c4d0]"><div className="w-fit transition-transform group-hover:-translate-y-0.5"><Elevation small building={b} apartments={apts} state={state} /></div></div>
            <div className="py-3 text-center text-[14px]"><b className="block truncate font-semibold">{b.name}</b><span className="text-muted">{t('occupancy_of', { n, total: apts.length })}</span></div></Link> })}</div>
      </section>
      <section className="panel grid content-start overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-line border-b border-line rtl:divide-x-reverse"><Fig label="income_month" value={f.moneyShort(x.income)} to="/finance/transactions" /><Fig label="expenses_month" value={f.moneyShort(x.expenses)} to="/finance/expenses" /></div>
        <div className="grid grid-cols-2 divide-x divide-line border-b border-line rtl:divide-x-reverse"><Fig label="outstanding" value={f.moneyShort(x.outstanding)} note={x.overdue > 0 ? t('overdue_part', { amount: f.moneyShort(x.overdue) }) : undefined} bad to="/finance" /><Fig label="open_requests" value={f.num(x.open_requests)} note={x.urgent_requests ? t('urgent_part', { n: x.urgent_requests }) : undefined} bad to="/maintenance" /></div>
        <div className="p-4 sm:p-5"><div className="mb-2 flex items-baseline justify-between"><h2>{t('collected_month')}</h2><b className="text-[23px] font-semibold">{x.charged ? f.percent(x.collected / x.charged) : t('none')}</b></div>
          <Meter value={x.charged ? x.collected / x.charged : 0} label={t('collected_month')} /><p className="mt-2 text-[14px] text-muted">{t('collected_of', { paid: f.moneyShort(x.collected), total: f.moneyShort(x.charged) })}</p></div>
      </section>
      <Panel className="lg:col-span-2"><Chart title={t('income_expenses')} sub={t('last_12')} format={n => f.money(n)} axis={f.moneyAxis} series={[{ key: 'income', label: t('income'), color: INCOME }, { key: 'expense', label: t('expenses'), color: EXPENSE }]}
        data={months.map(m => ({ label: f.month(m, true), full: f.month(m), income: sum(m, 'income'), expense: sum(m, 'expense') }))} /></Panel>
      <Panel flush title={t('recent_requests')} action={<Link className="link" to="/maintenance">{t('view_all')}</Link>}>
        {req.data?.length ? <ul>{req.data.map(r => <li key={r.id}><Link to={`/maintenance/${r.id}`} className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 hover:bg-ground sm:px-5"><span className="min-w-0"><b className="block truncate font-semibold">{r.title}</b><span className="text-[14px] text-muted">{refs.place(r.building_id, r.apartment_id)}</span></span><Status k={'t_' + r.status} /></Link></li>)}</ul> : <Empty>{t('no_requests')}</Empty>}</Panel>
      <Panel flush title={t('upcoming_payments')} action={<Link className="link" to="/finance">{t('view_all')}</Link>}>
        {due.data?.length ? <ul>{due.data.map(c => <li key={c.id}><Link to={`/residents/${c.resident_id}`} className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 hover:bg-ground sm:px-5"><span className="min-w-0"><b className="block truncate font-semibold">{refs.rm.get(c.resident_id)?.full_name}</b><span className="text-[14px] text-muted">{t(`c_${c.kind}`)}, {refs.place(c.building_id, c.apartment_id)}</span></span><span className="text-end"><b className="block font-semibold">{f.money(c.balance)}</b><span className="text-[14px] text-muted">{f.date(c.due_date)}</span></span></Link></li>)}</ul> : <Empty>{t('nothing_due')}</Empty>}</Panel>
      <Panel flush title={t('recent_transactions')} action={<Link className="link" to="/finance/transactions">{t('view_all')}</Link>}><TxTable rows={tx.data ?? []} refs={refs} /></Panel>
      <Panel flush title={t('recent_notifications')} action={<Link className="link" to="/notifications">{t('view_all')}</Link>}><NoticeList limit={6} /></Panel>
    </div></>
}
export function TxTable({ rows, refs }: { rows: Transaction[]; refs: Refs }) {
  const { t, f } = useOrg()
  return <DataTable rows={rows} rowKey={r => r.id} empty={t('no_transactions')} columns={[{ head: t('date'), cell: r => <span className="whitespace-nowrap">{f.date(r.occurred_on)}</span> }, { head: t('category'), cell: r => <><span className="block">{t(`c_${r.category}` as Key)}</span><span className="text-[13.5px] text-muted">{refs.place(r.building_id, r.apartment_id)}</span></> }, { head: t('amount'), num: true, cell: r => <Signed tx={r} /> }]} />
}
export const Signed = ({ tx }: { tx: Transaction }) => { const { f } = useOrg(); return <span dir="ltr" className={tx.kind === 'income' ? 'font-semibold text-green' : 'font-semibold'}>{tx.kind === 'income' ? '+' : '−'}{f.money(tx.amount)}</span> }
