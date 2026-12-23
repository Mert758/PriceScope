import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Plan } from "@/lib/plans";
import type { PlanId } from "@/lib/workspace";
import { Badge, cx } from "./ui";

export const planPrice = (p: Plan, lang: string) => new Intl.NumberFormat(lang === "en" ? "en-US" : lang === "ar" ? "ar-u-nu-latn" : lang, { style: "currency", currency: p.currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: (p.price_cents ?? 0) % 100 ? 2 : 0 }).format((p.price_cents ?? 0) / 100);

/** The features come from the plan's own limits, so the list cannot promise what the plan does not contain. */
export function PlanTable({ plans, action, current }: { plans: Plan[]; action: (p: Plan) => ReactNode; current?: PlanId }) {
  const { t, i18n } = useTranslation();
  const features = (p: Plan, i: number): string[] => {
    const f = p.features, before = plans[i - 1], b = before?.features;
    const out = before ? [t("plan.f.everything", { plan: t(`plan.${before.id}`) })] : [t("plan.f.dashboard"), t("plan.f.recs"), t("plan.f.csv")];
    out.push(t("plan.f.ai", { count: f.ai_questions }));
    if (f.products && !b?.products) out.push(t("plan.f.products"));
    if (f.customers && !b?.customers) out.push(t("plan.f.customers"));
    if (f.cashflow && f.forecast_days !== b?.forecast_days) out.push(t("plan.f.cashflow", { days: f.forecast_days }));
    if (f.pdf && !b?.pdf) out.push(t("plan.f.pdf"));
    if (f.reports && !b?.reports) out.push(t("plan.f.reports"));
    if (f.history_months !== b?.history_months) out.push(t("plan.f.history", { count: f.history_months }));
    if (f.multi_business && !b?.multi_business) out.push(t("plan.f.multi"), t("plan.f.team"), t("plan.f.custom"), t("plan.f.support"));
    return out;
  };
  return (
    <ul className="panel grid overflow-hidden md:grid-cols-2 xl:grid-cols-4">
      {plans.map((p, i) => (
        <li key={p.id} className={cx("-me-px -mb-px flex flex-col border-e border-b border-line p-6", p.id === "growth" && "bg-tint")}>
          <h3 className="flex flex-wrap items-center justify-between gap-2 text-lg">{t(`plan.${p.id}`)}{p.id === current ? <Badge tone="good">{t("bill.yours")}</Badge> : p.id === "growth" && !current && <Badge tone="info">{t("plan.popular")}</Badge>}</h3>
          <p className="mt-1 min-h-11 text-[15px] text-soft">{t(`plan.${p.id}For`)}</p>
          <p className="mt-3 mb-5 flex min-h-11 items-end gap-2">{p.price_cents === null ? <span className="text-2xl font-semibold tracking-tight">{t("plan.custom")}</span> : <><span className="text-4xl font-semibold tracking-tight">{planPrice(p, i18n.language)}</span><span className="pb-1 text-sm text-muted">{t("plan.perMonth")}</span></>}</p>
          {action(p)}
          <ul className="mt-6 space-y-2 text-[15px]">{features(p, i).map((f) => <li key={f} className="flex gap-2.5"><Check size={17} aria-hidden className="mt-0.5 shrink-0 text-link" />{f}</li>)}</ul>
        </li>
      ))}
    </ul>
  );
}
