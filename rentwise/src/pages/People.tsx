import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, type Invitation, type Owner, type Resident, type Role, type Staff, type Table } from '../lib/db'
import { useOrg } from '../lib/session'
import { useAct, useList, useRefs } from '../lib/hooks'
import { ask, Badge, Button, DataTable, Dialog, Empty, Facts, Failed, Filters, Loading, PageHead, Panel, SearchBox, Status, Tabs, toast } from '../components/ui'
import { FormDialog, type Field } from '../components/Form'
import { ChargesTable } from './Finance'
import type { Key } from '../lib/i18n'

const jobs = ['caretaker', 'plumber', 'electrician', 'cleaner', 'security', 'technician', 'administration', 'other'] as const
export function InviteLink({ i, onClose }: { i: Invitation; onClose: () => void }) {
  const { t, f } = useOrg(), link = `${location.origin}${location.pathname}#/invite/${i.token}`
  return <Dialog title={t('invite_ready')} onClose={onClose}><p className="mb-4 text-pretty">{t('invite_hint', { email: i.email })}</p><div className="flex gap-2"><input readOnly aria-label={t('copy_link')} dir="ltr" className="input" value={link} onFocus={e => e.target.select()} />
    <Button kind="primary" onClick={async () => { try { await navigator.clipboard.writeText(link); toast(t('copied')) } catch { document.querySelector<HTMLInputElement>('dialog input[readonly]')?.select() } }}>{t('copy_link')}</Button></div><p className="mt-3 text-[14px] text-muted">{t('valid_until', { date: f.date(i.expires_at) })}</p></Dialog>
}
export function InvitePerson({ role, person }: { role: Exclude<Role, 'manager'>; person: Resident | Owner }) {
  const { t, org } = useOrg(), act = useAct(), [i, setI] = useState<Invitation | null>(null)
  if (person.user_id) return <Badge tone="green">{t('linked')}</Badge>
  return <><Button small onClick={() => person.email ? act(async () => setI(await db.rpc('create_invitation', { p_org: org.id, p_email: person.email, p_role: role, [`p_${role}`]: person.id }))) : toast(t('need_email'), 'error')}>{t('invite')}</Button>{i && <InviteLink i={i} onClose={() => setI(null)} />}</>
}
function useMessage() {
  const act = useAct(), nav = useNavigate(), { org } = useOrg()
  return (key: 'resident_id' | 'owner_id', id: string) => act(async () => { const [c] = await db.list('conversations', { eq: { [key]: id } }); nav(`/messages/${(c ?? await db.insert('conversations', { org_id: org.id, [key]: id })).id}`) })
}

export function People() {
  const { tab = 'residents' } = useParams(), nav = useNavigate(), { t, org } = useOrg(), refs = useRefs(), staff = useList('staff', { eq: { org_id: org.id }, order: 'full_name' }), act = useAct(), message = useMessage(), [params] = useSearchParams()
  const [q, setQ] = useState(''), [form, setForm] = useState<{ table: Table; row?: any } | null>(params.has('new') ? { table: 'residents' } : null)
  if (refs.error) return <Failed error={refs.error} />
  if (refs.loading) return <Loading />
  const hit = (...s: (string | null | undefined)[]) => s.join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase())
  const remove = async (table: Table, r: { id: string; full_name: string }) => { if (await ask(t, t('delete_confirm', { name: r.full_name }), t('delete'))) await act(() => db.remove(table, r.id), t('deleted')) }
  const base: Field[] = [{ name: 'full_name', label: t('full_name'), required: true, maxLength: 120 }, { name: 'email', label: t('email'), type: 'email', half: true }, { name: 'phone', label: t('phone'), half: true, maxLength: 40 }]
  const fields: Record<string, Field[]> = { residents: [...base, { name: 'emergency_contact', label: t('emergency_contact'), maxLength: 200 }], owners: [...base, { name: 'address', label: t('address'), maxLength: 200 }, { name: 'notes', label: t('notes'), type: 'textarea', maxLength: 2000 }],
    staff: [base[0], { name: 'job', label: t('job'), type: 'select', required: true, options: jobs.map(j => [j, t(`j_${j}`)]) }, base[1], base[2], { name: 'active', label: t('active'), type: 'checkbox' }] }
  const one = { residents: 'resident', owners: 'owner', staff: 'staff' }[tab] as 'resident' | 'owner' | 'staff'
  if (!one) return null
  const contact = (r: { email: string | null; phone: string | null }) => <span className="block break-words text-[14px] text-muted">{[r.email, r.phone].filter(Boolean).join(', ') || t('none')}</span>
  const tools = (table: Table, r: any, extra?: React.ReactNode) => <span className="inline-flex gap-2">{extra}<Button small onClick={() => setForm({ table, row: r })}>{t('edit')}</Button><Button small onClick={() => remove(table, r)}>{t('delete')}</Button></span>
  return <><PageHead title={t('people')}><Button kind="primary" onClick={() => setForm({ table: tab as Table })}>{t(`add_${one}`)}</Button></PageHead>
    <Tabs value={tab} onChange={v => nav(v === 'residents' ? '/people' : `/people/${v}`)} items={[['residents', t('residents')], ['owners', t('owners')], ['staff', t('staff')]]} /><Filters><SearchBox value={q} onChange={setQ} /></Filters>
    <Panel flush>{tab === 'residents' ? <DataTable<Resident> rows={refs.residents.filter(r => { const l = refs.activeByRes.get(r.id); return hit(r.full_name, r.email, r.phone, l && refs.place(l.building_id, l.apartment_id)) })} rowKey={r => r.id} empty={q ? t('no_results') : t('no_people')} onRow={r => nav(`/residents/${r.id}`)} columns={[
      { head: t('name'), cell: r => <><Link className="link" to={`/residents/${r.id}`}>{r.full_name}</Link>{contact(r)}</> }, { head: t('apartment'), cell: r => { const l = refs.activeByRes.get(r.id); return l ? <Link className="link" to={`/apartments/${l.apartment_id}`}>{refs.place(l.building_id, l.apartment_id)}</Link> : <span className="text-muted">{t('none')}</span> } },
      { head: t('account'), wide: true, cell: r => <InvitePerson role="resident" person={r} /> }, { head: <span className="sr-only">{t('edit')}</span>, num: true, wide: true, cell: r => tools('residents', r, <Button small onClick={() => message('resident_id', r.id)}>{t('message')}</Button>) }]} />
      : tab === 'owners' ? <DataTable<Owner> rows={refs.owners.filter(r => hit(r.full_name, r.email, r.phone))} rowKey={r => r.id} empty={q ? t('no_results') : t('no_people')} columns={[{ head: t('name'), cell: r => <><b className="font-semibold">{r.full_name}</b>{contact(r)}</> }, { head: t('apartments'), cell: r => refs.apartments.filter(a => a.owner_id === r.id).length },
        { head: t('account'), wide: true, cell: r => <InvitePerson role="owner" person={r} /> }, { head: <span className="sr-only">{t('edit')}</span>, num: true, cell: r => tools('owners', r, <Button small className="hidden md:inline-flex" onClick={() => message('owner_id', r.id)}>{t('message')}</Button>) }]} />
      : <DataTable<Staff> rows={(staff.data ?? []).filter(r => hit(r.full_name, r.email, r.phone, t(`j_${r.job}` as Key)))} rowKey={r => r.id} empty={q ? t('no_results') : t('no_people')} columns={[{ head: t('name'), cell: r => <><b className="font-semibold">{r.full_name}</b>{contact(r)}</> }, { head: t('job'), cell: r => t(`j_${r.job}` as Key) }, { head: t('active'), wide: true, cell: r => t(r.active ? 'yes' : 'no') }, { head: <span className="sr-only">{t('edit')}</span>, num: true, cell: r => tools('staff', r) }]} />}</Panel>
    {form && <FormDialog title={t(`${form.row ? 'edit' : 'add'}_${one}` as Key)} onClose={() => setForm(null)} fields={fields[tab]} initial={form.row ?? { active: true, job: 'caretaker' }} save={v => form.row ? db.update(form.table, form.row.id, v) : db.insert(form.table, { org_id: org.id, ...v })} />}</>
}

export function ResidentPage() {
  const { id } = useParams(), { t, f } = useOrg(), refs = useRefs(), message = useMessage(), charges = useList('charge_balances', { eq: { resident_id: id }, order: 'due_date', desc: true })
  if (refs.loading) return <Loading />
  const r = refs.rm.get(id!); if (!r) return <Panel><Empty>{t('no_results')}</Empty></Panel>
  const leases = refs.leases.filter(l => l.resident_id === id), open = (charges.data ?? []).reduce((s, c) => s + c.balance, 0)
  return <><PageHead title={r.full_name} sub={<Link className="link" to="/people">{t('residents')}</Link>}><Button onClick={() => message('resident_id', r.id)}>{t('message')}</Button></PageHead>
    <div className="mb-4 grid items-start gap-4 lg:grid-cols-2"><Panel title={t('details')} action={<InvitePerson role="resident" person={r} />}><Facts items={[[t('email'), r.email], [t('phone'), r.phone], [t('emergency_contact'), r.emergency_contact], [t('you_owe'), <b className="font-semibold">{f.money(open)}</b>]]} /></Panel>
      <Panel flush title={t('leases')}><DataTable rows={leases} rowKey={l => l.id} empty={t('no_lease')} columns={[{ head: t('apartment'), cell: l => <Link className="link" to={`/apartments/${l.apartment_id}`}>{refs.place(l.building_id, l.apartment_id)}</Link> }, { head: t('start_date'), cell: l => f.date(l.start_date) }, { head: t('end_date'), wide: true, cell: l => l.end_date ? f.date(l.end_date) : t('open_ended') }, { head: t('status'), cell: l => <Status k={'l_' + l.status} /> }]} /></Panel></div>
    <Panel flush title={t('payment_history')}><ChargesTable rows={charges.data ?? []} refs={refs} hidePlace /></Panel></>
}
