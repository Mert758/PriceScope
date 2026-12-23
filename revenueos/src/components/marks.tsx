import type { Summary } from "@engine";
import type { Format } from "@/lib/format";
import { cx } from "./ui";

// Small charts drawn with plain elements. The landing page uses them without loading the chart library.

/** Horizontal bars with the value written next to each, for comparing categories. */
export function CategoryBars({ rows, fmt, color = "var(--c-bar)", total }: { rows: { key: string; label: string; value: number; before?: number | null }[]; fmt: Format; color?: string; total?: number }) {
  const max = Math.max(...rows.map((r) => Math.max(r.value, r.before ?? 0)), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate">{r.label}</span><span className="shrink-0 tabular-nums"><span className="font-medium">{fmt.money(r.value)}</span>{total ? <span className="ms-2 inline-block w-12 text-end text-muted">{fmt.pct(r.value / total)}</span> : null}</span></div>
          <div className="relative h-2.5 rounded-e bg-sunken"><div className="h-full rounded-e" style={{ width: `${(Math.max(0, r.value) / max) * 100}%`, background: color }} />{r.before != null && <span aria-hidden className="absolute -top-0.5 h-3.5 w-0.5 bg-ink" style={{ insetInlineStart: `calc(${(r.before / max) * 100}% - 1px)` }} />}</div>
        </li>
      ))}
    </ul>
  );
}

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1), step = 72 / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(21 - (v / max) * 18).toFixed(1)}`);
  return <svg role="img" aria-label={label} viewBox="-2 0 76 24" className="inline-block h-6 w-[76px] align-middle" style={{ direction: "ltr" }}><polyline points={pts.join(" ")} fill="none" stroke="var(--c-bar)" strokeWidth="1.75" strokeLinejoin="round" /></svg>;
}

export interface Step { key: string; label: string; value: number; kind: "total" | "minus" | "result" }
/**
 * The profit bridge: revenue on the left, each cost taking its bite, profit on the right.
 * It is the one picture that explains the product, so the landing page and the dashboard share it.
 */
export function ProfitBridge({ steps, fmt, tall, grow }: { steps: Step[]; fmt: Format; tall?: boolean; grow?: boolean }) {
  let run = 0;
  const bars = steps.map((s) => {
    const from = s.kind === "minus" ? run : 0, to = s.kind === "minus" ? run - s.value : s.value;
    run = to;
    return { ...s, lo: Math.min(from, to), hi: Math.max(from, to), end: to };
  });
  const top = Math.max(...bars.map((b) => b.hi), 1), bottom = Math.min(0, ...bars.map((b) => b.lo)), span = top - bottom;
  const y = (v: number) => ((v - bottom) / span) * 100;
  return (
    <ol className="grid gap-1 sm:gap-3" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
      {bars.map((b, i) => (
        <li key={b.key} className="flex min-w-0 flex-col">
          <p className={cx("truncate text-end text-[13px] font-medium tabular-nums sm:text-start sm:text-base", b.kind === "result" && (b.value < 0 ? "text-neg" : "text-ink"))} dir="ltr"><span className="max-sm:hidden">{b.kind === "minus" ? "−" : ""}{fmt.money(b.value)}</span><span className="sm:hidden">{b.kind === "minus" ? "−" : ""}{fmt.compact(b.value)}</span></p>
          <div className={cx("relative my-2 border-b border-line2", tall ? "h-44 sm:h-60" : "h-36 sm:h-44")}>
            <div className={cx("absolute inset-x-0 rounded-[4px]", grow && "origin-bottom animate-[grow_0.5s_ease-out_both]")} style={{ bottom: `${y(b.lo)}%`, height: `max(${((b.hi - b.lo) / span) * 100}%, 2px)`, background: b.kind === "minus" ? "var(--c-bardown)" : b.kind === "total" ? "var(--c-ink)" : b.value < 0 ? "var(--c-neg)" : "var(--c-accent)", animationDelay: `${i * 90}ms` }} />
            {i < bars.length - 1 && <span aria-hidden className="absolute start-full w-1 border-t border-dashed border-line2 sm:w-3" style={{ bottom: `${y(b.end)}%` }} />}
          </div>
          <p className="text-[13px] leading-snug text-soft sm:text-sm">{b.label}</p>
        </li>
      ))}
    </ol>
  );
}

export const bridgeSteps = (s: Summary, t: (k: string) => string): Step[] => [
  { key: "revenue", label: t("metric.revenue"), value: s.revenue, kind: "total" }, { key: "cogs", label: t("metric.cogs"), value: s.cogs, kind: "minus" },
  { key: "expenses", label: t("metric.expenses"), value: s.expenses, kind: "minus" }, { key: "net", label: t("metric.netProfit"), value: s.netProfit, kind: "result" },
];
