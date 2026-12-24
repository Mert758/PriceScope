import { bucketFor, change, productStats, recommend } from "@engine";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ChartPanel } from "@/components/charts";
import { ProfitBridge, bridgeSteps } from "@/components/marks";
import { RecIcon, impactText } from "@/components/rec-card";
import { ButtonLink, Delta, Empty, Notice, PageHead, Panel } from "@/components/ui";
import type { Format } from "@/lib/format";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";

export const bucketLabel = (fmt: Format, b: "day" | "week" | "month") => ({
  tick: (v: string) => (b === "month" ? fmt.monthShort(v) : fmt.day(v)),
  label: (_: string, r: Record<string, unknown>) => (r.from === r.to ? fmt.date(r.from as string) : `${fmt.day(r.from as string)} – ${fmt.date(r.to as string)}`),
});

export default function Dashboard() {
  const { t } = useTranslation(), { ledger: l, today, fmt, base, decisions } = useWorkspace(), { range, prev } = usePeriod();
  const d = useMemo(() => {
    const now = l.summary(range), before = l.summary(prev), b = bucketFor(range);
    return { now, before, had: l.hasData(prev), has: l.hasData(range), b, series: l.series(range, b), cash: l.cashBalance(range.to < today ? range.to : today), cashBefore: l.cashBalance(prev.to), bills: [l.recurringTotal(range), l.recurringTotal(prev)], top: productStats(l, range, prev).filter((p) => p.units > 0).slice(0, 5) };
  }, [l, range, prev, today]);
  const recs = useMemo(() => recommend(l, today).filter((r) => !decisions[r.id]).slice(0, 4), [l, today, decisions]);
  const { now, before } = d, lab = bucketLabel(fmt, d.b);

  if (!l.first) return <><PageHead title={t("dash.title")} /><div className="panel"><Empty title={t("dash.emptyTitle")} action={<><ButtonLink to={`${base}/import`}>{t("dash.emptyImport")}</ButtonLink><ButtonLink kind="secondary" to={`${base}/expenses`}>{t("dash.emptyManual")}</ButtonLink></>}>{t("dash.emptyBody")}</Empty></div></>;

  const rel = (a: number, b: number) => (d.had ? change(a, b) : null), p = (v: number) => fmt.pct(v, true);
  const tiles: { k: string; v: string; d: number | null; inv?: boolean; pts?: boolean; was: string; note?: string }[] = [
    { k: "revenue", v: fmt.money(now.revenue), d: rel(now.revenue, before.revenue), was: fmt.money(before.revenue) },
    { k: "netProfit", v: fmt.money(now.netProfit), d: rel(now.netProfit, before.netProfit), was: fmt.money(before.netProfit) },
    { k: "expenses", v: fmt.money(now.expenses), d: rel(now.expenses, before.expenses), inv: true, was: fmt.money(before.expenses) },
    { k: "margin", v: fmt.pct(now.netMargin), d: d.had && before.revenue ? now.netMargin - before.netMargin : null, pts: true, was: fmt.pct(before.netMargin) },
    { k: "customers", v: fmt.int(now.activeCustomers), d: rel(now.activeCustomers, before.activeCustomers), was: fmt.int(before.activeCustomers) },
    { k: "sales", v: fmt.int(now.orders), d: rel(now.orders, before.orders), was: fmt.int(before.orders) },
    { k: "aov", v: fmt.money(now.averageOrder), d: rel(now.averageOrder, before.averageOrder), was: fmt.money(before.averageOrder) },
    { k: "cash", v: fmt.money(d.cash), d: d.had ? change(d.cash, d.cashBefore) : null, was: fmt.money(d.cashBefore), note: t("dash.cashNote", { date: fmt.day(range.to < today ? range.to : today) }) },
  ];
  return (
    <>
      <PageHead title={t("dash.title")}><PeriodPicker /></PageHead>
      <div className="space-y-4">
        <dl className="panel grid grid-cols-2 overflow-hidden lg:grid-cols-4">
          {tiles.map((x) => (
            <div key={x.k} className="-mb-px -me-px border-e border-b border-line px-4 py-4 sm:px-5">
              <dt className="text-sm text-soft">{t(`metric.${x.k}`)}</dt>
              <dd className="mt-1 text-[22px] leading-tight font-semibold tracking-tight sm:text-[26px]">{x.v}</dd>
              <dd className="mt-1 flex flex-wrap items-center gap-x-2"><Delta value={x.d} inverse={x.inv} format={x.pts ? (v) => fmt.pt(v, true) : p} />{x.d !== null && <span className="text-[13px] text-muted">{t("common.vsPrevious", { value: x.was })}</span>}</dd>
              {x.note && <dd className="text-[13px] text-muted">{x.note}</dd>}
            </div>
          ))}
        </dl>
        {d.had && Math.abs(d.bills[0] - d.bills[1]) > Math.max(1, now.revenue * 0.03) && <Notice>{t("dash.billsNote", { now: fmt.money(d.bills[0]), before: fmt.money(d.bills[1]) })}</Notice>}
        {!d.has ? <div className="panel"><Empty title={t("dash.noRecords")} /></div> : <>
          <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
            <Panel title={t("dash.bridge")} note={t("dash.bridgeNote")}><ProfitBridge steps={bridgeSteps(now, t)} fmt={fmt} /></Panel>
            <Panel title={t("dash.findings")} action={<Link className="link text-sm" to={`${base}/recommendations`}>{t("dash.allFindings")}</Link>}>
              {recs.length ? <ul className="-my-1 divide-y divide-line">{recs.map((r) => <li key={r.id}><Link to={`${base}/recommendations#${encodeURIComponent(r.id)}`} className="group flex items-center gap-3 py-2.5"><RecIcon type={r.type} /><span className="min-w-0"><span className="block text-[15px] leading-snug font-medium group-hover:text-link">{t(`rec.${r.type}.title`, fmt.params(r.params))}</span><span className="text-sm text-muted">{impactText(r, fmt, t)}</span></span></Link></li>)}</ul> : <p className="text-sm text-muted">{t("dash.noFindings")}</p>}
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartPanel title={t("dash.trend")} data={d.series} x="from" xLabel={lab.label} tick={lab.tick} fmt={fmt} series={[{ key: "revenue", name: t("metric.revenue"), color: "var(--s1)" }, { key: "expenses", name: t("metric.expenses"), color: "var(--s2)" }]} />
            <ChartPanel title={t("dash.profitTrend")} data={d.series} x="from" xLabel={lab.label} tick={lab.tick} fmt={fmt} zero kind="bar" height={284} series={[{ key: "netProfit", name: t("metric.netProfit"), color: "var(--s3)" }]} />
          </div>
          {d.top.length > 0 && <Panel title={t("dash.top")} flush action={<Link className="link text-sm" to={`${base}/products`}>{t("nav.products")}</Link>}>
            <table className="w-full text-sm"><thead className="text-muted"><tr className="border-b border-line"><th scope="col" className="px-5 py-2 text-start font-medium">{t("prod.name")}</th><th scope="col" className="px-3 py-2 text-end font-medium max-sm:hidden">{t("prod.units")}</th><th scope="col" className="px-3 py-2 text-end font-medium">{t("prod.profit")}</th><th scope="col" className="px-5 py-2 text-end font-medium">{t("prod.margin")}</th></tr></thead>
              <tbody>{d.top.map((x) => <tr key={x.product.id} className="border-b border-line last:border-0"><th scope="row" className="px-5 py-2.5 text-start font-medium">{x.product.name}</th><td className="px-3 text-end max-sm:hidden">{fmt.int(x.units)}</td><td className="px-3 text-end">{fmt.money(x.grossProfit)}</td><td className="px-5 text-end">{fmt.pct(x.margin)}</td></tr>)}</tbody></table>
          </Panel>}
        </>}
      </div>
    </>
  );
}
