import { useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../lib/session'
import { cx } from './ui'

// Defined per theme in styles.css. Both pairs were validated for colour-vision deficiency and 3:1 contrast on their background.
export const INCOME = 'var(--chart-income)', EXPENSE = 'var(--chart-expense)'
export interface Series { key: string; label: string; color: string }
type Datum = Record<string, any> & { label: string }

export function Chart({ title, data, series, kind = 'bars', format, axis, max, sub }: { title: ReactNode; sub?: ReactNode; data: Datum[]; series: Series[]; kind?: 'bars' | 'line'; format: (n: number) => string; axis?: (n: number) => string; max?: number }) {
  const { t, lang } = useApp(), [table, setTable] = useState(false), rtl = lang === 'ar'
  const Shape = kind === 'bars' ? BarChart : LineChart
  return <div>
    <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <div><h2>{title}</h2>{sub && <p className="text-[14px] text-muted">{sub}</p>}</div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
        {series.length > 1 && series.map(s => <span key={s.key} className="flex items-center gap-1.5"><i className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</span>)}
        <button className="link no-print" onClick={() => setTable(!table)}>{t(table ? 'show_chart' : 'show_table')}</button>
      </div>
    </div>
    {!table && <div className="h-64 print:h-56" dir="ltr" role="img" aria-label={String(typeof title === 'string' ? title : '')}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 256 }}>
        <Shape data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="label" reversed={rtl} tickLine={false} axisLine={{ stroke: 'var(--color-control)' }} tick={{ fill: 'var(--color-muted)', fontSize: 12.5 }} minTickGap={8} />
          <YAxis orientation={rtl ? 'right' : 'left'} width={48} tickLine={false} axisLine={false} tickFormatter={axis ?? format} tick={{ fill: 'var(--color-muted)', fontSize: 12.5 }} domain={[0, max ?? 'auto']} />
          <Tooltip cursor={kind === 'bars' ? { fill: 'var(--chart-hover)' } : { stroke: 'var(--color-muted)' }} isAnimationActive={false}
            content={({ active, payload, label }) => active && payload?.length ? <div dir={rtl ? 'rtl' : 'ltr'} className="rounded-lg border border-line bg-surface px-3 py-2 text-[13.5px] shadow-md"><b>{payload[0].payload.full ?? label}</b>
              {series.map(s => <div key={s.key} className="flex items-center gap-2"><i className="size-2.5 rounded-[3px]" style={{ background: s.color }} /><span className="text-muted">{s.label}</span><span className="ms-auto ps-3 font-semibold">{format(Number(payload[0].payload[s.key] ?? 0))}</span></div>)}</div> : null} />
          {kind === 'bars' ? series.map(s => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />)
            : series.map(s => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} dot={{ r: 3, fill: s.color, stroke: 'var(--color-ground)', strokeWidth: 1 }} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />)}
        </Shape>
      </ResponsiveContainer></div>}
    <div className={cx('overflow-x-auto', !table && 'sr-only print:hidden')}><table className="w-full text-[14.5px]"><thead><tr className="border-b border-line text-muted"><th className="py-1.5 text-start font-medium" />{series.map(s => <th key={s.key} className="py-1.5 text-end font-medium">{s.label}</th>)}</tr></thead>
      <tbody>{data.map((d, i) => <tr key={i} className="border-b border-line last:border-0"><th scope="row" className="py-1.5 text-start font-normal">{d.full ?? d.label}</th>{series.map(s => <td key={s.key} className="py-1.5 text-end">{d[s.key] == null ? '' : format(Number(d[s.key]))}</td>)}</tr>)}</tbody></table></div>
  </div>
}

/** Ranked horizontal bars, labelled with their values. */
export function Bars({ rows, format, color = EXPENSE }: { rows: { label: string; value: number }[]; format: (n: number) => string; color?: string }) {
  const max = Math.max(...rows.map(r => r.value), 1)
  return <div className="grid gap-3">{rows.map(r => <div key={r.label}><div className="mb-1 flex justify-between gap-3 text-[14.5px]"><span>{r.label}</span><span className="font-semibold">{format(r.value)}</span></div>
    <div className="h-2 rounded-full bg-ground"><div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color, printColorAdjust: 'exact' }} /></div></div>)}</div>
}
export function Meter({ value, label }: { value: number; label: string }) {
  return <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="h-3 overflow-hidden rounded-full bg-green-soft"><div className="h-3 rounded-full" style={{ width: `${Math.min(100, value * 100)}%`, background: INCOME, printColorAdjust: 'exact' }} /></div>
}
