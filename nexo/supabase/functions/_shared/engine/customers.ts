import { addDays, daysBetween, inRange, rangeDays } from "./dates.ts";
import { change, lineRevenue, ratio, type Ledger } from "./metrics.ts";
import type { Customer, ISODate, Range } from "./types.ts";

export interface CustomerStat {
  customer: Customer;
  orders: number;
  spend: number;
  first: ISODate | null;
  last: ISODate | null;
  daysSince: number | null;
  /** Typical days between two orders; null with fewer than three orders. */
  cadence: number | null;
  inactive: boolean;
  /** Spend in the last 90 days against the 90 days before. */
  recent: number;
  earlier: number;
  recentChange: number | null;
  declining: boolean;
}

export interface CustomerOverview {
  total: number;
  active: number;
  fresh: number;
  returning: number;
  averageSpend: number;
  /** Orders per active customer per 30 days. */
  frequency: number;
  inactive: number;
  /** Share of the previous period's customers who bought again in this one; null without any. */
  retention: number | null;
  /** Share of orders that carry a customer: tells how complete these figures are. */
  coverage: number;
  rows: CustomerStat[];
}

export const INACTIVE_DAYS = 60;

export function customerStats(l: Ledger, r: Range, prev: Range, today: ISODate): CustomerOverview {
  const recentR: Range = { from: addDays(today, -89), to: today };
  const earlierR: Range = { from: addDays(today, -179), to: addDays(today, -90) };
  const acc = new Map(l.ds.customers.map((c) => [c.id, { orders: 0, spend: 0, first: null as ISODate | null, last: null as ISODate | null, all: 0, recent: 0, earlier: 0, earlierOrders: 0, recentOrders: 0, prev: false }]));
  let known = 0, orders = 0;
  for (const s of l.sales) {
    const now = inRange(s.sold_on, r);
    if (now) orders++;
    const a = s.customer_id ? acc.get(s.customer_id) : undefined;
    if (!a || s.sold_on > today) continue;
    const v = s.items.reduce((x, i) => x + lineRevenue(i), 0);
    a.first ??= s.sold_on;
    a.last = s.sold_on;
    a.all++;
    if (now) { known++; a.orders++; a.spend += v; }
    if (inRange(s.sold_on, prev)) a.prev = true;
    if (inRange(s.sold_on, recentR)) { a.recent += v; a.recentOrders++; }
    else if (inRange(s.sold_on, earlierR)) { a.earlier += v; a.earlierOrders++; }
  }
  const rows = l.ds.customers.map((customer): CustomerStat => {
    const a = acc.get(customer.id)!;
    const daysSince = a.last ? daysBetween(a.last, today) : null;
    const recentChange = change(a.recent, a.earlier);
    return {
      customer, orders: a.orders, spend: a.spend / 100, first: a.first, last: a.last, daysSince,
      cadence: a.all >= 3 ? daysBetween(a.first!, a.last!) / (a.all - 1) : null,
      inactive: daysSince !== null && daysSince > INACTIVE_DAYS,
      recent: a.recent / 100, earlier: a.earlier / 100, recentChange,
      // Down 40% or more, and by more orders than chance alone would explain (about 1 in 20).
      declining: a.earlierOrders >= 3 && recentChange !== null && recentChange <= -0.4
        && a.earlierOrders - a.recentOrders >= 1.64 * Math.sqrt(a.earlierOrders + a.recentOrders),
    };
  });
  const active = rows.filter((x) => x.orders > 0);
  const before = l.ds.customers.filter((c) => acc.get(c.id)!.prev);
  return {
    total: rows.length,
    active: active.length,
    fresh: active.filter((x) => inRange(x.first!, r)).length,
    returning: active.filter((x) => x.first! < r.from).length,
    averageSpend: Math.round(ratio(active.reduce((s, x) => s + x.spend * 100, 0), active.length)) / 100,
    frequency: ratio(known, active.length) * (30 / rangeDays(r)),
    inactive: rows.filter((x) => x.inactive).length,
    retention: before.length ? before.filter((c) => acc.get(c.id)!.orders > 0).length / before.length : null,
    coverage: ratio(known, orders),
    rows: rows.sort((a, b) => b.spend - a.spend),
  };
}
