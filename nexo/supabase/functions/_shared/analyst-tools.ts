import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import {
  Ledger, customerStats, forecast, isISODate, openInvoices, previousRange, productStats, recommend, type ISODate, type Range,
} from "./engine/index.ts";

export interface ToolUse { name: string; input: unknown; result: unknown }

const period = {
  type: "object", additionalProperties: false, required: ["from", "to"],
  properties: {
    from: { type: "string", description: "First day, YYYY-MM-DD" },
    to: { type: "string", description: "Last day, YYYY-MM-DD, included" },
  },
} as const;
const none = { type: "object", additionalProperties: false, properties: {}, required: [] } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const share = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 1000);

function range(x: unknown): Range {
  const { from, to } = (x ?? {}) as Partial<Range>;
  if (!isISODate(from) || !isISODate(to) || from > to) throw new Error("from and to must be valid dates (YYYY-MM-DD) with from <= to");
  return { from, to };
}

/** The model never calculates totals itself: each tool returns finished figures from the engine. */
export function analystTools(l: Ledger, today: ISODate, used: ToolUse[]) {
  const make = (name: string, description: string, inputSchema: typeof period | typeof none, run: (input: unknown) => unknown) =>
    betaTool({
      name, description, inputSchema,
      // deno-lint-ignore require-await
      run: async (input: unknown) => {
        const result = run(input);
        used.push({ name, input, result });
        return JSON.stringify(result);
      },
    });
  const summary = (r: Range) => {
    const s = l.summary(r);
    return { ...r, has_records: l.hasData(r), revenue: s.revenue, cost_of_goods_sold: s.cogs, gross_profit: s.grossProfit, gross_margin: share(s.grossMargin), operating_expenses: s.expenses, net_profit: s.netProfit, net_margin: share(s.netMargin), orders: s.orders, average_order: s.averageOrder, active_customers: s.activeCustomers, cash_in: s.cashIn, cash_out: s.cashOut };
  };
  return [
    make("get_financial_summary", "Revenue, costs, profit, margins, orders and cash movements for one period and, for comparison, for the equally long period directly before it.", period, (i) => {
      const r = range(i);
      return { period: summary(r), previous_period: summary(previousRange(r)), monthly_bills_in_period: l.recurringTotal(r), monthly_bills_in_previous_period: l.recurringTotal(previousRange(r)) };
    }),
    make("get_monthly_history", "Profit and loss per calendar month for up to 24 months. The current month is partial.", none, () =>
      l.months(today, 24).map((m) => ({ month: m.month, partial: m.partial, revenue: m.revenue, gross_margin: share(m.grossMargin), operating_expenses: m.expenses, net_profit: m.netProfit, orders: m.orders }))),
    make("get_expense_breakdown", "Expenses per category for a period and the period before it, plus the ten largest single expenses. Stock purchases are listed apart because they reach profit through cost of goods sold.", period, (i) => {
      const r = range(i), before = new Map(l.expensesByCategory(previousRange(r), true).map((x) => [x.category, x.amount]));
      return {
        categories: l.expensesByCategory(r, true).map((x) => ({ category: x.category, amount: x.amount, previous_period: before.get(x.category) ?? 0, counts_as_operating_expense: x.category !== "inventory" })),
        largest: l.costs.filter((e) => e.spent_on >= r.from && e.spent_on <= r.to).sort((a, b) => b.amount - a.amount).slice(0, 10).map((e) => ({ date: e.spent_on, amount: e.amount, category: e.category, vendor: e.vendor, description: e.description })),
      };
    }),
    make("get_product_performance", "Units, revenue, cost, gross profit, margin and trend per product for a period, compared with the period before it. Trend is null when earlier sales are too few to compare.", period, (i) => {
      const r = range(i);
      return productStats(l, r, previousRange(r)).filter((p) => p.units || p.prevUnits).slice(0, 80).map((p) => ({ product: p.product.name, category: p.product.category, price: p.product.price, units: p.units, previous_units: p.prevUnits, unit_trend: share(p.trend), revenue: p.revenue, cost: p.cost, gross_profit: p.grossProfit, margin: share(p.margin), average_unit_cost: r2(p.avgCost), unit_cost_change: share(p.costChange), flags: p.flags }));
    }),
    make("get_customer_activity", "Customer numbers for a period, the best customers, and those who became inactive (no order for over 60 days) or order far less than before.", period, (i) => {
      const r = range(i), { rows, ...o } = customerStats(l, r, previousRange(r), today);
      const row = (c: (typeof rows)[number]) => ({ customer: c.customer.name, orders: c.orders, spend: c.spend, last_order: c.last, spend_last_90_days: c.recent, spend_90_days_before: c.earlier });
      return {
        total: o.total, active: o.active, new: o.fresh, returning: o.returning, average_spend: o.averageSpend, orders_per_customer_per_30_days: r2(o.frequency), inactive: o.inactive, retention: share(o.retention), share_of_orders_with_known_customer: share(o.coverage),
        top: rows.slice(0, 10).map(row),
        inactive_or_declining: rows.filter((c) => c.inactive || c.declining).sort((a, b) => b.earlier - b.recent - (a.earlier - a.recent)).slice(0, 15).map(row),
      };
    }),
    make("get_cash_forecast", "Current cash, open invoices, and the 30, 60 and 90 day projection with a cautious and an optimistic line. These are estimates, not results.", none, () => {
      const inv = openInvoices(l, today);
      return {
        cash_now: l.cashBalance(today), open_receivables: inv.receivable, open_payables: inv.payable, overdue_receivables: inv.overdue,
        projections: [30, 60, 90].map((h) => {
          const f = forecast(l, today, h);
          return f.ok ? { days: h, expected: f.end.expected, cautious: f.end.low, optimistic: f.end.high, lowest_point: f.lowest, expected_sales: f.inflow.sales, expected_invoice_payments: f.inflow.invoices, monthly_bills: f.outflow.recurring, open_bills: f.outflow.bills, other_costs: f.outflow.variable, risks: f.risks, method_error_last_28_days: share(f.backtestError) }
            : { days: h, unavailable: `needs ${f.needed} days of sales history, has ${f.historyDays}` };
        }),
        method: "Sales repeat the average of the same weekday over the last 8 weeks; monthly bills repeat; other costs continue at their 8-week average; invoices are paid when due.",
      };
    }),
    make("get_findings", "Problems and opportunities found by fixed rules, ordered by estimated monthly effect, each with its evidence and confidence.", none, () =>
      recommend(l, today).map((x) => ({ type: x.type, estimated_effect: x.impact, one_off: x.once, confidence: x.confidence, details: Object.fromEntries(Object.entries(x.params).map(([k, v]) => [k, v.v])), evidence: x.evidence.map((e) => ({ [e.label]: e.value.v })) }))),
  ];
}
