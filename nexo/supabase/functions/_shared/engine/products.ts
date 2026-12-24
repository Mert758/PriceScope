import { addDays, inRange, rangeDays } from "./dates.ts";
import { change, lineCost, lineRevenue, ratio, type Ledger } from "./metrics.ts";
import type { ISODate, Product, Range } from "./types.ts";

export type ProductFlag = "most_profitable" | "least_profitable" | "best_seller" | "declining" | "rising_cost" | "loss_making";
export type ProductAdvice = "reprice" | "recost" | "renegotiate" | "promote" | "review" | "protect" | "keep";

export interface ProductStat {
  product: Product;
  units: number;
  revenue: number;
  cost: number;
  grossProfit: number;
  margin: number;
  prevUnits: number;
  prevGrossProfit: number;
  /** Change in units against the previous period; null without earlier sales. */
  trend: number | null;
  /** Average unit cost now against the previous period. */
  avgCost: number;
  costChange: number | null;
  spark: number[];
  flags: ProductFlag[];
  advice: ProductAdvice;
  /** Price that would bring the product to the average margin at today's cost, when that is within reach. */
  targetPrice: number | null;
}

/** Too few units make percentages meaningless, so trends need this many in the earlier period. */
export const MIN_UNITS = 10;
export const DECLINE = -0.2;
export const COST_RISE = 0.05;

export function productStats(l: Ledger, r: Range, prev: Range): ProductStat[] {
  const parts = Math.min(12, rangeDays(r));
  const size = Math.ceil(rangeDays(r) / parts);
  const marks: Range[] = [];
  for (let f = r.from; f <= r.to; f = addDays(f, size)) { const e = addDays(f, size - 1); marks.push({ from: f, to: e > r.to ? r.to : e }); }

  const acc = new Map(l.ds.products.map((p) => [p.id, { u: 0, rev: 0, cost: 0, pu: 0, prev: 0, pcost: 0, spark: marks.map(() => 0) }]));
  for (const s of l.sales) {
    const now = inRange(s.sold_on, r), before = inRange(s.sold_on, prev);
    if (!now && !before) continue;
    const slot = now ? marks.findIndex((m) => inRange(s.sold_on, m)) : -1;
    for (const i of s.items) {
      const a = i.product_id ? acc.get(i.product_id) : undefined;
      if (!a) continue;
      if (now) { a.u += i.quantity; a.rev += lineRevenue(i); a.cost += lineCost(i); a.spark[slot] += i.quantity; }
      else { a.pu += i.quantity; a.prev += lineRevenue(i); a.pcost += lineCost(i); }
    }
  }

  const sold = [...acc.values()].filter((a) => a.rev > 0);
  const overall = ratio(sold.reduce((s, a) => s + a.rev - a.cost, 0), sold.reduce((s, a) => s + a.rev, 0));

  const rows = l.ds.products.map((product): ProductStat => {
    const a = acc.get(product.id)!;
    const avgCost = a.u ? a.cost / a.u / 100 : product.unit_cost;
    const prevCost = a.pu ? a.pcost / a.pu / 100 : 0;
    const margin = ratio(a.rev - a.cost, a.rev);
    const trend = a.pu >= MIN_UNITS ? change(a.u, a.pu) : null;
    const costChange = a.u && a.pu ? change(avgCost, prevCost) : null;
    const flags: ProductFlag[] = [];
    if (a.rev > 0 && a.rev < a.cost) flags.push("loss_making");
    if (trend !== null && trend <= DECLINE) flags.push("declining");
    if (costChange !== null && costChange >= COST_RISE) flags.push("rising_cost");
    const thin = a.rev > 0 && margin < overall - 0.1;
    const target = thin && overall < 1 ? Math.ceil((avgCost / (1 - overall)) * 20) / 20 : null;
    // Beyond a quarter more, a price alone is not a realistic answer: the cost has to move too.
    const within = target !== null && target <= product.price * 1.25;
    const advice: ProductAdvice = flags.includes("rising_cost") ? "renegotiate"
      : thin ? (flags.includes("declining") ? "review" : within ? "reprice" : "recost")
      : flags.includes("declining") ? "promote" : "keep";
    return {
      product, units: a.u, revenue: a.rev / 100, cost: a.cost / 100, grossProfit: (a.rev - a.cost) / 100, margin,
      prevUnits: a.pu, prevGrossProfit: (a.prev - a.pcost) / 100, trend, avgCost, costChange, spark: a.spark, flags, advice,
      targetPrice: within ? target : null,
    };
  });

  const ranked = rows.filter((x) => x.units > 0);
  const top = Math.max(1, Math.min(3, Math.floor(ranked.length / 3)));
  if (ranked.length >= 2) {
    const byProfit = [...ranked].sort((a, b) => b.grossProfit - a.grossProfit);
    byProfit.slice(0, top).forEach((x) => { x.flags.unshift("most_profitable"); if (x.advice === "keep") x.advice = "protect"; });
    byProfit.slice(-top).forEach((x) => { if (!x.flags.includes("most_profitable")) x.flags.push("least_profitable"); });
    [...ranked].sort((a, b) => b.units - a.units).slice(0, top).forEach((x) => x.flags.unshift("best_seller"));
  }
  return rows.sort((a, b) => b.grossProfit - a.grossProfit);
}

/** Average unit cost of recent sales against sales about three months earlier, per product. */
export function costDrift(l: Ledger, today: ISODate) {
  const now: Range = { from: addDays(today, -29), to: today };
  const then: Range = { from: addDays(today, -119), to: addDays(today, -90) };
  return productStats(l, now, then)
    .filter((s) => s.units > 0 && s.prevUnits > 0 && s.costChange !== null)
    .map((s) => ({ product: s.product, now: s.avgCost, before: s.avgCost / (1 + s.costChange!), change: s.costChange!, units: s.units, extra: s.units * (s.avgCost - s.avgCost / (1 + s.costChange!)) }));
}
