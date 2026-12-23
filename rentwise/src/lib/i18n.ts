import { messages, order, type Key } from './messages'
import type { Lang } from './db/types'
export type { Key }
export const languages: Record<Lang, string> = { en: 'English', tr: 'Türkçe', de: 'Deutsch', es: 'Español', ar: 'العربية' }
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && x in languages
export function guessLang(): Lang {
  if (isLang(document.documentElement.lang) && document.documentElement.dir) return document.documentElement.lang
  try { const s = localStorage.getItem('rentwise-lang'); if (isLang(s)) return s } catch { /* storage blocked */ }
  return navigator.languages?.map(l => l.slice(0, 2)).find(isLang) ?? 'en'
}
export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  const s: string = messages[key][order.indexOf(lang)]
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s
}
export interface T { (key: Key, vars?: Record<string, string | number>): string }

export function formatters(lang: Lang, org?: { currency: string; timezone: string; date_format: string } | null) {
  const tz = org?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, style = org?.date_format ?? 'locale'
  const day = (d: Date, timeZone: string) => {
    if (style === 'locale') return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(d)
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }).formatToParts(d).map(x => [x.type, x.value]))
    return style === 'dmy' ? `${p.day}/${p.month}/${p.year}` : style === 'mdy' ? `${p.month}/${p.day}/${p.year}` : `${p.year}-${p.month}-${p.day}`
  }
  const utc = (s: string) => new Date(s.slice(0, 10) + 'T00:00:00Z')
  const currency = (c?: string) => new Intl.NumberFormat(lang, { style: 'currency', currency: c ?? org?.currency ?? 'EUR' })
  return {
    money: (n: number | null | undefined, c?: string) => currency(c).format(Number(n ?? 0)),
    /** Rounded, for headline figures and axes. */
    moneyShort: (n: number, c?: string) => new Intl.NumberFormat(lang, { style: 'currency', currency: c ?? org?.currency ?? 'EUR', maximumFractionDigits: 0 }).format(n),
    moneyAxis: (n: number) => new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(n),
    num: (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(n),
    percent: (x: number) => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(x),
    date: (s: string | null | undefined) => (s ? (s.length > 10 ? day(new Date(s), tz) : day(utc(s), 'UTC')) : ''),
    dateTime: (s: string) => `${day(new Date(s), tz)}, ${new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(s))}`,
    month: (s: string, short = false) => new Intl.DateTimeFormat(lang, { month: short ? 'short' : 'long', year: short ? undefined : 'numeric', timeZone: 'UTC' }).format(utc(s)),
    monthYear: (s: string) => new Intl.DateTimeFormat(lang, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(utc(s)),
    /** Today in the organisation's time zone, as yyyy-mm-dd. */
    today: () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()),
    /** A date and time typed in the organisation's time zone → UTC timestamp. */
    fromLocal: (s: string) => {
      const guess = new Date(s + ':00Z')
      const offset = (d: Date) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - d.getTime() }
      const first = new Date(guess.getTime() - offset(guess))
      return new Date(guess.getTime() - offset(first)).toISOString()
    },
  }
}
export type Fmt = ReturnType<typeof formatters>
export const addMonths = (iso: string, n: number) => { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10) }
export const monthStart = (iso: string) => iso.slice(0, 7) + '-01'
export const monthEnd = (iso: string) => { const d = new Date(addMonths(iso, 1) + 'T00:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
export const monthsBetween = (a: string, b: string) => { const out: string[] = []; for (let m = monthStart(a); m <= b && out.length < 240; m = addMonths(m, 1)) out.push(m); return out }
