// Understands typed commands without AI: names of records, pages, actions and the built-in checks, in all five languages.
import type { Refs } from './hooks'
import type { Key, T } from './i18n'
import { messages } from './messages'

export type Check = 'k_summary' | 'k_unusual' | 'k_outstanding' | 'k_unresolved' | 'k_missing'
export type Command =
  | { kind: 'open'; label: string; hint: string; to: string }
  | { kind: 'check'; label: string; hint: string; check: Check }
  | { kind: 'spend'; label: string; hint: string; building: string | null; category: string | null }

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f]/g, '').replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[أإآ]/g, 'ا')
const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const filler = new Set(words('open show go to the a an me my please find search for of in is are what which who page view ac goster git bul lutfen sayfa offne zeige zeig gehe zu der die das den bitte finde suche abre abrir muestra ve a la el los las por favor busca افتح اعرض اذهب الى في من'))
const checks: Record<Check, string[]> = {
  k_outstanding: ['outstanding', 'owe', 'unpaid', 'overdue', 'debt', 'arrear', 'odenmemis', 'borc', 'gecik', 'offene zahl', 'uberfallig', 'schuld', 'ruckstand', 'pendiente', 'vencid', 'deuda', 'impag', 'مستحق', 'متاخر', 'ديون'],
  k_unresolved: ['unresolved', 'open request', 'unsolved', 'cozulmemis', 'acik talep', 'ungelost', 'offene meld', 'sin resolver', 'solicitudes abiertas', 'لم تحل', 'غير محلول', 'الطلبات المفتوحة'],
  k_unusual: ['unusual', 'anomal', 'strange', 'olagandisi', 'ungewohnlich', 'auffallig', 'inusual', 'غير معتاد'],
  k_missing: ['missing', 'incomplete', 'eksik', 'fehlend', 'fehlt', 'unvollstandig', 'falta', 'incomplet', 'ناقص'],
  k_summary: ['summar', 'performance', 'profit', 'financial', 'ozet', 'performans', 'mali', 'zusammenfass', 'fasse', 'finanzlage', 'gewinn', 'resum', 'rendimiento', 'beneficio', 'لخص', 'ملخص', 'الاداء'],
}
const spending = ['spend', 'spent', 'cost', 'expense', 'harca', 'gider', 'masraf', 'ausgegeben', 'ausgabe', 'kosten', 'gast', 'cuesta', 'coste', 'انفق', 'صرف', 'تكل', 'مصروف']
const expenseKeys = ['electricity', 'water', 'cleaning', 'security', 'repairs', 'maintenance', 'salaries'] as const

export function interpret(text: string, t: T, refs: Refs | null, pages: [string, Key][], manager: boolean): Command[] {
  const q = fold(text).trim(); if (!q) return []
  const out: { c: Command; score: number }[] = [], tokens = words(text).filter(w => !filler.has(w))
  if (manager && refs) {
    if (spending.some(k => q.includes(k))) {
      const b = refs.buildings.find(x => q.includes(fold(x.name))), cat = expenseKeys.find(c => messages[`c_${c}`].some(l => q.includes(fold(l))) )
      if (b || cat) out.push({ score: 100, c: { kind: 'spend', building: b?.id ?? null, category: cat ?? null, label: [t('spent'), cat && t(`c_${cat}`), b?.name].filter(Boolean).join(', '), hint: t('cmd_records') } })
    }
    for (const [k, list] of Object.entries(checks) as [Check, string[]][]) if (list.some(w => q.includes(w)) || (q.length > 2 && fold(t(k)).includes(q))) out.push({ score: 80, c: { kind: 'check', check: k, label: t(k), hint: t('cmd_records') } })
  }
  if (!tokens.length) return out.map(x => x.c)
  // Every meaningful word must appear; whole-label matches come first.
  const match = (label: string, extra = '') => { const l = words(label), all = [...l, ...words(extra)]; if (!tokens.every(w => all.some(x => x.startsWith(w)))) return 0; return 40 + (tokens.length === l.length ? 20 : 0) + tokens.filter(w => l.includes(w)).length * 5 }
  const add = (score: number, label: string, hint: string, to: string) => { if (score) out.push({ score, c: { kind: 'open', label, hint, to } }) }
  for (const [to, k] of pages) add(Math.max(...messages[k].map(l => match(l))) && Math.max(match(t(k)), 45), t(k), t('open_dept', { name: '' }).replace(/[:\s]+$/, '').trim(), to)
  if (manager) for (const [k, to] of [['record_payment', '/finance?status=overdue'], ['add_expense', '/finance/expenses?new=1'], ['new_announcement', '/announcements?new=1'], ['new_request', '/maintenance?new=1'], ['add_building', '/buildings?new=1'], ['add_resident', '/people?new=1']] as [Key, string][]) add(match(t(k)) || match(messages[k][0]), t(k), t('cmd_label'), to)
  if (refs) {
    const home = refs.activeByRes
    for (const b of refs.buildings) add(match(b.name, `${b.address} ${b.city}`), b.name, t('building'), manager ? `/buildings/${b.id}` : '/buildings')
    for (const a of refs.apartments) { const l = refs.activeByApt.get(a.id); add(match(`${refs.bm.get(a.building_id)?.name} ${a.number}`, t('apartment')), refs.place(a.building_id, a.id), t(l ? 'occupied' : 'vacant'), `/apartments/${a.id}`) }
    if (manager) { for (const r of refs.residents) { const l = home.get(r.id); add(match(r.full_name, r.email ?? ''), r.full_name, l ? refs.place(l.building_id, l.apartment_id) : t('resident'), `/residents/${r.id}`) } for (const o of refs.owners) add(match(o.full_name, o.email ?? ''), o.full_name, t('owner'), '/people/owners') }
  }
  const seen = new Set<string>()
  return out.sort((a, b) => b.score - a.score).map(x => x.c).filter(c => { const k = c.kind + c.label + ('to' in c ? c.to : ''); return !seen.has(k) && seen.add(k) }).slice(0, 7)
}
