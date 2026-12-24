import { bucketFor, buckets, change, inRange, lineRevenue, type ExpenseCategory } from "@engine";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartPanel } from "@/components/charts";
import { CategoryBars } from "@/components/marks";
import { DataTable, Delta, Empty, PageHead, Panel, cx } from "@/components/ui";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";
import { bucketLabel } from "./Dashboard";

export default function Financials() {
  const { t } = useTranslation(), { ledger: l, today, fmt } = useWorkspace(), { range, prev } = usePeriod();
  const [pick, setPick] = useState("");
  const d = useMemo(() => {
    const b = bucketFor(range);
    return { now: l.summary(range), before: l.summary(prev), had: l.hasData(prev), has: l.hasData(range), b, series: l.series(range, b), rev: l.revenueByCategory(range), exp: l.expensesByCategory(range, true), expBefore: new Map(l.expensesByCategory(prev, true).map((x) => [x.category, x.amount])), months: l.months(today, 24) };
  }, [l, range, prev, today]);
  // One category over time, chosen from the filter: "r:Drinks" or "e:rent".
  const focus = useMemo(() => {
    if (!pick) return null;
    const name = pick.slice(2), cat = new Map(l.ds.products.map((p) => [p.id, p.category ?? ""]));
    return buckets(range, d.b).map((x) => ({
      from: x.from, to: x.to,
      value: pick[0] === "e" ? l.costs.reduce((s, e) => s + (e.category === name && inRange(e.spent_on, x) ? e.amount : 0), 0)
        : pick === "i:" ? l.ds.invoices.reduce((s, v) => s + (v.direction === "receivable" && inRange(v.issued_on, x) ? v.amount : 0), 0)
        : l.salesIn(x).reduce((s, v) => s + v.items.reduce((y, i) => y + ((cat.get(i.product_id ?? "") ?? "") === name ? lineRevenue(i) : 0), 0), 0) / 100,
    }));
  }, [pick, l, range, d.b]);
  const lab = bucketLabel(fmt, d.b), revName = (x: (typeof d.rev)[number]) => (x.kind === "invoices" ? t("fin.invoices") : x.category ?? t("fin.uncategorized"));
  const pickName = pick[0] === "e" ? t(`cat.${pick.slice(2)}`) : pick === "i:" ? t("fin.invoices") : pick.slice(2) || t("fin.uncategorized");
  const { now, before } = d;
  const lines: [string, number, number, boolean, boolean][] = [
    ["revenue", now.revenue, before.revenue, false, false], ["cogs", now.cogs, before.cogs, true, false], ["grossProfit", now.grossProfit, before.grossProfit, false, true],
    ["expenses", now.expenses, before.expenses, true, false], ["netProfit", now.netProfit, before.netProfit, false, true],
  ];
  const p = (v: number) => fmt.pct(v, true), months = [...d.months].reverse().map((m, i, a) => ({ ...m, id: m.month, rg: a[i + 1] && !m.partial ? change(m.revenue, a[i + 1].revenue) : null, eg: a[i + 1] && !m.partial ? change(m.expenses, a[i + 1].expenses) : null }));

  return (
    <>
      <PageHead title={t("fin.title")}><PeriodPicker /></PageHead>
      {!d.has ? <div className="panel"><Empty title={t("dash.noRecords")} /></div> : <div className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-[1fr_1.15fr]">
          <Panel title={t("fin.statement")} flush>
            <table className="w-full text-[15px]"><thead className="text-sm text-muted"><tr className="border-b border-line"><th className="px-5 py-2"><span className="sr-only">{t("col.item")}</span></th><th scope="col" className="py-2 text-end font-medium">{t("fin.thisPeriod")}</th><th scope="col" className="px-3 py-2 text-end font-medium max-sm:hidden">{t("fin.previousPeriod")}</th><th scope="col" className="px-5 py-2 text-end font-medium">{t("fin.change")}</th></tr></thead>
              <tbody>
                {lines.map(([k, a, b, minus, strong]) => <tr key={k} className={cx("border-b border-line", strong && "bg-sunken/70 font-semibold")}><th scope="row" className={cx("px-5 py-2.5 text-start", !strong && "font-normal")}>{minus && "− "}{t(`metric.${k}`)}</th><td className="text-end">{fmt.money(a)}</td><td className="px-3 text-end font-normal text-muted max-sm:hidden">{d.had ? fmt.money(b) : "–"}</td><td className="px-5 text-end"><Delta value={d.had ? change(a, b) : null} inverse={minus} format={p} /></td></tr>)}
                {([["grossMargin", now.grossMargin, before.grossMargin], ["margin", now.netMargin, before.netMargin]] as const).map(([k, a, b]) => <tr key={k} className="border-b border-line last:border-0"><th scope="row" className="px-5 py-2.5 text-start font-normal text-soft">{t(`metric.${k}`)}</th><td className="text-end">{fmt.pct(a)}</td><td className="px-3 text-end text-muted max-sm:hidden">{d.had ? fmt.pct(b) : "–"}</td><td className="px-5 text-end"><Delta value={d.had ? a - b : null} format={(v) => fmt.pt(v, true)} /></td></tr>)}
              </tbody></table>
          </Panel>
          <ChartPanel title={t("dash.trend")} data={d.series} x="from" xLabel={lab.label} tick={lab.tick} fmt={fmt} height={300} series={[{ key: "revenue", name: t("metric.revenue"), color: "var(--s1)" }, { key: "expenses", name: t("metric.expenses"), color: "var(--s2)" }, { key: "grossProfit", name: t("metric.grossProfit"), color: "var(--s3)" }]} />
        </div>
        <div className="panel p-5">
          <label className="flex flex-wrap items-center gap-3 text-sm font-medium">{t("fin.categoryFilter")}
            <select className="field w-auto min-w-56" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">{t("common.all")}</option>
              <optgroup label={t("fin.revenueCats")}>{d.rev.map((x) => <option key={`${x.kind}${x.category}`} value={x.kind === "invoices" ? "i:" : `r:${x.category ?? ""}`}>{revName(x)}</option>)}</optgroup>
              <optgroup label={t("fin.expenseCats")}>{d.exp.map((x) => <option key={x.category} value={`e:${x.category}`}>{t(`cat.${x.category as ExpenseCategory}`)}</option>)}</optgroup>
            </select>
          </label>
          {focus ? <ChartPanel flat className="mt-5" title={t("fin.categoryTrend", { name: pickName })} data={focus} x="from" xLabel={lab.label} tick={lab.tick} fmt={fmt} kind="bar" height={220} series={[{ key: "value", name: pickName, color: pick[0] === "e" ? "var(--s2)" : "var(--s1)" }]} />
            : <div className="mt-5 grid gap-x-12 gap-y-8 lg:grid-cols-2">
              <div><h3 className="mb-3 text-base">{t("fin.revenueCats")}</h3><CategoryBars fmt={fmt} total={now.revenue} rows={d.rev.map((x) => ({ key: `${x.kind}${x.category}`, label: revName(x), value: x.amount }))} /></div>
              <div><h3 className="mb-3 text-base">{t("fin.expenseCats")}</h3><CategoryBars fmt={fmt} color="var(--s2)" total={d.exp.reduce((s, x) => s + x.amount, 0)} rows={d.exp.map((x) => ({ key: x.category, label: t(`cat.${x.category}`), value: x.amount }))} /><p className="mt-4 text-sm text-muted">{t("fin.stockNote")}</p></div>
            </div>}
        </div>
        <ChartPanel title={t("fin.cashflow")} data={d.series} x="from" xLabel={lab.label} tick={lab.tick} fmt={fmt} kind="bar" series={[{ key: "cashIn", name: t("metric.cashIn"), color: "var(--s1)" }, { key: "cashOut", name: t("metric.cashOut"), color: "var(--s2)" }]} />
        <Panel title={t("fin.months")} flush>
          <DataTable rows={months} size={12} empty={null} columns={[
            { key: "month", head: t("fin.month"), cell: (m) => <>{fmt.month(m.month)}{m.partial && <span className="ms-2 text-muted">({t("fin.partial")})</span>}</> },
            { key: "revenue", head: t("metric.revenue"), num: true, cell: (m) => fmt.money(m.revenue) }, { key: "rg", head: t("fin.revenueGrowth"), num: true, hide: "md", cell: (m) => (m.rg === null ? "–" : <Delta value={m.rg} format={p} />) },
            { key: "gross", head: t("metric.grossProfit"), num: true, hide: "lg", cell: (m) => fmt.money(m.grossProfit) },
            { key: "expenses", head: t("metric.expenses"), num: true, hide: "sm", cell: (m) => fmt.money(m.expenses) }, { key: "eg", head: t("fin.expenseGrowth"), num: true, hide: "md", cell: (m) => (m.eg === null ? "–" : <Delta value={m.eg} inverse format={p} />) },
            { key: "net", head: t("metric.netProfit"), num: true, cell: (m) => <span className={cx("font-medium", m.netProfit < 0 && "text-neg")}>{fmt.money(m.netProfit)}</span> }, { key: "margin", head: t("metric.margin"), num: true, hide: "sm", cell: (m) => fmt.pct(m.netMargin) },
          ]} />
        </Panel>
      </div>}
    </>
  );
}
