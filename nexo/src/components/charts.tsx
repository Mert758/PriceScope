import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Format } from "@/lib/format";
import { Button, Panel } from "./ui";

export interface Series { key: string; name: string; color: string; dash?: boolean }
type Row = Record<string, string | number | number[]>;
const axis = { stroke: "var(--c-line2)", tick: { fill: "var(--c-muted)", fontSize: 12.5 }, tickLine: false } as const;

function Tip({ active, payload, label, series, fmt, title }: { active?: boolean; payload?: readonly { payload?: Row }[]; label?: unknown; series: Series[]; fmt: Format; title: (x: string, r: Row) => string }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border border-line2 bg-raised px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 font-medium">{title(String(label), row)}</p>
      {series.map((s) => typeof row[s.key] === "number" && <p key={s.key} className="flex items-center gap-2"><Swatch s={s} /><span className="text-soft">{s.name}</span><span className="ms-auto ps-4 font-medium tabular-nums">{fmt.money(row[s.key] as number)}</span></p>)}
    </div>
  );
}
const Swatch = ({ s }: { s: Series }) => <span aria-hidden className="w-3.5 shrink-0 border-t-2" style={{ borderColor: s.color, borderStyle: s.dash ? "dashed" : "solid" }} />;
export const Legend = ({ series }: { series: Series[] }) => <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">{series.map((s) => <li key={s.key} className="flex items-center gap-2"><Swatch s={s} />{s.name}</li>)}</ul>;

/**
 * A chart with its legend and an equivalent table. Time always runs left to right, also in Arabic,
 * so the plot itself is not mirrored.
 */
export function ChartPanel({ title, note, data, x, xLabel, tick, series, fmt, kind = "line", band, zero, height = 260, className, footer, flat }: {
  title: ReactNode; note?: ReactNode; data: Row[]; x: string; xLabel: (v: string, r: Row) => string; tick: (v: string) => string; series: Series[]; fmt: Format;
  kind?: "line" | "bar"; band?: string; zero?: boolean; height?: number; className?: string; footer?: ReactNode; flat?: boolean;
}) {
  const { t } = useTranslation(), [table, setTable] = useState(false);
  const common = <>
    <CartesianGrid vertical={false} stroke="var(--c-line)" />
    <XAxis dataKey={x} tickFormatter={tick} minTickGap={28} {...axis} />
    <YAxis tickFormatter={fmt.compact} width={62} {...axis} axisLine={false} domain={[(m: number) => Math.min(0, m), "auto"]} />
    <Tooltip cursor={kind === "bar" ? { fill: "var(--c-sunken)" } : { stroke: "var(--c-line2)" }} content={(p) => <Tip active={p.active} payload={p.payload as never} label={p.label} series={series} fmt={fmt} title={xLabel} />} />
    {zero && <ReferenceLine y={0} stroke="var(--c-muted)" />}
  </>;
  const body = (
    <>
      {series.length > 1 && !table && <Legend series={series} />}
      {table ? (
        <div className="max-h-80 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-surface text-muted"><tr><th scope="col" className="py-1.5 pe-3 text-start font-medium">{t("cash.date")}</th>{series.map((s) => <th key={s.key} scope="col" className="px-3 py-1.5 text-end font-medium">{s.name}</th>)}</tr></thead>
          <tbody>{data.map((r) => <tr key={String(r[x])} className="border-t border-line"><th scope="row" className="py-1.5 pe-3 text-start font-normal whitespace-nowrap">{xLabel(String(r[x]), r)}</th>{series.map((s) => <td key={s.key} className="px-3 py-1.5 text-end">{fmt.money(r[s.key] as number)}</td>)}</tr>)}</tbody></table></div>
      ) : (
        <div dir="ltr" style={{ height }} role="img" aria-label={`${typeof title === "string" ? title : ""}: ${series.map((s) => s.name).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            {kind === "bar" ? (
              <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%" accessibilityLayer>{common}{series.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />)}</BarChart>
            ) : (
              <ComposedChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} accessibilityLayer>{common}
                {band && <Area dataKey={band} stroke="none" fill="var(--s1)" fillOpacity={0.12} isAnimationActive={false} activeDot={false} />}
                {series.map((s) => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? "5 4" : undefined} dot={data.length === 1} activeDot={{ r: 4, stroke: "var(--c-surface)", strokeWidth: 2 }} type="linear" isAnimationActive={false} />)}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {footer}
    </>
  );
  const toggle = <Button kind="ghost" size="sm" className="no-print -me-2" onClick={() => setTable(!table)}>{t(table ? "common.asChart" : "common.asTable")}</Button>;
  if (flat) return <div className={className}><div className="mb-2 flex items-start justify-between gap-3"><h3 className="text-base">{title}</h3>{toggle}</div>{body}</div>;
  return <Panel title={title} note={note} className={className} action={toggle}>{body}</Panel>;
}
