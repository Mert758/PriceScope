import { change, monthRange, productStats, recommend } from "@engine";
import { Download, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ProfitBridge, bridgeSteps } from "@/components/marks";
import { Button, Delta, Empty, PageHead } from "@/components/ui";
import { download, fileName, toCsv } from "@/lib/csv";
import { IS_MOBILE_APP } from "@/lib/app";
import { useWorkspace } from "@/lib/workspace";

export default function Reports() {
  const { t } = useTranslation(), { ledger: l, today, fmt, ds } = useWorkspace();
  const months = useMemo(() => l.months(today, 36).reverse(), [l, today]);
  const [pick, setPick] = useState(() => (months.find((m) => !m.partial) ?? months[0])?.month ?? "");
  const d = useMemo(() => {
    const i = months.findIndex((m) => m.month === pick);
    if (i < 0) return null;
    const m = months[i], full = monthRange(m.month), r = { from: full.from, to: m.partial ? today : full.to }, before = months[i + 1] ?? null;
    return { m, r, before, exp: l.expensesByCategory(r), products: productStats(l, r, before ? monthRange(before.month) : r).filter((p) => p.units > 0).slice(0, 10), recs: i === (months[0].partial ? 1 : 0) || i === 0 ? recommend(l, today).slice(0, 5) : [] };
  }, [months, pick, l, today]);
  if (!d) return <><PageHead title={t("rep.title")} /><div className="panel"><Empty title={t("rep.noMonths")} /></div></>;
  const { m, before } = d, p = (v: number) => fmt.pct(v, true);
  const rows: [string, number, number | null, boolean][] = (["revenue", "cogs", "grossProfit", "expenses", "netProfit"] as const).map((k) => [t(`metric.${k}`), m[k], before ? before[k] : null, k === "cogs" || k === "expenses"]);
  const csv = () => download(`${fileName(ds.business.name)}-${m.month}.csv`, toCsv([t("col.item"), fmt.month(m.month), before ? fmt.month(before.month) : ""], [...rows.map((r) => [r[0], r[1], r[2]]), [t("metric.sales"), m.orders, before?.orders], [t("metric.cash"), l.cashBalance(d.r.to)], [], ...d.exp.map((e) => [t(`cat.${e.category}`), e.amount]), [], ...d.products.map((x) => [x.product.name, x.grossProfit])]));
  return (
    <>
      <div className="no-print"><PageHead title={t("rep.title")}><select className="field w-auto" aria-label={t("rep.month")} value={pick} onChange={(e) => setPick(e.target.value)}>{months.map((x) => <option key={x.month} value={x.month}>{fmt.month(x.month)}{x.partial ? ` (${t("fin.partial")})` : ""}</option>)}</select><Button kind="secondary" onClick={csv}><Download size={17} aria-hidden />{t("rep.csv")}</Button>{!IS_MOBILE_APP && <Button onClick={() => window.print()}><Printer size={17} aria-hidden />{t("rep.print")}</Button>}</PageHead></div>
      <article className="panel mx-auto max-w-4xl p-6 sm:p-10 print:border-0 print:p-0">
        <header className="mb-8 border-b-2 border-ink pb-4"><p className="text-muted">{t("rep.heading")}</p><h2 className="text-3xl">{ds.business.name}</h2><p className="text-lg">{fmt.month(m.month)}{m.partial && ` (${t("fin.partial")})`}</p></header>
        <ProfitBridge steps={bridgeSteps(m, t)} fmt={fmt} />
        <h3 className="mt-10 mb-2 text-lg">{t("fin.statement")}</h3>
        <div className="overflow-x-auto"><table className="w-full"><thead className="text-sm text-muted"><tr className="border-b border-line2"><th /><th scope="col" className="py-1.5 ps-3 text-end font-medium">{fmt.month(m.month)}</th><th scope="col" className="py-1.5 ps-3 text-end font-medium">{before ? fmt.month(before.month) : "–"}</th><th scope="col" className="py-1.5 ps-3 text-end font-medium">{t("fin.change")}</th></tr></thead>
          <tbody>{rows.map(([n, a, b, inv]) => <tr key={n} className="border-b border-line"><th scope="row" className="py-2 text-start font-medium">{n}</th><td className="ps-3 text-end font-medium">{fmt.money(a)}</td><td className="ps-3 text-end text-muted">{b === null ? "–" : fmt.money(b)}</td><td className="ps-3 text-end"><Delta value={b === null ? null : change(a, b)} inverse={inv} format={p} /></td></tr>)}
            <tr className="border-b border-line"><th scope="row" className="py-2 text-start font-medium">{t("metric.margin")}</th><td className="ps-3 text-end font-medium">{fmt.pct(m.netMargin)}</td><td className="ps-3 text-end text-muted">{before ? fmt.pct(before.netMargin) : "–"}</td><td /></tr>
            <tr><th scope="row" className="py-2 text-start font-medium">{t("metric.cash")}, {fmt.date(d.r.to)}</th><td className="ps-3 text-end font-medium">{fmt.money(l.cashBalance(d.r.to))}</td><td /><td /></tr></tbody></table></div>
        <div className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
          <section><h3 className="mb-2 text-lg">{t("metric.expenses")}</h3><table className="w-full text-sm"><tbody>{d.exp.map((e) => <tr key={e.category} className="border-b border-line"><th scope="row" className="py-1.5 text-start font-normal">{t(`cat.${e.category}`)}</th><td className="ps-3 text-end">{fmt.money(e.amount)}</td></tr>)}</tbody></table></section>
          <section><h3 className="mb-2 text-lg">{t("rep.topProducts")}</h3><table className="w-full text-sm"><tbody>{d.products.map((x) => <tr key={x.product.id} className="border-b border-line"><th scope="row" className="py-1.5 text-start font-normal">{x.product.name}</th><td className="ps-3 text-end">{fmt.money(x.grossProfit)}</td></tr>)}</tbody></table></section>
        </div>
        {d.recs.length > 0 && <section className="mt-8"><h3 className="mb-2 text-lg">{t("rec.title")}, {fmt.date(today)}</h3><ul className="space-y-2">{d.recs.map((r) => <li key={r.id}><strong className="font-medium">{t(`rec.${r.type}.title`, fmt.params(r.params))}.</strong> {t(`rec.${r.type}.what`, fmt.params(r.params))}</li>)}</ul></section>}
        <footer className="mt-10 border-t border-line pt-3 text-sm text-muted">{t("rep.generated", { date: fmt.date(today) })}</footer>
      </article>
    </>
  );
}
