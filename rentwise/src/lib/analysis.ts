// Plain calculations over the organisation's records. No AI is involved, and the interface says so.
import type { Charge, MaintenanceRequest } from './db/types'
import { addMonths, monthStart, type Key } from './i18n'
import type { Refs } from './hooks'

export interface Total { month: string; building_id: string; kind: 'income' | 'expense'; category: string; amount: number }
const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0 }

/** Categories in the last three months at least 50% above the median of the other months (needs three months of history). */
export function unusualExpenses(totals: Total[], today: string) {
  const recent = [0, -1, -2].map(n => addMonths(today, n)), groups = new Map<string, Total[]>()
  for (const r of totals) if (r.kind === 'expense') { const k = r.building_id + r.category; groups.set(k, [...(groups.get(k) ?? []), r]) }
  return [...groups.values()].flatMap(g => g.filter(r => recent.includes(r.month)).flatMap(r => {
    const others = g.filter(x => x.month !== r.month).map(x => x.amount), usual = median(others)
    return others.length >= 3 && r.amount >= usual * 1.5 ? [{ ...r, usual }] : []
  })).sort((a, b) => (b.amount - b.usual) - (a.amount - a.usual))
}
export function analyse(totals: Total[], charges: Charge[], requests: MaintenanceRequest[], refs: Refs, today: string) {
  const month = monthStart(today), sum = (kind: string, ms: string[]) => totals.filter(r => r.kind === kind && ms.includes(r.month)).reduce((s, r) => s + r.amount, 0)
  // Average over the months that have records, so a new organisation is not averaged with empty months.
  const past = [1, 2, 3, 4, 5, 6].map(n => addMonths(today, -n)).filter(m => totals.some(r => r.month === m)), n = Math.max(1, past.length)
  const open = new Map<string, { apartment_id: string; building_id: string; resident_id: string; open: number }>()
  for (const c of charges) if (c.balance > 0) { const k = c.apartment_id + c.resident_id, o = open.get(k) ?? { apartment_id: c.apartment_id, building_id: c.building_id, resident_id: c.resident_id, open: 0 }; o.open += c.balance; open.set(k, o) }
  const rank = { urgent: 0, high: 1, normal: 2, low: 3 }
  const missing: { key: Key; names: string[] }[] = [
    { key: 'miss_lease_expired', names: refs.leases.filter(l => l.status === 'active' && l.end_date && l.end_date < today).map(l => refs.place(l.building_id, l.apartment_id)) },
    { key: 'miss_resident_email', names: refs.residents.filter(r => !r.email).map(r => r.full_name) }, { key: 'miss_resident_phone', names: refs.residents.filter(r => !r.phone).map(r => r.full_name) },
    { key: 'miss_owner_contact', names: refs.owners.filter(r => !r.email || !r.phone).map(r => r.full_name) }, { key: 'miss_apt_owner', names: refs.apartments.filter(a => !a.owner_id).map(a => refs.place(a.building_id, a.id)) },
  ]
  return {
    now: { income: sum('income', [month]), expense: sum('expense', [month]) }, avg: { income: sum('income', past) / n, expense: sum('expense', past) / n },
    unusual: unusualExpenses(totals, today), outstanding: [...open.values()].sort((a, b) => b.open - a.open),
    unresolved: requests.filter(r => r.status !== 'completed').map(r => ({ ...r, days: Math.max(0, Math.floor((Date.now() - Date.parse(r.created_at)) / 864e5)) })).sort((a, b) => rank[a.priority] - rank[b.priority] || b.days - a.days),
    missing: missing.filter(m => m.names.length),
  }
}
