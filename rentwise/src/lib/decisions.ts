// Decisions the manager has to take, found by fixed rules in the records. Nothing here acts on its own.
import type { Charge, MaintenanceRequest, Staff } from './db'
import { db } from './db'
import type { Refs } from './hooks'
import type { Fmt, Key, T } from './i18n'
import type { Total } from './analysis'
import { unusualExpenses } from './analysis'

export interface Decision {
  /** Contains the facts, so a rejected decision comes back only when they change. */
  id: string; area: string; title: string; evidence: string[]; opportunity: string; risk: string; recommendation: string; confidence: 'cf_high' | 'cf_medium' | 'cf_low'
  link: string; weight: number; approve?: () => Promise<unknown>
}
const trade: Record<string, string[]> = { plumbing: ['plumber'], heating: ['plumber', 'technician'], electricity: ['electrician'], cleaning: ['cleaner'], elevator: ['technician'], security: ['security'], other: ['caretaker'] }

export function findDecisions(x: { t: T; f: Fmt; refs: Refs; overdue: Charge[]; requests: MaintenanceRequest[]; staff: Staff[]; totals: Total[]; today: string }): Decision[] {
  const { t, f, refs, today } = x, out: Decision[] = [], people = new Map<string, Charge[]>()
  for (const c of x.overdue) people.set(c.resident_id, [...(people.get(c.resident_id) ?? []), c])
  for (const [id, cs] of people) {
    const r = refs.rm.get(id); if (!r) continue
    const sum = cs.reduce((s, c) => s + c.balance, 0), amount = f.money(sum)
    out.push({ id: `overdue:${id}:${sum}:${cs.length}`, area: 'payments', title: t('do_title', { name: r.full_name, amount }), evidence: cs.map(c => `${t(`c_${c.kind}`)}, ${refs.place(c.building_id, c.apartment_id)}: ${f.money(c.balance)}, ${t('due_date').toLocaleLowerCase()} ${f.date(c.due_date)}`),
      opportunity: t('do_opp', { amount }), risk: t('do_risk'), recommendation: t(r.user_id ? 'do_rec' : 'do_rec_offline'), confidence: 'cf_high', link: `/residents/${id}`, weight: 50 + Math.min(40, sum / 100), approve: r.user_id ? () => db.rpc('send_reminders', { p_charges: cs.map(c => c.id) }) : undefined })
  }
  for (const r of x.requests) if (r.status !== 'completed' && !r.assigned_staff_id) {
    const free = x.staff.filter(s => s.active), fit = free.find(s => trade[r.category]?.includes(s.job)), who = fit ?? free.find(s => s.job === 'caretaker'), n = Math.max(0, Math.floor((Date.now() - Date.parse(r.created_at)) / 864e5))
    out.push({ id: `assign:${r.id}:${r.status}:${who?.id}`, area: 'maintenance', title: t('dm_title', { title: r.title }), evidence: [`${refs.place(r.building_id, r.apartment_id)}, ${t(`c_${r.category}` as Key)}`, r.description.slice(0, 240)], opportunity: t('dm_opp'), risk: t('dm_risk', { n, priority: t(`p_${r.priority}`) }),
      recommendation: who ? t('dm_rec', { name: who.full_name, job: t(`j_${who.job}` as Key) }) : t('e_staff_required'), confidence: fit ? 'cf_high' : 'cf_low', link: `/maintenance/${r.id}`, weight: { urgent: 200, high: 120, normal: 40, low: 20 }[r.priority], approve: who && (() => db.update('maintenance_requests', r.id, { assigned_staff_id: who.id })) })
  }
  for (const l of refs.leases) if (l.status === 'active' && l.end_date && l.end_date < today) { const place = refs.place(l.building_id, l.apartment_id)
    out.push({ id: `lease:${l.id}:${l.end_date}`, area: 'leases', title: t('dl_title', { place }), evidence: [`${t('end_date')}: ${f.date(l.end_date)}`, `${t('rent')}: ${f.money(l.rent_amount)}`], opportunity: t('dl_opp'), risk: t('dl_risk', { date: f.date(l.end_date) }), recommendation: t('dl_rec'), confidence: 'cf_high', link: `/apartments/${l.apartment_id}`, weight: 70 }) }
  for (const u of unusualExpenses(x.totals, today)) { const v = { category: t(`c_${u.category}` as Key), building: refs.bm.get(u.building_id)?.name ?? '' }
    out.push({ id: `unusual:${u.building_id}:${u.category}:${u.month}:${u.amount}`, area: 'expenses', title: t('du_title', v), evidence: [t('unusual_row', { ...v, month: f.month(u.month), amount: f.money(u.amount), usual: f.money(u.usual) })], opportunity: t('du_opp'), risk: t('du_risk'), recommendation: t('du_rec'), confidence: 'cf_medium', link: '/finance/expenses', weight: 30 }) }
  const empty = refs.apartments.filter(a => !refs.activeByApt.has(a.id) && !refs.bm.get(a.building_id)?.archived_at && !refs.leases.some(l => l.apartment_id === a.id && l.status === 'upcoming')), target = empty.reduce((s, a) => s + (a.target_rent ?? 0), 0)
  if (empty.length) out.push({ id: `vacant:${empty.map(a => a.id).sort().join()}`, area: 'apartments', title: t('dv_title', { n: empty.length }), evidence: empty.slice(0, 12).map(a => refs.place(a.building_id, a.id)), opportunity: t('dv_opp', { amount: f.money(target) }), risk: t('dv_risk'), recommendation: t('dv_rec'), confidence: 'cf_high', link: '/buildings', weight: 25 })
  return out.sort((a, b) => b.weight - a.weight)
}
