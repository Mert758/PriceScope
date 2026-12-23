import { useState } from "react";
import type { DataPoint, Series } from "@engine/types.ts";
import { fmt } from "@engine/util.ts";
import { useApp } from "../lib/app.tsx";

export function useFormat() {
  const { money } = useApp();
  return (v: number | string, unit?: DataPoint["unit"]) => typeof v === "string" ? v : unit === "money" ? money(v) : unit === "percent" ? `${fmt(v, 1)}%` : unit === "days" ? `${fmt(v)} days` : fmt(v, 2);
}
export function Stats({ points }: { points: DataPoint[] }) {
  const f = useFormat();
  return <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">{points.map((p) => <div key={p.label}><dt className="text-sm text-soft">{p.label}</dt><dd className="text-lg font-semibold">{f(p.value, p.unit)}</dd></div>)}</dl>;
}
const MONTH = /^\d{4}-\d{2}$/;
const short = (m: string) => new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(m + "-01"));

/** One measure, one hue. Months become columns, everything else labelled bars. Values are always written out or in the table. */
export function Chart({ s }: { s: Series }) {
  const f = useFormat(), [hover, setHover] = useState<number | null>(null), v = s.points.map((p) => p.value);
  if (!v.length) return null;
  const hi = Math.max(0, ...v), lo = Math.min(0, ...v), span = hi - lo || 1;
  if (!MONTH.test(s.points[0].label)) return <figure>
    <figcaption className="mb-2 font-medium">{s.title}</figcaption>
    <ul className="space-y-1.5">{s.points.map((p) => <li key={p.label} className="grid grid-cols-[minmax(6rem,38%)_1fr_auto] items-center gap-3 text-sm"><span className="truncate" title={p.label}>{p.label}</span><span className="h-3"><span className="block h-full min-w-0.5 rounded-r bg-blue" style={{ width: `${(Math.max(0, p.value) / (hi || 1)) * 100}%` }} /></span><span className="tabular-nums">{f(p.value, s.unit)}</span></li>)}</ul></figure>;
  const at = hover ?? v.length - 1, zero = (hi / span) * 100;
  return <figure>
    <figcaption className="mb-2 flex justify-between gap-3"><span className="font-medium">{s.title}</span><span className="text-sm text-soft">{short(s.points[at].label)} {s.points[at].label.slice(0, 4)}: <b className="font-semibold text-ink">{f(v[at], s.unit)}</b></span></figcaption>
    <div className="relative flex h-28 gap-0.5" onMouseLeave={() => setHover(null)}>
      <div className="absolute inset-x-0 h-px bg-line" style={{ top: `${zero}%` }} />
      {s.points.map((p, i) => <div key={p.label} tabIndex={0} role="img" aria-label={`${p.label}: ${f(p.value, s.unit)}`} className="relative flex-1" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
        <span className={`absolute inset-x-[12%] ${p.value >= 0 ? "rounded-t" : "rounded-b"} ${i === at ? "bg-blue" : "bg-[#8fb0ff]"}`} style={p.value >= 0 ? { bottom: `${100 - zero}%`, height: `${(p.value / span) * 100}%` } : { top: `${zero}%`, height: `${(-p.value / span) * 100}%` }} /></div>)}
    </div>
    <div className="mt-1 flex gap-0.5 text-center text-xs text-soft">{s.points.map((p) => <span key={p.label} className="flex-1 truncate">{short(p.label)}</span>)}</div></figure>;
}
export const ChartGrid = ({ series }: { series: Series[] }) => series.length ? <div className="grid gap-x-10 gap-y-7 md:grid-cols-2">{series.slice(0, 4).map((s) => <Chart key={s.title} s={s} />)}</div> : null;
