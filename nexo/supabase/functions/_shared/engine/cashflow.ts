import { addDays, addMonths, daysBetween, inRange, monthOf, weekday } from "./dates.ts";
import { cents, lineRevenue, type Ledger } from "./metrics.ts";
import type { ExpenseCategory, ISODate, Range } from "./types.ts";

export const HISTORY_DAYS = 56;
const MIN_HISTORY = 28;
/** An overdue customer invoice is assumed to arrive this many days from today. */
export const OVERDUE_DELAY = 14;
/** 80% of outcomes fall inside +/- 1.28 standard deviations of a normal distribution. */
const Z80 = 1.28;

export type CashRisk = "negative_expected" | "negative_low" | "thin_buffer" | "overdue_invoices" | "large_outflow";

export interface ScheduledItem { on: ISODate; amount: number; label: string; category: ExpenseCategory | null; kind: "invoice_in" | "bill_out" | "recurring_out"; overdue: boolean }

export interface Forecast {
  ok: true;
  today: ISODate;
  horizon: number;
  start: number;
  days: { date: ISODate; expected: number; low: number; high: number }[];
  end: { expected: number; low: number; high: number };
  lowest: { date: ISODate; expected: number };
  inflow: { sales: number; invoices: number };
  outflow: { recurring: number; bills: number; variable: number };
  scheduled: ScheduledItem[];
  dailyVariable: number;
  /** Share by which the same method missed actual sales receipts over the last 28 days; null if untestable. */
  backtestError: number | null;
  risks: { type: CashRisk; amount: number; date?: ISODate }[];
}
export interface NoForecast { ok: false; historyDays: number; needed: number }

function weekdayMeans(l: Ledger, r: Range) {
  const sum = Array(7).fill(0), n = Array(7).fill(0);
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) n[weekday(d)]++;
  for (const s of l.sales) if (inRange(s.sold_on, r)) sum[weekday(s.sold_on)] += s.items.reduce((x, i) => x + lineRevenue(i), 0);
  return sum.map((v, i) => (n[i] ? v / n[i] : 0));
}

export const openInvoices = (l: Ledger, today: ISODate) => {
  const open = l.ds.invoices.filter((v) => !v.paid_on || v.paid_on > today);
  const sum = (x: typeof open) => x.reduce((s, v) => s + cents(v.amount), 0) / 100;
  const inn = open.filter((v) => v.direction === "receivable"), out = open.filter((v) => v.direction === "payable");
  const late = inn.filter((v) => v.due_on < today);
  // Unpaid expenses are owed just like supplier invoices.
  const bills = l.ds.expenses.reduce((s, e) => s + (!e.paid_on || e.paid_on > today ? cents(e.amount) : 0), 0) / 100;
  return { receivable: sum(inn), payable: Math.round((sum(out) + bills) * 100) / 100, overdue: sum(late), overdueCount: late.length, open };
};

/**
 * Projection from recorded history. Assumptions, all shown next to the chart:
 *  1. sales repeat the average of the same weekday over the last 8 weeks;
 *  2. monthly bills repeat on the same day with their latest amount;
 *     The same goes for loan repayments and owner draws seen in at least two of the last three months;
 *  3. other paid costs continue at their 8-week daily average;
 *  4. open invoices and unpaid bills are settled on their due date, overdue ones in 14 days (in) or tomorrow (out).
 * The band widens with the square root of time, from the spread of weekly net cash.
 */
export function forecast(l: Ledger, today: ISODate, horizon: number): Forecast | NoForecast {
  const firstSale = l.sales[0]?.sold_on ?? null;
  const history = firstSale && firstSale <= today ? Math.min(HISTORY_DAYS, daysBetween(firstSale, today)) : 0;
  if (history < MIN_HISTORY) return { ok: false, historyDays: history, needed: MIN_HISTORY };

  // Today may still be open, so the history ends yesterday and covers whole weeks.
  const len = Math.floor(history / 7) * 7;
  const past: Range = { from: addDays(today, -len), to: addDays(today, -1) };
  const means = weekdayMeans(l, past);
  const end = addDays(today, horizon);

  // Variable costs actually paid in the window, without monthly bills.
  const key = (e: (typeof l.costs)[number]) => `${e.category}|${(e.vendor ?? "").toLowerCase()}|${e.vendor ? "" : (e.description ?? "").toLowerCase()}`;
  let variable = 0;
  const weekly = Array(len / 7).fill(0) as number[];
  const slot = (d: ISODate) => Math.floor(daysBetween(past.from, d) / 7);
  for (const e of l.costs) if (!e.recurring && e.paid_on && inRange(e.paid_on, past)) { variable += cents(e.amount); weekly[slot(e.paid_on)] -= cents(e.amount); }
  for (const s of l.sales) if (inRange(s.sold_on, past)) weekly[slot(s.sold_on)] += s.items.reduce((x, i) => x + lineRevenue(i), 0);
  const daily = variable / len;
  const mean = weekly.reduce((a, b) => a + b, 0) / weekly.length;
  const sdWeek = Math.sqrt(weekly.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, weekly.length - 1));

  const scheduled: ScheduledItem[] = [];
  for (const v of l.ds.invoices) {
    if (v.direction !== "receivable" || v.paid_on || v.issued_on > today) continue;
    const overdue = v.due_on < today;
    scheduled.push({ on: overdue ? addDays(today, OVERDUE_DELAY) : v.due_on === today ? addDays(today, 1) : v.due_on, amount: v.amount, label: `${v.party} (${v.number})`, category: null, kind: "invoice_in", overdue });
  }
  const groups = new Map<string, (typeof l.costs)[number][]>();
  for (const e of l.costs) {
    if (!e.paid_on || e.paid_on > today) {
      const due = e.paid_on ?? e.due_on ?? e.spent_on;
      scheduled.push({ on: due <= today ? addDays(today, 1) : due, amount: -e.amount, label: e.vendor ?? e.description ?? "", category: e.category, kind: "bill_out", overdue: due < today });
    }
    if (e.recurring) groups.set(key(e), [...(groups.get(key(e)) ?? []), e]);
  }
  for (const g of groups.values()) {
    const latest = g.reduce((a, b) => (b.spent_on > a.spent_on ? b : a));
    // A bill that has not appeared for over two months has probably ended.
    if (daysBetween(latest.spent_on, today) > 62) continue;
    const recorded = new Set(g.map((e) => monthOf(e.spent_on)));
    const anchor = g.reduce((a, b) => (b.spent_on.slice(8) > a.spent_on.slice(8) ? b : a)).spent_on;
    const base = `${monthOf(latest.spent_on)}-${anchor.slice(8)}`;
    for (let i = 1; i <= 5; i++) {
      const month = monthOf(addMonths(`${monthOf(latest.spent_on)}-01`, i));
      const d = addMonths(base, i);
      if (recorded.has(month) || d <= today || d > end) continue;
      scheduled.push({ on: d, amount: -latest.amount, label: latest.vendor ?? latest.description ?? "", category: latest.category, kind: "recurring_out", overdue: false });
    }
  }
  const moves = new Map<string, typeof l.ds.cash>();
  for (const c of l.ds.cash) {
    if ((c.kind !== "loan_repayment" && c.kind !== "owner_draw") || c.amount >= 0 || c.occurred_on > today || c.occurred_on <= addMonths(today, -3)) continue;
    const k = `${c.kind}|${c.note ?? ""}`;
    moves.set(k, [...(moves.get(k) ?? []), c]);
  }
  for (const g of moves.values()) {
    if (new Set(g.map((c) => monthOf(c.occurred_on))).size < 2) continue;
    const latest = g.reduce((a, b) => (b.occurred_on > a.occurred_on ? b : a));
    for (let i = 1; i <= 5; i++) {
      const on = addMonths(latest.occurred_on, i);
      if (on > today && on <= end) scheduled.push({ on, amount: latest.amount, label: latest.note ?? `@${latest.kind}`, category: null, kind: "recurring_out", overdue: false });
    }
  }
  scheduled.sort((a, b) => (a.on < b.on ? -1 : 1));
  const inHorizon = scheduled.filter((s) => s.on <= end);

  const start = cents(l.cashBalance(today));
  const late = inHorizon.filter((s) => s.kind === "invoice_in" && s.overdue);
  let bal = start, salesIn = 0, lateSoFar = 0;
  const days: Forecast["days"] = [{ date: today, expected: start / 100, low: start / 100, high: start / 100 }];
  for (let n = 1; n <= horizon; n++) {
    const d = addDays(today, n);
    const m = means[weekday(d)];
    salesIn += m;
    bal += m - daily;
    for (const s of inHorizon) if (s.on === d) bal += cents(s.amount);
    for (const s of late) if (s.on === d) lateSoFar += cents(s.amount);
    const band = Z80 * sdWeek * Math.sqrt(n / 7);
    // The cautious line also assumes that overdue invoices never arrive.
    days.push({ date: d, expected: Math.round(bal) / 100, low: Math.round(bal - band - lateSoFar) / 100, high: Math.round(bal + band) / 100 });
  }
  const sum = (k: ScheduledItem["kind"]) => Math.abs(inHorizon.filter((s) => s.kind === k).reduce((s, x) => s + cents(x.amount), 0)) / 100;
  const lowest = days.reduce((a, b) => (b.expected < a.expected ? b : a));

  // Would the method have been right a month ago?
  let backtestError: number | null = null;
  const cut = addDays(today, -28);
  if (firstSale! <= addDays(cut, -MIN_HISTORY)) {
    const m = weekdayMeans(l, { from: addDays(cut, -Math.min(len, Math.floor(daysBetween(firstSale!, cut) / 7) * 7)), to: addDays(cut, -1) });
    let guess = 0;
    for (let i = 0; i < 28; i++) guess += m[weekday(addDays(cut, i))];
    const actual = l.sales.filter((s) => s.sold_on >= cut && s.sold_on < today).reduce((s, x) => s + x.items.reduce((y, i) => y + lineRevenue(i), 0), 0);
    if (actual > 0) backtestError = Math.abs(guess - actual) / actual;
  }

  const outflow = { recurring: sum("recurring_out"), bills: sum("bill_out"), variable: Math.round(daily * horizon) / 100 };
  const twoWeeks = ((outflow.recurring + outflow.bills + outflow.variable) / horizon) * 14;
  const lowDay = days.find((d) => d.low < 0);
  const risks: Forecast["risks"] = [];
  if (lowest.expected < 0) risks.push({ type: "negative_expected", amount: lowest.expected, date: days.find((d) => d.expected < 0)!.date });
  else if (lowDay) risks.push({ type: "negative_low", amount: Math.min(...days.map((d) => d.low)), date: lowDay.date });
  if (lowest.expected >= 0 && lowest.expected < twoWeeks) risks.push({ type: "thin_buffer", amount: lowest.expected, date: lowest.date });
  const lateSum = scheduled.filter((s) => s.kind === "invoice_in" && s.overdue).reduce((s, x) => s + x.amount, 0);
  if (lateSum > 0) risks.push({ type: "overdue_invoices", amount: lateSum });
  const big = inHorizon.filter((s) => s.amount < 0).sort((a, b) => a.amount - b.amount)[0];
  if (big && start > 0 && cents(-big.amount) > start * 0.25) risks.push({ type: "large_outflow", amount: -big.amount, date: big.on });

  return {
    ok: true, today, horizon, start: start / 100, days,
    end: { expected: days[horizon].expected, low: days[horizon].low, high: days[horizon].high },
    lowest: { date: lowest.date, expected: lowest.expected },
    inflow: { sales: Math.round(salesIn) / 100, invoices: sum("invoice_in") }, outflow,
    scheduled: inHorizon, dailyVariable: Math.round(daily) / 100, backtestError, risks,
  };
}
