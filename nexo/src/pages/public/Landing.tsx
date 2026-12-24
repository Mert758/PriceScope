import { Ledger, answer, change, customerStats, forecast, localToday, presetRange, previousRange, productStats, recommend, type Intent } from "@engine";
import { ChevronDown } from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { BuiltinAnswer } from "@/components/answer";
import { ProfitBridge, Sparkline, bridgeSteps } from "@/components/marks";
import { PlanTable } from "@/components/plans";
import { RecIcon, impactText } from "@/components/rec-card";
import { ButtonLink, Delta, cx } from "@/components/ui";
import { buildDemo } from "@/data/demo";
import { useFormat } from "@/lib/format";
import { usePlans } from "@/lib/plans";
import { useDark } from "@/lib/theme";


/** In dark mode the page opens with the core, fed by the demo business like the app itself. */
const Core = lazy(() => import("@/nexus/landing-core"));
const ASK: Intent[] = ["profit_change", "top_products", "forecast", "customers", "expenses"];

export default function Landing() {
  const { t } = useTranslation(), fmt = useFormat("USD"), dark = useDark(), plans = usePlans(), { hash } = useLocation(), [ask, setAsk] = useState<Intent>("profit_change");
  useEffect(() => { document.title = `NEXO: ${t("land.headline")}`; }, [t]);
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  // Nothing on this page is a mock-up: the figures are calculated from the demo business as the page opens.
  const d = useMemo(() => {
    const today = localToday(), l = new Ledger(buildDemo(today)), r = presetRange("30d", today), prev = previousRange(r);
    return { today, l, now: l.summary(r), before: l.summary(prev), recs: recommend(l, today).slice(0, 3), products: productStats(l, r, prev).filter((p) => p.units), cust: customerStats(l, r, prev, today), f: forecast(l, today, 90) };
  }, []);
  const reply = useMemo(() => answer(d.l, d.today, t(`ai.q.${ask}`), ask), [d, ask, t]);
  const up = [...d.products].slice(0, 3), down = d.products.filter((p) => p.flags.includes("declining")).slice(0, 1);
  const lapsed = d.cust.rows.filter((c) => c.declining).slice(0, 3);
  const cta = <div className="flex flex-wrap gap-3"><ButtonLink size="lg" to="/signup">{t("land.start")}</ButtonLink><ButtonLink size="lg" kind="secondary" to="/demo">{t("land.demo")}</ButtonLink></div>;
  return (
    <>
      <section className="mx-auto max-w-[1200px] px-5 pt-14 pb-16 lg:pt-20">
        <div className="grid items-end gap-x-16 gap-y-7 lg:grid-cols-[1.35fr_1fr] dark:items-center"><div><h1 className="text-[2.6rem] leading-[1.06] break-words max-[380px]:text-[2.1rem] tracking-[-0.028em] sm:text-6xl">{t("land.headline")}</h1>{dark && <div className="mt-6"><p className="mb-7 max-w-xl text-lg text-soft">{t("land.sub")}</p>{cta}</div>}</div>{dark ? <Suspense fallback={<div className="aspect-square w-full max-w-md" />}><Core ledger={d.l} today={d.today} /></Suspense> : <div><p className="mb-6 text-lg text-soft">{t("land.sub")}</p>{cta}</div>}</div>
        <figure className="mt-14 border-t border-line pt-8">
          <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1.75fr_1fr]">
            <ProfitBridge tall grow steps={bridgeSteps(d.now, t)} fmt={fmt} />
            <div><h2 className="text-base">{t("land.found")}</h2><ul className="mt-2 divide-y divide-line">{d.recs.map((r) => <li key={r.id} className="flex items-start gap-3 py-3"><RecIcon type={r.type} /><div><p className="leading-snug font-medium">{t(`rec.${r.type}.title`, fmt.params(r.params))}</p><p className="text-sm text-muted">{impactText(r, fmt, t)}</p></div></li>)}</ul></div>
          </div>
          <figcaption className="mt-7 text-sm text-muted">{t("land.heroCaption")}</figcaption>
        </figure>
      </section>

      <section id="preview" className="scroll-mt-16 border-y border-line bg-bg">
        <div className="mx-auto grid max-w-[1200px] gap-x-14 gap-y-8 px-5 py-20 lg:grid-cols-[1fr_1.6fr] [&>*]:min-w-0">
          <div><h2 className="text-3xl tracking-tight">{t("land.demoTitle")}</h2><p className="mt-3 max-w-prose text-soft">{t("land.demoBody")}</p>
            <ul className="mt-6 space-y-1">{ASK.map((k) => <li key={k}><button type="button" aria-pressed={ask === k} onClick={() => setAsk(k)} className={cx("w-full rounded-lg px-4 py-2.5 text-start transition-colors", ask === k ? "bg-surface font-medium shadow-[inset_0_0_0_1.5px_var(--c-accent)]" : "text-soft hover:bg-sunken")}>{t(`ai.q.${k}`)}</button></li>)}</ul>
            <div className="mt-6 ps-4"><ButtonLink kind="secondary" to="/demo">{t("land.demo")}</ButtonLink></div></div>
          <div className="panel min-h-[420px] p-6 text-[15px]" aria-live="polite"><p className="ms-auto mb-5 w-fit rounded-xl rounded-ee-sm bg-tint px-4 py-2.5">{t(`ai.q.${ask}`)}</p><BuiltinAnswer key={ask} a={reply} fmt={fmt} /></div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-[1200px] scroll-mt-16 px-5 py-20">
        <h2 className="max-w-xl text-3xl tracking-tight">{t("land.featTitle")}</h2>
        <div className="mt-10 divide-y divide-line border-y border-line">
          <Feature title={t("land.f1")} body={t("land.f1b")}><dl className="grid grid-cols-2 gap-6 sm:grid-cols-3">{([["revenue", fmt.money(d.now.revenue), change(d.now.revenue, d.before.revenue), false], ["expenses", fmt.money(d.now.expenses), change(d.now.expenses, d.before.expenses), true], ["margin", fmt.pct(d.now.netMargin), d.now.netMargin - d.before.netMargin, false]] as const).map(([k, v, c, inv]) =>  <div key={k}><dt className="text-sm text-muted">{t(`metric.${k}`)}</dt><dd className="text-2xl font-semibold tracking-tight">{v}</dd><dd><Delta value={c} inverse={inv} format={(x) => (k === "margin" ? fmt.pt(x, true) : fmt.pct(x, true))} /></dd></div>)}</dl></Feature>
          <Feature title={t("land.f2")} body={t("land.f2b")}><ul className="divide-y divide-line">{[...up, ...down].map((p) => <li key={p.product.id} className="flex items-center gap-4 py-2 text-[15px]"><span className="min-w-0 flex-1 truncate font-medium">{p.product.name}</span><Sparkline values={p.spark} label={t("prod.trend")} /><span className="w-20 text-end tabular-nums">{fmt.money(p.grossProfit)}</span><span className="w-20 text-end max-sm:hidden">{p.trend !== null && <Delta value={p.trend} format={(x) => fmt.pct(x, true)} />}</span></li>)}</ul></Feature>
          {d.f.ok && <Feature title={t("land.f3")} body={t("land.f3b")}><CashFan days={d.f.days} />
            <div className="mt-3 flex flex-wrap justify-between gap-3 text-sm"><span><span className="block text-muted">{t("cash.balance")}</span><strong className="font-semibold">{fmt.money(d.f.start)}</strong></span><span className="text-end"><span className="block text-muted">{t("cash.expected", { days: 90 })}</span><strong className="font-semibold">{fmt.money(d.f.end.low)} – {fmt.money(d.f.end.high)}</strong></span></div></Feature>}
          <Feature title={t("land.f4")} body={t("land.f4b")}><ul className="divide-y divide-line">{lapsed.map((c) => <li key={c.customer.id} className="flex items-center gap-4 py-2 text-[15px]"><span className="min-w-0 flex-1 truncate font-medium">{c.customer.name}</span><span className="text-muted max-sm:hidden">{t("cust.last")}: {fmt.day(c.last!)}</span><span className="w-20 text-end"><Delta value={c.recentChange} format={(x) => fmt.pct(x, true)} /></span></li>)}</ul></Feature>
          <div className="grid gap-x-14 gap-y-8 py-10 md:grid-cols-2"><div><h3 className="text-xl">{t("land.f5")}</h3><p className="mt-2 max-w-prose text-soft">{t("land.f5b")}</p></div><div><h3 className="text-xl">{t("land.f6")}</h3><p className="mt-2 max-w-prose text-soft">{t("land.f6b")}</p></div></div>
        </div>
      </section>

      <section className="bg-navy text-white"><div className="mx-auto max-w-[1200px] px-5 py-20"><h2 className="text-3xl tracking-tight">{t("land.howTitle")}</h2><ol className="mt-10 grid gap-10 md:grid-cols-3">{[1, 2, 3].map((n) => <li key={n} className="border-t border-white/25 pt-5"><p className="text-lg font-medium">{n}. {t(`land.s${n}`)}</p><p className="mt-2 max-w-xs opacity-80">{t(`land.s${n}b`)}</p></li>)}</ol></div></section>

      <section id="pricing" className="mx-auto max-w-[1200px] scroll-mt-16 px-5 py-20"><h2 className="text-3xl tracking-tight">{t("land.priceTitle")}</h2><p className="mt-2 mb-8 text-soft">{t("land.priceSub")}</p><PlanTable plans={plans} action={(p) => (p.price_cents === null ? <ButtonLink kind="secondary" to="/contact">{t("bill.talk")}</ButtonLink> : <ButtonLink kind={p.id === "growth" ? "primary" : "secondary"} to="/signup">{t("land.trial")}</ButtonLink>)} /></section>

      <section id="faq" className="scroll-mt-16 border-t border-line bg-bg"><div className="mx-auto grid max-w-[1200px] gap-x-14 gap-y-8 px-5 py-20 lg:grid-cols-[1fr_1.9fr]"><h2 className="text-3xl tracking-tight">{t("land.faqTitle")}</h2><div className="divide-y divide-line border-y border-line">{[1, 2, 3, 4, 5, 6].map((n) => <details key={n} className="group"><summary className="flex list-none items-center justify-between gap-4 py-4 text-lg font-medium [&::-webkit-details-marker]:hidden">{t(`land.q${n}`)}<ChevronDown size={19} aria-hidden className="shrink-0 text-muted transition-transform group-open:rotate-180" /></summary><p className="max-w-prose pb-5 text-soft">{t(`land.a${n}`)}</p></details>)}</div></div></section>

      <section className="mx-auto max-w-[1200px] px-5 py-20"><p className="mb-7 max-w-2xl text-2xl leading-tight font-semibold tracking-tight text-balance break-words sm:text-3xl">{t("land.closing")}</p>{cta}</section>
    </>
  );
}

const Feature = ({ title, body, children }: { title: string; body: string; children: ReactNode }) => <div className="grid items-center gap-x-14 gap-y-6 py-10 lg:grid-cols-[1fr_1.4fr]"><div><h3 className="text-xl">{title}</h3><p className="mt-2 max-w-prose text-soft">{body}</p></div><div className="min-w-0">{children}</div></div>;

function CashFan({ days }: { days: { expected: number; low: number; high: number }[] }) {
  const { t } = useTranslation(), max = Math.max(...days.map((d) => d.high)), min = Math.min(0, ...days.map((d) => d.low)), x = (i: number) => (i / (days.length - 1)) * 600, y = (v: number) => 156 - ((v - min) / (max - min)) * 150;
  const line = (k: "expected" | "low" | "high") => days.map((d, i) => `${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`);
  return <svg viewBox="0 0 600 160" role="img" aria-label={t("cash.chart")} className="w-full" style={{ direction: "ltr" }}><line x1="0" x2="600" y1={y(0)} y2={y(0)} stroke="var(--c-line2)" /><polygon points={[...line("high"), ...line("low").reverse()].join(" ")} fill="var(--c-accent)" opacity=".14" /><polyline points={line("expected").join(" ")} fill="none" stroke="var(--c-accent)" strokeWidth="2.5" /></svg>;
}
