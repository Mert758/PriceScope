import { forecast, openInvoices } from "./cashflow.ts";
import { customerStats } from "./customers.ts";
import { rollingMonth } from "./dates.ts";
import { ratio, type Ledger } from "./metrics.ts";
import { costDrift, productStats } from "./products.ts";
import { category, date, int, money, pct, pt, text, type ISODate, type Range, type Value } from "./types.ts";

export type RecType = "expense_spike" | "product_decline" | "margin_drop" | "supplier_cost" | "cash_risk" | "customer_decline" | "overdue_invoices" | "low_margin_seller";
export type Confidence = "high" | "medium" | "low";

export interface Recommendation {
  /** Stable across days, so a dismissed finding stays dismissed. */
  id: string;
  type: RecType;
  /** Estimated effect per month, in the business currency. One-off amounts say so through `once`. */
  impact: number;
  once: boolean;
  confidence: Confidence;
  /** Fills the translated sentences for "what happened", "why it matters" and "what to do". */
  params: Record<string, Value>;
  /** The figures behind the finding. `label` is a translation key. */
  evidence: { label: string; value: Value }[];
}

const conf = (n: number, high: number, medium: number): Confidence => (n >= high ? "high" : n >= medium ? "medium" : "low");
const round = (n: number) => Math.round(n * 100) / 100;

/** Findings from recorded data, largest estimated monthly effect first. Pure rules, no language model. */
export function recommend(l: Ledger, today: ISODate): Recommendation[] {
  const out: Recommendation[] = [];
  const m0 = rollingMonth(today), m1 = rollingMonth(today, 1), m2 = rollingMonth(today, 2), m3 = rollingMonth(today, 3);
  const now = l.summary(m0);
  if (!l.first || l.first > m1.from) return out;
  const full = l.first <= m3.from;

  // 1. Categories well above their own average of the three months before.
  const past = (full ? [m1, m2, m3] : [m1]).map((r) => new Map(l.expensesByCategory(r).map((x) => [x.category, x.amount])));
  for (const e of l.expensesByCategory(m0)) {
    const seen = past.map((m) => m.get(e.category) ?? 0);
    const avg = seen.reduce((a, b) => a + b, 0) / seen.length;
    const diff = e.amount - avg;
    if (avg > 0 && diff / avg >= 0.25 && diff >= now.revenue * 0.01) {
      out.push({
        id: `expense_spike:${e.category}`, type: "expense_spike", impact: round(diff), once: false,
        confidence: full && Math.max(...seen) < e.amount ? "high" : "medium",
        params: { category: category(e.category), change: pct(diff / avg), extra: money(diff) },
        evidence: [
          { label: "last_month", value: money(e.amount) }, { label: "average_before", value: money(avg) },
          { label: "months_compared", value: int(seen.length) }, { label: "share_of_revenue", value: pct(ratio(e.amount, now.revenue)) },
        ],
      });
    }
  }

  // 2. Products losing sales, measured by the gross profit they no longer bring in.
  const stats = productStats(l, m0, m1);
  for (const s of stats) {
    const lost = s.prevGrossProfit - s.grossProfit;
    if (s.trend === null || s.trend > -0.2 || lost < now.revenue * 0.002) continue;
    out.push({
      id: `product_decline:${s.product.id}`, type: "product_decline", impact: round(lost), once: false, confidence: conf(s.prevUnits, 60, 25),
      params: { product: text(s.product.name), change: pct(-s.trend), lost: money(lost) },
      evidence: [
        { label: "units_now", value: int(s.units) }, { label: "units_before", value: int(s.prevUnits) },
        { label: "gross_profit_now", value: money(s.grossProfit) }, { label: "gross_profit_before", value: money(s.prevGrossProfit) },
      ],
    });
  }

  // 3. Gross margin down by 1.5 points or more against the average of the earlier months.
  const base: Range = { from: (full ? m3 : m1).from, to: m1.to };
  const ref = l.summary(base);
  const drop = ref.grossMargin - now.grossMargin;
  if (ref.revenue > 0 && drop >= 0.015) {
    out.push({
      id: "margin_drop", type: "margin_drop", impact: round(drop * now.revenue), once: false, confidence: conf(now.orders, 150, 40),
      params: { drop: pt(drop), lost: money(drop * now.revenue) },
      evidence: [
        { label: "gross_margin_now", value: pct(now.grossMargin) }, { label: "gross_margin_before", value: pct(ref.grossMargin) },
        { label: "revenue_now", value: money(now.revenue) }, { label: "cogs_now", value: money(now.cogs) },
      ],
    });
  }

  // 4. Rising unit costs, grouped by supplier.
  const supplier = new Map(l.ds.suppliers.map((s) => [s.id, s.name]));
  const groups = new Map<string, ReturnType<typeof costDrift>>();
  for (const d of costDrift(l, today)) {
    if (d.change < 0.05) continue;
    const k = d.product.supplier_id ?? `p:${d.product.id}`;
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  for (const [k, g] of groups) {
    const extra = g.reduce((s, d) => s + d.extra, 0);
    if (extra < now.revenue * 0.002) continue;
    g.sort((a, b) => b.extra - a.extra);
    out.push({
      id: `supplier_cost:${k}`, type: "supplier_cost", impact: round(extra), once: false, confidence: conf(g.reduce((s, d) => s + d.units, 0), 80, 25),
      params: { supplier: text(supplier.get(k) ?? g[0].product.name), change: pct(g.reduce((s, d) => s + d.change * d.extra, 0) / extra), extra: money(extra) },
      evidence: g.slice(0, 3).flatMap((d) => [
        { label: "product", value: text(d.product.name) }, { label: "unit_cost_before", value: money(d.before) }, { label: "unit_cost_now", value: money(d.now) },
      ]),
    });
  }

  // 5. Cash running low within 60 days.
  const f = forecast(l, today, 60);
  if (f.ok) {
    const r = f.risks.find((x) => x.type === "negative_expected" || x.type === "negative_low" || x.type === "thin_buffer");
    if (r) {
      const out14 = ((f.outflow.recurring + f.outflow.bills + f.outflow.variable) / 60) * 14;
      out.push({
        id: "cash_risk", type: "cash_risk", impact: round(Math.max(out14 - f.lowest.expected, 0)), once: true,
        confidence: r.type === "negative_low" ? "low" : f.backtestError !== null && f.backtestError < 0.1 ? "medium" : "low",
        params: { amount: money(f.lowest.expected), date: date(f.lowest.date), buffer: money(out14) },
        evidence: [
          { label: "cash_now", value: money(f.start) }, { label: "lowest_expected", value: money(f.lowest.expected) },
          { label: "cautious_case", value: money(Math.min(...f.days.map((d) => d.low))) }, { label: "two_weeks_of_costs", value: money(out14) },
        ],
      });
    }
  }

  // 6. Regular customers who order much less than before.
  const cs = customerStats(l, m0, m1, today).rows.filter((c) => c.declining);
  const lostSpend = cs.reduce((s, c) => s + (c.earlier - c.recent), 0) / 3;
  if (cs.length && lostSpend >= now.revenue * 0.002) {
    const worst = [...cs].sort((a, b) => b.earlier - b.recent - (a.earlier - a.recent)).slice(0, 3);
    const gm = Math.max(0, now.grossMargin);
    out.push({
      id: "customer_decline", type: "customer_decline", impact: round(lostSpend * gm), once: false, confidence: conf(cs.length, 8, 3),
      params: { count: int(cs.length), lost: money(lostSpend), names: text(worst.map((c) => c.customer.name).join(", ")) },
      evidence: [
        { label: "spend_last_90", value: money(cs.reduce((s, c) => s + c.recent, 0)) },
        { label: "spend_90_before", value: money(cs.reduce((s, c) => s + c.earlier, 0)) },
        { label: "gross_margin_now", value: pct(gm) },
      ],
    });
  }

  // 7. Customer invoices past their due date.
  const inv = openInvoices(l, today);
  if (inv.overdue > 0) {
    const late = inv.open.filter((v) => v.direction === "receivable" && v.due_on < today).sort((a, b) => (a.due_on < b.due_on ? -1 : 1));
    out.push({
      id: "overdue_invoices", type: "overdue_invoices", impact: inv.overdue, once: true, confidence: "high",
      params: { count: int(late.length), amount: money(inv.overdue), oldest: date(late[0].due_on) },
      evidence: late.slice(0, 3).flatMap((v) => [{ label: "invoice", value: text(`${v.party}, ${v.number}`) }, { label: "amount", value: money(v.amount) }, { label: "due", value: date(v.due_on) }]),
    });
  }

  // 8. The popular product that earns clearly less per sale than the rest.
  const seller = stats.filter((s) => (s.advice === "reprice" || s.advice === "recost") && s.units >= 25).sort((a, b) => b.units - a.units)[0];
  if (seller) {
    // A cautious step: at most 8% above today's price, with a tenth of the units lost.
    const price = Math.min(seller.targetPrice ?? Infinity, Math.round(seller.product.price * 1.08 * 20) / 20);
    const gain = seller.units * 0.9 * (price - seller.avgCost) - seller.grossProfit;
    if (gain > now.revenue * 0.001) {
      out.push({
        id: `low_margin_seller:${seller.product.id}`, type: "low_margin_seller", impact: round(gain), once: false, confidence: "low",
        params: { product: text(seller.product.name), margin: pct(seller.margin), price: money(price), gain: money(gain) },
        evidence: [
          { label: "units_now", value: int(seller.units) }, { label: "current_price", value: money(seller.product.price) },
          { label: "unit_cost_now", value: money(seller.avgCost) }, { label: "gross_margin_now", value: pct(now.grossMargin) },
        ],
      });
    }
  }
  return out.sort((a, b) => b.impact - a.impact);
}
