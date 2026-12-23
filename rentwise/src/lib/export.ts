import { toast } from '../components/ui'
import { guessLang, translate } from './i18n'
export type Cell = string | number | null | undefined
/** Some hosts show the app in a sandboxed frame where the browser silently ignores downloads and printing. */
function blocked() {
  let framed = true; try { framed = window.top !== window.self } catch { /* another origin: framed */ }
  if (framed) toast(translate(guessLang(), 'export_framed'), 'error')
  return framed
}
export function downloadCsv(name: string, head: string[], rows: Cell[][]) {
  if (blocked()) return
  const esc = (v: Cell) => {
    if (typeof v === 'number') return String(v)
    let s = String(v ?? '')
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s            // keeps spreadsheets from running text as a formula
    return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  const csv = '\ufeff' + [head, ...rows].map(r => r.map(esc).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = name.replace(/[^\p{L}\p{N}_-]+/gu, '-') + '.csv'
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
/** The browser's print-to-PDF renders every script, including Arabic, correctly. */
export function savePdf(title: string) { if (blocked()) return; const old = document.title; document.title = title; window.print(); document.title = old }

/** Scales a photo down before upload. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Object.assign(new Error('image'), { code: 'image' })
  const bmp = await createImageBitmap(file).catch(() => { throw Object.assign(new Error('image'), { code: 'image' }) })
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.82))
}
