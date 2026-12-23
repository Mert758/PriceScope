import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, type Charge, type Expense, type Payment, type Transaction } from '../lib/db'
import { useOrg } from '../lib/session'
import { useAct, useList, useRefs, type Refs } from '../lib/hooks'
import { addMonths, monthEnd, monthStart, type Key } from '../lib/i18n'
import { downloadCsv } from '../lib/export'
import { ask, Button, DataTable, DatePick, Dialog, Facts, Failed, Filters, Loading, PageHead, Panel, Pick, SearchBox, Status, Tabs, toast } from '../components/ui'
import { FormBody, FormDialog, type Field, type Values } from '../components/Form'
import { Signed } from './Dashboard'

export const expenseCategories = ['electricity', 'water', 'cleaning', 'security', 'repairs', 'maintenance', 'salaries', 'other'] as const
const methods = ['bank_transfer', 'cash', 'card', 'cheque', 'direct_debit', 'other'] as const

export function ExpenseDialog({ refs, e, preset, onClose }: { refs: Refs; e?: Expense; preset?: Values; onClose: () => void }) {
  const { t, f, org } = useOrg(), building = e?.building_id ?? preset?.building_id ?? (refs.live.length === 1 ? refs.live[0].id : ''), [b, setB] = useState<string>(building)
  return <FormDialog title={t(e ? 'edit_expense' : 'add_expense')} onClose={onClose} initial={e ?? { spent_on: f.today(), shared_with_owners: true, building_id: building, category: 'repairs', ...preset }} onChange={(v, n) => { if (n === 'building_id') { setB(v.building_id); return { ...v, apartment_id: '' } } return v }}
    fields={[{ name: 'building_id', label: t('building'), type: 'select', required: true, half: true, options: refs.buildings.map(x => [x.id, x.name]) }, { name: 'apartment_id', label: t('apartment'), type: 'select', half: true, options: [['', t('whole_building')], ...refs.apartments.filter(a => a.building_id === b).map((a): [string, string] => [a.id, a.number])] },
      { name: 'category', label: t('category'), type: 'select', required: true, half: true, options: expenseCategories.map(c => [c, t(`c_${c}`)]) }, { name: 'amount', label: t('amount'), type: 'number', required: true, min: 0.001, half: true }, { name: 'spent_on', label: t('date'), type: 'date', required: true, half: true }, { name: 'vendor', label: t('vendor'), half: true, maxLength: 120 },
      { name: 'description', label: t('description'), maxLength: 300 }, { name: 'shared_with_owners', label: t('shared_owners'), type: 'checkbox', show: v => !v.apartment_id }]}
    save={v => e ? db.update('expenses', e.id, v) : db.insert('expenses', { org_id: org.id, ...(preset?.maintenance_request_id ? { maintenance_request_id: preset.maintenance_request_id } : {}), ...v })} />
}
const payFields = (t: ReturnType<typeof useOrg>['t']): Field[] => [{ name: 'amount', label: t('amount'), type: 'number', required: true, min: 0.001, half: true }, { name: 'paid_on', label: t('date'), type: 'date', required: true, half: true }, { name: 'method', label: t('method'), type: 'select', required: true, half: true, options: methods.map(m => [m, t(`m_${m}`)]) }, { name: 'reference', label: t('reference'), half: true, maxLength: 120 }]

/** One amount due: its payments, and for managers recording, editing and removing them. */
export function ChargeDialog({ id, refs, onClose }: { id: string; refs: Refs; onClose: () => void }) {
  const { t, f, org, role } = useOrg(), act = useAct(), manager = role === 'manager', [edit, setEdit] = useState<Payment | 'charge' | null>(null)
  const c = useList('charge_balances', { eq: { id } }).data?.[0], payments = useList('payments', { eq: { charge_id: id }, order: 'paid_on' })
  if (!c) return <Dialog title={t('payments')} onClose={onClose}><Loading /></Dialog>
  if (edit === 'charge') return <ChargeForm refs={refs} c={c} onClose={() => setEdit(null)} />
  if (edit) return <FormDialog title={t('edit_payment')} onClose={() => setEdit(null)} fields={payFields(t)} initial={edit} save={v => db.update('payments', edit.id, v)} />
  return <Dialog title={`${t(`c_${c.kind}`)}${c.period ? `, ${f.month(c.period)}` : ''}`} onClose={onClose}>
    <div className="grid gap-5"><Facts items={[[t('resident'), refs.rm.get(c.resident_id)?.full_name], [t('apartment'), refs.place(c.building_id, c.apartment_id)], [t('description'), c.description], [t('due_date'), f.date(c.due_date)], [t('amount'), f.money(c.amount)], [t('paid'), f.money(c.paid_amount)], [t('open_amount'), <b className="font-semibold">{f.money(c.balance)}</b>], [t('status'), <Status k={'s_' + c.status} />]]} />
      <div><h2 className="mb-1">{t('payment_history')}</h2>{payments.data?.length ? <ul>{payments.data.map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-0"><span>{f.date(p.paid_on)}, {t(`m_${p.method}` as Key)}{p.reference && <span className="text-muted">, {p.reference}</span>}</span><span className="flex items-center gap-2"><b className="font-semibold">{f.money(p.amount)}</b>{manager && <><Button small onClick={() => setEdit(p)}>{t('edit')}</Button><Button small onClick={async () => { if (await ask(t, t('delete_confirm', { name: f.money(p.amount) }), t('delete'))) await act(() => db.remove('payments', p.id), t('deleted')) }}>{t('delete')}</Button></>}</span></li>)}</ul> : <p className="text-muted">{t('no_payments')}</p>}</div>
      {manager && c.balance > 0 && <div className="border-t border-line pt-4"><h2 className="mb-3">{t('record_payment')}</h2><FormBody key={c.balance} fields={payFields(t)} initial={{ amount: c.balance, paid_on: f.today(), method: 'bank_transfer' }} submit={t('record_payment')} onSubmit={v => act(() => db.insert('payments', { org_id: org.id, building_id: c.building_id, apartment_id: c.apartment_id, charge_id: c.id, ...v }), t('payment_recorded'))} /></div>}
      {manager && <div className="flex flex-wrap gap-2 border-t border-line pt-4"><Button small onClick={() => setEdit('charge')}>{t('edit_charge')}</Button>{c.balance > 0 && <RemindButton ids={[c.id]} />}{!payments.data?.length && <Button small onClick={async () => { if (await ask(t, t('delete_confirm', { name: `${t(`c_${c.kind}`)}, ${f.money(c.amount)}` }), t('delete')) && await act(() => db.remove('charges', c.id), t('deleted'))) onClose() }}>{t('delete')}</Button>}</div>}</div></Dialog>
}
function RemindButton({ ids, label = 'remind' }: { ids: string[]; label?: Key }) {
  const { t } = useOrg(), act = useAct()
  return <Button small={label === 'remind'} onClick={() => act(async () => { const r = await db.rpc('send_reminders', { p_charges: ids }); toast(t('reminded', { sent: r.sent, missed: r.unreachable })) })}>{t(label)}</Button>
}
function ChargeForm({ refs, c, onClose }: { refs: Refs; c?: Charge; onClose: () => void }) {
  const { t, f, org } = useOrg()
  return <FormDialog title={t(c ? 'edit_charge' : 'add_charge')} onClose={onClose} initial={c ?? { kind: 'additional', due_date: f.today(), lease_id: '' }} fields={[...(c ? [] : [{ name: 'lease_id', label: t('resident'), type: 'select' as const, required: true, options: [...refs.activeByApt.values()].map((l): [string, string] => [l.id, `${refs.rm.get(l.resident_id)?.full_name} (${refs.place(l.building_id, l.apartment_id)})`]).sort((x, y) => x[1].localeCompare(y[1])) }]),
    { name: 'kind', label: t('type'), type: 'select', required: true, half: true, options: (['additional', 'rent', 'maintenance_fee'] as const).map(k => [k, t(`c_${k}`)]) }, { name: 'amount', label: t('amount'), type: 'number', required: true, min: 0.001, half: true }, { name: 'due_date', label: t('due_date'), type: 'date', required: true }, { name: 'description', label: t('description'), maxLength: 300 }]}
    save={({ lease_id, ...v }) => { if (c) return db.update('charges', c.id, v); const l = refs.leases.find(x => x.id === lease_id)!; return db.insert('charges', { org_id: org.id, building_id: l.building_id, apartment_id: l.apartment_id, resident_id: l.resident_id, lease_id: l.id, ...v }) }} />
}
export function ChargesTable({ rows, refs, hidePlace }: { rows: Charge[]; refs: Refs; hidePlace?: boolean }) {
  const { t, f, role } = useOrg(), [id, setId] = useState<string | null>(null)
  const Due = ({ c }: { c: Charge }) => <span className="block text-[13.5px] text-muted md:hidden">{t('due_date')}: {f.date(c.due_date)}</span>
  return <><DataTable rows={rows} rowKey={c => c.id} empty={t('nothing_due')} onRow={c => setId(c.id)} columns={[
    ...(hidePlace ? [] : [{ head: t('resident'), cell: (c: Charge) => <><span className="block font-medium">{refs.rm.get(c.resident_id)?.full_name}</span><span className="block text-[13.5px] text-muted">{refs.place(c.building_id, c.apartment_id)}</span><Due c={c} /></> }]),
    { head: t('type'), wide: !hidePlace, cell: c => <>{t(`c_${c.kind}`)}{c.period && <span className="block text-[13.5px] text-muted">{f.month(c.period)}</span>}{hidePlace && <Due c={c} />}</> }, { head: t('due_date'), wide: true, cell: c => <span className="whitespace-nowrap">{f.date(c.due_date)}</span> }, { head: t('amount'), num: true, wide: true, cell: c => f.money(c.amount) }, { head: t('open_amount'), num: true, cell: c => f.money(c.balance) }, { head: t('status'), cell: c => <Status k={'s_' + c.status} /> },
    { head: <span className="sr-only">{t('details')}</span>, num: true, wide: true, cell: c => <Button small onClick={() => setId(c.id)}>{t(role === 'manager' && c.balance > 0 ? 'record_payment' : 'details')}</Button> }]} />
    {id && <ChargeDialog id={id} refs={refs} onClose={() => setId(null)} />}</>
}

export function Finance() {
  const { tab = 'charges' } = useParams(), nav = useNavigate(), { t, f, org, has, isAdmin } = useOrg(), refs = useRefs(), today = f.today()
  const [from, setFrom] = useState(addMonths(today, -2)), [to, setTo] = useState(monthEnd(today)), [b, setB] = useState(''), [params] = useSearchParams(), [st, setSt] = useState(params.get('status') ?? ''), [q, setQ] = useState(''), [open, setOpen] = useState<string | null>(params.has('new') ? 'expense' : null)
  const scope = { org_id: org.id, ...(b ? { building_id: b } : {}) }, ok = !!from && !!to
  const charges = useList('charge_balances', { eq: scope, gte: { due_date: from }, lte: { due_date: to }, order: 'due_date', desc: true }, { enabled: ok }), tx = useList('transactions', { eq: scope, gte: { occurred_on: from }, lte: { occurred_on: to }, order: 'occurred_on', desc: true }, { enabled: ok }), exp = useList('expenses', { eq: scope, gte: { spent_on: from }, lte: { spent_on: to }, order: 'spent_on', desc: true }, { enabled: ok })
  if (refs.error) return <Failed error={refs.error} />
  if (refs.loading) return <Loading />
  const hit = (...s: (string | null | undefined)[]) => s.join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase())
  const cRows = (charges.data ?? []).filter(c => (!st || c.status === st) && hit(refs.rm.get(c.resident_id)?.full_name, refs.place(c.building_id, c.apartment_id), c.description))
  const resident = (x: Transaction) => x.apartment_id ? refs.rm.get(refs.activeByApt.get(x.apartment_id)?.resident_id ?? '')?.full_name : ''
  const tRows = (tx.data ?? []).filter(x => (!st || x.kind === st) && hit(t(`c_${x.category}` as Key), refs.place(x.building_id, x.apartment_id), x.description, resident(x)))
  const eRows = (exp.data ?? []).filter(x => (!st || x.category === st) && hit(x.vendor, x.description, refs.place(x.building_id, x.apartment_id), t(`c_${x.category}` as Key)))
  const add = (xs: number[]) => xs.reduce((s, n) => s + n, 0), inc = add(tRows.filter(x => x.kind === 'income').map(x => x.amount)), out = add(tRows.filter(x => x.kind === 'expense').map(x => x.amount)), overdue = cRows.filter(c => c.status === 'overdue')
  const exportCsv = () => tab === 'charges' ? downloadCsv(`rentwise-${t('charges')}-${from}-${to}`, [t('resident'), t('building'), t('apartment'), t('type'), t('due_date'), t('amount'), t('paid'), t('open_amount'), t('status')], cRows.map(c => [refs.rm.get(c.resident_id)?.full_name, refs.bm.get(c.building_id)?.name, refs.am.get(c.apartment_id)?.number, t(`c_${c.kind}`), c.due_date, c.amount, c.paid_amount, c.balance, t(`s_${c.status}`)]))
    : tab === 'expenses' ? downloadCsv(`rentwise-${t('expenses')}-${from}-${to}`, [t('date'), t('building'), t('apartment'), t('category'), t('vendor'), t('description'), t('amount')], eRows.map(x => [x.spent_on, refs.bm.get(x.building_id)?.name, refs.am.get(x.apartment_id ?? '')?.number, t(`c_${x.category}` as Key), x.vendor, x.description, x.amount]))
    : downloadCsv(`rentwise-${t('transactions')}-${from}-${to}`, [t('date'), t('type'), t('category'), t('building'), t('apartment'), t('description'), t('amount')], tRows.map(x => [x.occurred_on, t(x.kind === 'income' ? 'income' : 'expenses'), t(`c_${x.category}` as Key), refs.bm.get(x.building_id)?.name, refs.am.get(x.apartment_id ?? '')?.number, x.description, x.kind === 'income' ? x.amount : -x.amount]))
  const Sum = ({ items }: { items: [string, number][] }) => <div className="mb-4 flex flex-wrap gap-x-10 gap-y-2">{items.map(([l, n]) => <div key={l}><span className="block text-[14px] text-muted">{l}</span><b className="text-[21px] font-semibold" dir="ltr">{f.money(n)}</b></div>)}</div>
  return <><PageHead title={t('finance')}>{has('exports') && <Button onClick={exportCsv}>{t('export_csv')}</Button>}
    {tab === 'charges' ? <>{isAdmin && <Button onClick={() => setOpen('generate')}>{t('generate_charges')}</Button>}<Button kind="primary" onClick={() => setOpen('charge')}>{t('add_charge')}</Button></> : tab === 'expenses' ? <Button kind="primary" onClick={() => setOpen('expense')}>{t('add_expense')}</Button> : <><Button onClick={() => setOpen('income')}>{t('add_income')}</Button><Button kind="primary" onClick={() => setOpen('expense')}>{t('add_expense')}</Button></>}</PageHead>
    <Tabs value={tab} onChange={v => { setSt(''); nav(v === 'charges' ? '/finance' : `/finance/${v}`) }} items={[['charges', t('payments')], ['transactions', t('transactions')], ['expenses', t('expenses')]]} />
    <Filters><SearchBox value={q} onChange={setQ} /><Pick label={t('building')} value={b} onChange={setB} options={[['', t('all_buildings')], ...refs.buildings.map((x): [string, string] => [x.id, x.name])]} />
      <Pick label={t('status')} value={st} onChange={setSt} options={[['', t('all')], ...(tab === 'charges' ? (['paid', 'pending', 'overdue', 'partial'] as const).map((s): [string, string] => [s, t(`s_${s}`)]) : tab === 'expenses' ? expenseCategories.map((c): [string, string] => [c, t(`c_${c}`)]) : [['income', t('income')], ['expense', t('expenses')]] as [string, string][])]} />
      <DatePick label={t('from')} value={from} onChange={setFrom} /><DatePick label={t('to')} value={to} onChange={setTo} /></Filters>
    {tab === 'charges' ? <><div className="flex flex-wrap items-end justify-between gap-3"><Sum items={[[t('charged'), add(cRows.map(c => c.amount))], [t('collected'), add(cRows.map(c => c.paid_amount))], [t('open_amount'), add(cRows.map(c => c.balance))]]} />{overdue.length > 0 && <div className="mb-4"><RemindButton ids={overdue.map(c => c.id)} label="remind_all" /></div>}</div><Panel flush>{charges.isPending ? <Loading /> : <ChargesTable rows={cRows} refs={refs} />}</Panel></>
      : tab === 'expenses' ? <><Sum items={[[t('total'), add(eRows.map(x => x.amount))]]} /><Panel flush>{exp.isPending ? <Loading /> : <ExpenseTable rows={eRows} refs={refs} />}</Panel></>
      : <><Sum items={[[t('income'), inc], [t('expenses'), out], [t('balance'), inc - out]]} /><Panel flush>{tx.isPending ? <Loading /> : <Ledger rows={tRows} refs={refs} expenses={exp.data ?? []} />}</Panel></>}
    {open === 'charge' && <ChargeForm refs={refs} onClose={() => setOpen(null)} />}{open === 'expense' && <ExpenseDialog refs={refs} onClose={() => setOpen(null)} />}{open === 'income' && <IncomeDialog refs={refs} onClose={() => setOpen(null)} />}
    {open === 'generate' && <FormDialog title={t('generate_charges')} submit={t('create')} onClose={() => setOpen(null)} initial={{ period: today }} fields={[{ name: 'period', label: t('month'), type: 'month', required: true, hint: t('generate_hint') }]} save={async v => { const r = await db.rpc('generate_charges', { p_org: org.id, p_period: v.period }); if (monthStart(v.period) > to) setTo(monthEnd(v.period)); setTimeout(() => toast(t('generated', { n: r.created }))) }} />}</>
}
function IncomeDialog({ refs, x, onClose }: { refs: Refs; x?: Transaction; onClose: () => void }) {
  const { t, f, org } = useOrg()
  return <FormDialog title={t(x ? 'edit_income' : 'add_income')} onClose={onClose} initial={x ?? { occurred_on: f.today(), building_id: refs.live.length === 1 ? refs.live[0].id : '' }} fields={[{ name: 'building_id', label: t('building'), type: 'select', required: true, options: refs.buildings.map(b => [b.id, b.name]) }, { name: 'amount', label: t('amount'), type: 'number', required: true, min: 0.001, half: true }, { name: 'occurred_on', label: t('date'), type: 'date', required: true, half: true }, { name: 'description', label: t('description'), required: true, maxLength: 300 }]}
    save={v => x ? db.update('transactions', x.id, v) : db.insert('transactions', { org_id: org.id, kind: 'income', category: 'other_income', source: 'manual', ...v })} />
}
function Ledger({ rows, refs, expenses }: { rows: Transaction[]; refs: Refs; expenses: Expense[] }) {
  const { t, f } = useOrg(), act = useAct(), [open, setOpen] = useState<Transaction | null>(null), e = open?.expense_id && expenses.find(x => x.id === open.expense_id)
  return <><DataTable rows={rows} rowKey={x => x.id} empty={t('no_transactions')} columns={[{ head: t('date'), cell: x => <span className="whitespace-nowrap">{f.date(x.occurred_on)}</span> }, { head: t('category'), cell: x => <>{t(`c_${x.category}` as Key)}{x.description && <span className="block text-[13.5px] text-muted">{x.description}</span>}</> }, { head: t('building'), wide: true, cell: x => refs.place(x.building_id, x.apartment_id) }, { head: t('amount'), num: true, cell: x => <Signed tx={x} /> },
    { head: <span className="sr-only">{t('edit')}</span>, num: true, wide: true, cell: x => <span className="inline-flex gap-2"><Button small onClick={() => setOpen(x)}>{t(x.source === 'payment' ? 'details' : 'edit')}</Button>{x.source === 'manual' && <Button small onClick={async () => { if (await ask(t, t('delete_confirm', { name: x.description ?? f.money(x.amount) }), t('delete'))) await act(() => db.remove('transactions', x.id), t('deleted')) }}>{t('delete')}</Button>}</span> }]} />
    {open?.source === 'manual' && <IncomeDialog refs={refs} x={open} onClose={() => setOpen(null)} />}{e && <ExpenseDialog refs={refs} e={e} onClose={() => setOpen(null)} />}{open?.source === 'payment' && <PaymentOf id={open.payment_id!} refs={refs} onClose={() => setOpen(null)} />}</>
}
function PaymentOf({ id, refs, onClose }: { id: string; refs: Refs; onClose: () => void }) { const p = useList('payments', { eq: { id } }).data?.[0]; return p ? <ChargeDialog id={p.charge_id} refs={refs} onClose={onClose} /> : null }
function ExpenseTable({ rows, refs }: { rows: Expense[]; refs: Refs }) {
  const { t, f } = useOrg(), act = useAct(), [e, setE] = useState<Expense | null>(null)
  return <><DataTable rows={rows} rowKey={x => x.id} empty={t('no_data')} onRow={setE} columns={[{ head: t('date'), cell: x => <span className="whitespace-nowrap">{f.date(x.spent_on)}</span> }, { head: t('category'), cell: x => <>{t(`c_${x.category}` as Key)}<span className="block text-[13.5px] text-muted">{[x.vendor, x.description].filter(Boolean).join(', ')}</span></> }, { head: t('building'), wide: true, cell: x => <Link className="link" to={`/buildings/${x.building_id}`}>{refs.place(x.building_id, x.apartment_id)}</Link> }, { head: t('amount'), num: true, cell: x => <b className="font-semibold">{f.money(x.amount)}</b> },
    { head: <span className="sr-only">{t('edit')}</span>, num: true, wide: true, cell: x => <span className="inline-flex gap-2"><Button small onClick={() => setE(x)}>{t('edit')}</Button><Button small onClick={async () => { if (await ask(t, t('delete_confirm', { name: x.description ?? t(`c_${x.category}` as Key) }), t('delete'))) await act(() => db.remove('expenses', x.id), t('deleted')) }}>{t('delete')}</Button></span> }]} />{e && <ExpenseDialog refs={refs} e={e} onClose={() => setE(null)} />}</>
}
