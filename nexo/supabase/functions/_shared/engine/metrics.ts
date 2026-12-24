import { addDays, buckets, inRange, monthOf, monthRange, type Bucket } from "./dates.ts";
import type { Dataset, Expense, ExpenseCategory, ISODate, Range, Sale, SaleItem } from "./types.ts";

// All sums run in whole cents, so totals on different pages can never drift apart.
export const cents = (n: number) => Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7));
export const lineRevenue = (i: SaleItem) => cents(i.quantity * i.unit_price) - cents(i.discount);
export const lineCost = (i: SaleItem) => cents(i.quantity * i.unit_cost);
/** Percentage change, or null when there is no earlier value to compare with. */
export const change = (now: number, before: number): number | null => (before === 0 ? null : (now - before) / Math.abs(before));
export const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);

interface Day { sales: number; invoiced: number; cogs: number; opex: number; orders: number; units: number; cashIn: number; cashOut: number }
const emptyDay = (): Day => ({ sales: 0, invoiced: 0, cogs: 0, opex: 0, orders: 0, units: 0, cashIn: 0, cashOut: 0 });

export interface Summary {
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMargin: number;
  /** Every cost except stock purchases, which reach profit through cost of goods sold. */
  expenses: number;
  netProfit: number;
  netMargin: number;
  orders: number;
  units: number;
  averageOrder: number;
  activeCustomers: number;
  cashIn: number;
  cashOut: number;
}

/**
 * Definitions (also shown to users in the help page):
 *   revenue       completed sales after discounts + receivable invoices on their issue date
 *   cogs          quantity x unit cost on the day of sale + direct cost of invoices
 *   gross profit  revenue - cogs
 *   expenses      expenses and payable invoices, except category "inventory"
 *   net profit    gross profit - expenses
 *   cash          opening balance + sales + paid invoices - paid expenses +/- other cash movements
 */
export class Ledger {
  readonly ds: Dataset;
  readonly days = new Map<ISODate, Day>();
  /** Sales that count: completed ones, oldest first. */
  readonly sales: Sale[];
  /** Expenses and payable invoices in one list. */
  readonly costs: (Pick<Expense, "id" | "spent_on" | "amount" | "category" | "vendor" | "description" | "paid_on" | "due_on" | "recurring">)[];
  readonly first: ISODate | null;
  readonly last: ISODate | null;

  constructor(ds: Dataset) {
    this.ds = ds;
    const day = (d: ISODate) => {
      let x = this.days.get(d);
      if (!x) this.days.set(d, (x = emptyDay()));
      return x;
    };
    this.sales = ds.sales.filter((s) => s.status === "completed").sort((a, b) => (a.sold_on < b.sold_on ? -1 : a.sold_on > b.sold_on ? 1 : 0));
    for (const s of this.sales) {
      const d = day(s.sold_on);
      d.orders++;
      for (const i of s.items) {
        const rev = lineRevenue(i);
        d.sales += rev;
        d.cogs += lineCost(i);
        d.units += i.quantity;
        d.cashIn += rev;
      }
    }
    this.costs = ds.expenses.map((e) => ({ ...e }));
    for (const v of ds.invoices) {
      if (v.direction === "receivable") {
        const d = day(v.issued_on);
        d.invoiced += cents(v.amount);
        d.cogs += cents(v.direct_cost);
        if (v.paid_on) day(v.paid_on).cashIn += cents(v.amount);
      } else {
        this.costs.push({
          id: v.id, spent_on: v.issued_on, amount: v.amount, category: v.category, vendor: v.party,
          description: v.number, paid_on: v.paid_on, due_on: v.due_on, recurring: false,
        });
      }
    }
    for (const e of this.costs) {
      if (e.category !== "inventory") day(e.spent_on).opex += cents(e.amount);
      if (e.paid_on) day(e.paid_on).cashOut += cents(e.amount);
    }
    for (const c of ds.cash) {
      if (c.amount >= 0) day(c.occurred_on).cashIn += cents(c.amount);
      else day(c.occurred_on).cashOut += -cents(c.amount);
    }
    const keys = [...this.days.keys()].sort();
    this.first = keys[0] ?? null;
    this.last = keys[keys.length - 1] ?? null;
  }

  private total(r: Range): Day {
    const t = emptyDay();
    const add = (d: Day) => { for (const k in t) t[k as keyof Day] += d[k as keyof Day]; };
    // Walk whichever is shorter: the calendar or the recorded days.
    if (r.from <= r.to) for (const [d, v] of this.days) if (inRange(d, r)) add(v);
    return t;
  }

  /** Is there any record on or before this period's end and at least one inside it? */
  hasData(r: Range) { for (const d of this.days.keys()) if (inRange(d, r)) return true; return false; }

  salesIn(r: Range) { return this.sales.filter((s) => inRange(s.sold_on, r)); }

  summary(r: Range): Summary {
    const t = this.total(r);
    const revenue = t.sales + t.invoiced;
    const gross = revenue - t.cogs;
    const net = gross - t.opex;
    const customers = new Set<string>();
    for (const s of this.sales) if (s.customer_id && inRange(s.sold_on, r)) customers.add(s.customer_id);
    return {
      revenue: revenue / 100, cogs: t.cogs / 100, grossProfit: gross / 100, grossMargin: ratio(gross, revenue),
      expenses: t.opex / 100, netProfit: net / 100, netMargin: ratio(net, revenue),
      orders: t.orders, units: t.units, averageOrder: t.orders ? Math.round(t.sales / t.orders) / 100 : 0,
      activeCustomers: customers.size, cashIn: t.cashIn / 100, cashOut: t.cashOut / 100,
    };
  }

  /** Cash held at the end of `asOf`. Movements before the opening date are already inside the opening balance. */
  cashBalance(asOf: ISODate): number {
    const b = this.ds.business;
    let c = cents(b.opening_balance);
    for (const [d, v] of this.days) if (d >= b.opening_date && d <= asOf) c += v.cashIn - v.cashOut;
    return c / 100;
  }

  series(r: Range, b: Bucket) {
    return buckets(r, b).map((x) => {
      const t = this.total(x);
      const revenue = t.sales + t.invoiced, gross = revenue - t.cogs;
      return {
        from: x.from, to: x.to, revenue: revenue / 100, grossProfit: gross / 100, cogs: t.cogs / 100, expenses: t.opex / 100,
        netProfit: (gross - t.opex) / 100, cashIn: t.cashIn / 100, cashOut: t.cashOut / 100, orders: t.orders,
      };
    });
  }

  /** Calendar months, oldest first, ending with the month of `today`. Empty leading months are dropped. */
  months(today: ISODate, count: number) {
    const out: ({ month: string; partial: boolean } & Summary)[] = [];
    let m = monthOf(today);
    for (let i = 0; i < count && this.first && m >= monthOf(this.first); i++) {
      const r = monthRange(m);
      out.unshift({ month: m, partial: r.to > today, ...this.summary({ from: r.from, to: r.to > today ? today : r.to }) });
      m = monthOf(addDays(r.from, -1));
    }
    return out;
  }

  /** Cost per category, largest first. `includeStock` adds stock purchases, which are cash costs but not operating expenses. */
  expensesByCategory(r: Range, includeStock = false) {
    const m = new Map<ExpenseCategory, number>();
    for (const e of this.costs) {
      if (inRange(e.spent_on, r) && (includeStock || e.category !== "inventory")) m.set(e.category, (m.get(e.category) ?? 0) + cents(e.amount));
    }
    return [...m].map(([category, c]) => ({ category, amount: c / 100 })).sort((a, b) => b.amount - a.amount);
  }

  /** Sales revenue per product category, largest first. Invoices are returned under `null`. */
  revenueByCategory(r: Range) {
    const cat = new Map(this.ds.products.map((p) => [p.id, p.category]));
    const m = new Map<string, number>();
    for (const s of this.salesIn(r)) for (const i of s.items) {
      const k = (i.product_id && cat.get(i.product_id)) || "";
      m.set(k, (m.get(k) ?? 0) + lineRevenue(i));
    }
    const rows: { category: string | null; kind: "sales" | "invoices"; amount: number }[] =
      [...m].map(([c, v]) => ({ category: c || null, kind: "sales" as const, amount: v / 100 }));
    const inv = this.total(r).invoiced;
    if (inv) rows.push({ category: null, kind: "invoices", amount: inv / 100 });
    return rows.sort((a, b) => b.amount - a.amount);
  }

  /** Sum of monthly bills in the period: explains jumps when a period holds two rents or none. */
  recurringTotal(r: Range) {
    return this.costs.reduce((s, e) => s + (e.recurring && e.category !== "inventory" && inRange(e.spent_on, r) ? cents(e.amount) : 0), 0) / 100;
  }
}
