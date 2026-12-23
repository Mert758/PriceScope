import { useId, useState, type ReactNode } from 'react'
import { useAct } from '../lib/hooks'
import { useApp } from '../lib/session'
import { Button, Dialog } from './ui'

export interface Field {
  name: string; label: string
  type?: 'text' | 'textarea' | 'email' | 'number' | 'int' | 'date' | 'month' | 'datetime' | 'select' | 'checkbox' | 'checks' | 'photos' | 'password'
  required?: boolean; min?: number; max?: number; minLength?: number; maxLength?: number
  options?: [string, string][]; hint?: ReactNode; half?: boolean; multiple?: boolean
  show?: (v: Values) => boolean
}
export type Values = Record<string, any>

/** Reads the typed values into database types: numbers as numbers, empty as null. */
export function parse(fields: Field[], v: Values): Values {
  const out: Values = {}
  for (const x of fields) {
    if (x.show && !x.show(v)) continue
    const raw = v[x.name]
    out[x.name] = x.type === 'checkbox' ? !!raw : x.type === 'checks' || x.type === 'photos' ? raw ?? [] : raw === '' || raw == null ? null
      : x.type === 'number' || x.type === 'int' ? Number(raw) : x.type === 'month' ? raw + '-01' : typeof raw === 'string' && x.type !== 'password' ? raw.trim() || null : raw
  }
  return out
}

export function FormBody({ fields, initial = {}, submit, onSubmit, onCancel, check, children, onChange }: {
  fields: Field[]; initial?: Values; submit: string; onSubmit: (v: Values) => Promise<unknown>; onCancel?: () => void
  check?: (v: Values) => Record<string, string>; children?: ReactNode; onChange?: (v: Values, name: string) => Values
}) {
  const { t } = useApp(), base = useId()
  const [v, setV] = useState<Values>(() => Object.fromEntries(fields.map(x => { const i = initial[x.name]; return [x.name, i == null ? (x.type === 'checks' || x.type === 'photos' ? [] : x.type === 'checkbox' ? false : '') : x.type === 'month' ? String(i).slice(0, 7) : i] })))
  const [errors, setErrors] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false)
  const set = (name: string, value: unknown) => { setV(o => { const n = { ...o, [name]: value }; return onChange ? onChange(n, name) : n }); if (errors[name]) setErrors(({ [name]: _, ...r }) => r) }
  const shown = fields.filter(x => !x.show || x.show(v))

  async function go(e: React.FormEvent) {
    e.preventDefault()
    const p = parse(fields, v), err: Record<string, string> = {}
    for (const x of shown) {
      const y = p[x.name]
      if (x.required && (y === null || (Array.isArray(y) && !y.length))) err[x.name] = t('v_required')
      else if (y === null) continue
      else if (x.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(y)) err[x.name] = t('v_email')
      else if ((x.type === 'number' || x.type === 'int') && (!Number.isFinite(y) || (x.type === 'int' && !Number.isInteger(y)))) err[x.name] = t('v_number')
      else if (typeof y === 'number' && x.min !== undefined && y < x.min) err[x.name] = t('v_min', { n: x.min })
      else if (typeof y === 'number' && x.max !== undefined && y > x.max) err[x.name] = t('v_max', { n: x.max })
      else if (typeof y === 'string' && x.minLength && y.length < x.minLength) err[x.name] = t('v_short', { n: x.minLength })
    }
    if (!Object.keys(err).length && check) Object.assign(err, check(p))
    setErrors(err)
    const first = shown.find(x => err[x.name])
    if (first) return document.getElementById(base + first.name)?.focus()
    setBusy(true); try { await onSubmit(p) } finally { setBusy(false) }
  }

  return <form onSubmit={go} noValidate className="grid grid-cols-2 gap-x-4 gap-y-4">
    {shown.map(x => {
      const id = base + x.name, bad = errors[x.name], common = { id, 'aria-invalid': !!bad, 'aria-describedby': bad || x.hint ? id + 'h' : undefined }
      const msg = (bad || x.hint) && <p id={id + 'h'} className={bad ? 'mt-1 text-[13.5px] font-medium text-red' : 'mt-1 text-[13.5px] text-muted'}>{bad || x.hint}</p>
      const cls = x.half ? 'col-span-2 sm:col-span-1' : 'col-span-2'
      if (x.type === 'checkbox') return <div key={x.name} className={cls}><label className="flex items-start gap-2.5"><input {...common} type="checkbox" className="mt-1 size-4 accent-action" checked={!!v[x.name]} onChange={e => set(x.name, e.target.checked)} /><span>{x.label}</span></label>{msg}</div>
      if (x.type === 'checks') return <fieldset key={x.name} className={cls} id={id} tabIndex={-1}><legend className="mb-1 text-[14px] font-semibold">{x.label}</legend>
        <div className="max-h-56 overflow-y-auto rounded-lg border border-control p-2">{x.options!.length ? x.options!.map(([k, l]) => <label key={k} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-ground"><input type="checkbox" className="size-4 accent-action" checked={v[x.name].includes(k)} onChange={e => set(x.name, e.target.checked ? [...v[x.name], k] : v[x.name].filter((i: string) => i !== k))} />{l}</label>) : <p className="p-2 text-muted">{t('none')}</p>}</div>{msg}</fieldset>
      return <div key={x.name} className={cls}>
        <label htmlFor={id} className="mb-1 block text-[14px] font-semibold">{x.label}{!x.required && x.type !== 'select' && <span className="font-normal text-muted"> ({t('optional')})</span>}</label>
        {x.type === 'textarea' ? <textarea {...common} rows={4} maxLength={x.maxLength} className="input" value={v[x.name]} onChange={e => set(x.name, e.target.value)} />
          : x.type === 'select' ? <select {...common} className="input" value={v[x.name] ?? ''} onChange={e => set(x.name, e.target.value)}>{!x.required && !x.options!.some(o => o[0] === '') && <option value="">{t('none')}</option>}{x.required && v[x.name] === '' && <option value="" disabled />}{x.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          : x.type === 'photos' ? <input {...common} type="file" accept="image/jpeg,image/png,image/webp" multiple={x.multiple} className="input file:me-3 file:rounded-md file:border-0 file:bg-ground file:px-3 file:py-1 file:font-semibold" onChange={e => set(x.name, [...(e.target.files ?? [])].slice(0, 5))} />
          : <input {...common} className="input" maxLength={x.maxLength} step="any" inputMode={x.type === 'number' ? 'decimal' : x.type === 'int' ? 'numeric' : undefined} autoComplete={x.type === 'password' ? 'new-password' : x.type === 'email' ? 'email' : undefined}
              type={x.type === 'int' ? 'number' : x.type === 'datetime' ? 'datetime-local' : x.type ?? 'text'} value={v[x.name] ?? ''} onChange={e => set(x.name, e.target.value)} />}
        {msg}</div>
    })}
    {children && <div className="col-span-2">{children}</div>}
    <div className="col-span-2 flex justify-end gap-2 pt-1">{onCancel && <Button onClick={onCancel}>{t('cancel')}</Button>}<Button type="submit" kind="primary" disabled={busy}>{submit}</Button></div>
  </form>
}

/** A form in a dialog that saves, reports errors and closes when it worked. */
export function FormDialog({ title, onClose, save, submit, done, ...p }: Omit<Parameters<typeof FormBody>[0], 'onSubmit' | 'submit' | 'onCancel'> & { title: string; onClose: () => void; save: (v: Values) => Promise<unknown>; submit?: string; done?: string }) {
  const { t } = useApp(), act = useAct()
  return <Dialog title={title} onClose={onClose}><FormBody {...p} submit={submit ?? t('save')} onCancel={onClose} onSubmit={async v => { if (await act(() => save(v), done ?? t('saved'))) onClose() }} /></Dialog>
}
