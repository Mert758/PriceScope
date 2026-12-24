import type { Recommendation } from "@engine";
import { AlertTriangle, Banknote, Boxes, ChevronDown, Clock, Receipt, Tag, TrendingDown, Truck, UserMinus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Format } from "@/lib/format";
import { Badge, cx } from "./ui";

const ICON: Record<Recommendation["type"], LucideIcon> = { expense_spike: Receipt, product_decline: Boxes, margin_drop: TrendingDown, supplier_cost: Truck, cash_risk: AlertTriangle, customer_decline: UserMinus, overdue_invoices: Clock, low_margin_seller: Tag };
export const RecIcon = ({ type }: { type: Recommendation["type"] }) => { const I = ICON[type] ?? Banknote; return <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-soft"><I size={18} aria-hidden /></span>; };

export const impactText = (r: Recommendation, fmt: Format, t: (k: string, o: Record<string, string>) => string) => t(r.type === "cash_risk" ? "rec.gap" : r.once ? "rec.once" : "rec.perMonth", { amount: fmt.money(r.impact) });

/** Answers the five questions every recommendation must answer: what, why, which data, what to do, how sure. */
export function RecCard({ rec, fmt, actions, open }: { rec: Recommendation; fmt: Format; actions?: ReactNode; open?: boolean }) {
  const { t } = useTranslation(), p = fmt.params(rec.params), s = (k: string) => t(`rec.${rec.type}.${k}`, p);
  return (
    <details open={open} className="group panel">
      <summary className="flex list-none items-center gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <RecIcon type={rec.type} />
        <span className="min-w-0 flex-1"><span className="block font-medium">{s("title")}</span><span className="block text-sm text-muted">{impactText(rec, fmt, t)}</span></span>
        <span className="max-sm:hidden"><Confidence level={rec.confidence} /></span>
        <ChevronDown size={18} aria-hidden className="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-x-8 gap-y-4 border-t border-line px-5 py-4 md:grid-cols-[1.4fr_1fr]">
        <dl className="space-y-3 text-[15px]">
          {(["what", "why", "action"] as const).map((k) => <div key={k}><dt className="text-sm text-muted">{t(`rec.${k}`)}</dt><dd className="max-w-prose">{s(k)}</dd></div>)}
          <div><dt className="text-sm text-muted">{t("rec.confidence")}</dt><dd><strong className="font-medium">{t(`rec.conf.${rec.confidence}`)}.</strong> {t(`rec.confNote.${rec.confidence}`)}</dd></div>
        </dl>
        <div><p className="mb-1 text-sm text-muted">{t("rec.data")}</p><dl className="text-sm">{rec.evidence.map((e, i) => <div key={i} className={cx("flex justify-between gap-4 border-b border-line py-1.5", (e.label === "product" || e.label === "invoice") && "font-medium")}><dt className="text-soft">{t(`ev.${e.label}`)}</dt><dd className="text-end font-medium tabular-nums">{fmt.value(e.value)}</dd></div>)}</dl></div>
        {actions && <div className="flex flex-wrap gap-2 md:col-span-2">{actions}</div>}
      </div>
    </details>
  );
}
export function Confidence({ level }: { level: Recommendation["confidence"] }) {
  const { t } = useTranslation();
  return <Badge tone={level === "high" ? "info" : "neutral"}>{t("rec.confidence")}: {t(`rec.conf.${level}`)}</Badge>;
}
