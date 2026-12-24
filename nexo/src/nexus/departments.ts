import {
  change, customerStats, forecast, int, money, pct, productStats, rollingMonth, date, num, text, addMonths,
  type ExpenseCategory, type Intent, type ISODate, type Ledger, type RecType, type Recommendation, type Value,
} from "@engine";
import type { Task } from "@/data/store";

/*
 * A department is a lens on the business's own records, not a pretend employee. `read` calculates its figures with
 * the engine each time it is asked. Departments without a data source return nothing and say what is missing.
 */
export type DeptId = "ceo" | "finance" | "marketing" | "sales" | "hr" | "legal" | "research" | "operations" | "support" | "product"
  | "it" | "security" | "data" | "strategy" | "procurement" | "logistics" | "quality" | "pr" | "bi" | "pm" | "social";

export interface Fact { /** Translation key. */ label: string; value: Value; change?: number | null; /** Up is bad. */ inverse?: boolean }
export interface Context { ledger: Ledger; today: ISODate; tasks: Task[]; recs: Recommendation[] }
export interface Department {
  id: DeptId; recs: RecType[]; intents: Intent[];
  /** Page with the full detail. */
  page: string | null;
  /** Departments it exchanges figures with; drawn as connections on the map. */
  links: DeptId[];
  read: ((c: Context) => Fact[]) | null;
}

const spans = (c: Context) => ({ now: rollingMonth(c.today), before: rollingMonth(c.today, 1) });
const sums = (c: Context) => { const { now, before } = spans(c); return { a: c.ledger.summary(now), b: c.ledger.summary(before), had: c.ledger.hasData(before) }; };
/** Cost of one category this month, against the month before and against revenue. */
const cost = (cat: ExpenseCategory) => (c: Context): Fact[] => {
  const { now, before } = spans(c), of = (r: typeof now) => c.ledger.expensesByCategory(r, true).find((x) => x.category === cat)?.amount ?? 0, a = of(now), rev = c.ledger.summary(now).revenue;
  return [{ label: `cat.${cat}`, value: money(a), change: change(a, of(before)), inverse: true }, ...(rev ? [{ label: "ev.share_of_revenue", value: pct(a / rev) }] : [])];
};
const ALL: RecType[] = ["cash_risk", "overdue_invoices", "customer_decline", "supplier_cost", "margin_drop", "expense_spike", "product_decline", "low_margin_seller"];

export const DEPARTMENTS: Department[] = [
  { id: "ceo", recs: ALL, intents: ["risks"], page: "", links: ["finance", "strategy", "pm"], read: (c) => { const { a, b, had } = sums(c); return [{ label: "metric.netProfit", value: money(a.netProfit), change: had ? change(a.netProfit, b.netProfit) : null }, { label: "metric.cash", value: money(c.ledger.cashBalance(c.today)) }, { label: "nx.fact.waiting", value: int(c.recs.length) }]; } },
  { id: "finance", recs: ["margin_drop", "overdue_invoices"], intents: ["profit_change", "margin", "cash"], page: "financials", links: ["bi", "procurement", "hr"], read: (c) => { const { a, b, had } = sums(c), d = (x: number, y: number) => (had ? change(x, y) : null); return [{ label: "metric.revenue", value: money(a.revenue), change: d(a.revenue, b.revenue) }, { label: "metric.expenses", value: money(a.expenses), change: d(a.expenses, b.expenses), inverse: true }, { label: "metric.netProfit", value: money(a.netProfit), change: d(a.netProfit, b.netProfit) }, { label: "metric.grossMargin", value: pct(a.grossMargin) }]; } },
  { id: "marketing", recs: ["customer_decline"], intents: ["customers"], page: "customers", links: ["sales", "pr", "support"], read: (c) => { const { now, before } = spans(c), s = customerStats(c.ledger, now, before, c.today); return [...cost("marketing")(c), { label: "cust.fresh", value: int(s.fresh) }, { label: "cust.inactive", value: int(s.inactive) }]; } },
  { id: "sales", recs: ["product_decline"], intents: ["revenue", "top_products"], page: "sales", links: ["product", "logistics", "finance"], read: (c) => { const { a, b, had } = sums(c); return [{ label: "metric.revenue", value: money(a.revenue), change: had ? change(a.revenue, b.revenue) : null }, { label: "metric.sales", value: int(a.orders), change: had ? change(a.orders, b.orders) : null }, { label: "metric.aov", value: money(a.averageOrder), change: had ? change(a.averageOrder, b.averageOrder) : null }]; } },
  { id: "hr", recs: [], intents: ["expenses"], page: "expenses", links: ["operations", "legal"], read: cost("payroll") },
  { id: "legal", recs: [], intents: [], page: null, links: ["security", "pr"], read: null },
  { id: "research", recs: [], intents: [], page: null, links: ["strategy", "product"], read: null },
  { id: "operations", recs: ["expense_spike"], intents: ["expenses"], page: "expenses", links: ["quality", "logistics", "procurement"], read: (c) => { const { a, b, had } = sums(c); return [{ label: "metric.cogs", value: money(a.cogs), change: had ? change(a.cogs, b.cogs) : null, inverse: true }, ...cost("utilities")(c).slice(0, 1), ...cost("maintenance")(c).slice(0, 1)]; } },
  { id: "support", recs: ["customer_decline"], intents: ["customers"], page: "customers", links: ["quality", "sales"], read: (c) => { const { now, before } = spans(c), s = customerStats(c.ledger, now, before, c.today); return [{ label: "metric.customers", value: int(s.active) }, ...(s.retention === null ? [] : [{ label: "cust.retention", value: pct(s.retention) }]), { label: "cust.frequency", value: num(s.frequency) }]; } },
  { id: "product", recs: ["product_decline", "low_margin_seller"], intents: ["top_products", "weak_products"], page: "products", links: ["quality", "sales", "data"], read: (c) => { const { now, before } = spans(c), p = productStats(c.ledger, now, before).filter((x) => x.units > 0); return [{ label: "nx.fact.selling", value: int(p.length) }, ...(p[0] ? [{ label: "prod.flag.most_profitable", value: text(p[0].product.name) }] : []), { label: "prod.flag.declining", value: int(p.filter((x) => x.flags.includes("declining")).length) }, { label: "prod.flag.rising_cost", value: int(p.filter((x) => x.flags.includes("rising_cost")).length) }]; } },
  { id: "it", recs: [], intents: ["expenses"], page: "expenses", links: ["security", "data"], read: cost("software") },
  { id: "security", recs: [], intents: [], page: "settings/team", links: ["it"], read: null },
  { id: "data", recs: [], intents: [], page: "import", links: ["bi", "it"], read: (c) => { const { now, before } = spans(c), d = c.ledger.ds; return [{ label: "nx.fact.records", value: int(d.sales.length + d.expenses.length + d.invoices.length + d.cash.length + d.products.length + d.customers.length) }, ...(c.ledger.last ? [{ label: "nx.fact.latest", value: date(c.ledger.last) }] : []), { label: "nx.fact.named", value: pct(customerStats(c.ledger, now, before, c.today).coverage) }, { label: "nx.fact.nocost", value: int(d.products.filter((p) => p.active && !p.unit_cost).length) }]; } },
  { id: "strategy", recs: ["cash_risk", "margin_drop"], intents: ["risks", "margin"], page: "overview", links: ["bi", "ceo"], read: (c) => { const { a } = sums(c), t = addMonths(c.today, -12), r = rollingMonth(t), y = c.ledger.summary(r); return [{ label: "nx.fact.yearRevenue", value: money(a.revenue), change: c.ledger.hasData(r) ? change(a.revenue, y.revenue) : null }, { label: "nx.fact.yearProfit", value: money(a.netProfit), change: c.ledger.hasData(r) ? change(a.netProfit, y.netProfit) : null }, { label: "metric.margin", value: pct(a.netMargin) }]; } },
  { id: "procurement", recs: ["supplier_cost"], intents: ["expenses"], page: "products", links: ["logistics", "quality"], read: (c) => [...cost("inventory")(c), { label: "nx.fact.suppliers", value: int(c.ledger.ds.suppliers.length) }] },
  { id: "logistics", recs: [], intents: ["expenses"], page: "expenses", links: ["operations"], read: cost("delivery") },
  { id: "quality", recs: [], intents: ["weak_products"], page: "sales", links: ["support", "product"], read: (c) => { const { now, before } = spans(c), all = c.ledger.ds.sales.filter((s) => s.sold_on >= now.from && s.sold_on <= now.to), back = all.filter((s) => s.status === "refunded").length; return [{ label: "nx.fact.refunds", value: int(back) }, ...(all.length ? [{ label: "nx.fact.refundRate", value: pct(back / all.length) }] : []), { label: "prod.flag.loss_making", value: int(productStats(c.ledger, now, before).filter((p) => p.flags.includes("loss_making")).length) }]; } },
  { id: "pr", recs: [], intents: [], page: null, links: ["marketing"], read: null },
  // Its page holds the connected networks, the composer and the history.
  { id: "social", recs: [], intents: [], page: null, links: ["marketing", "pr", "support"], read: null },
  { id: "bi", recs: ["cash_risk"], intents: ["forecast", "cash"], page: "cashflow", links: ["finance", "data", "strategy"], read: (c) => { const f = forecast(c.ledger, c.today, 30); return [{ label: "cash.balance", value: money(c.ledger.cashBalance(c.today)) }, ...(f.ok ? [{ label: "nx.fact.forecast30", value: money(f.end.expected) }, { label: "ev.lowest_expected", value: money(f.lowest.expected) }, ...(f.backtestError === null ? [] : [{ label: "nx.fact.miss", value: pct(f.backtestError) }])] : [])]; } },
  { id: "pm", recs: [], intents: [], page: "projects", links: ["ceo", "operations"], read: (c) => [{ label: "nx.fact.open", value: int(c.tasks.filter((t) => t.status !== "done").length) }, { label: "nx.fact.late", value: int(c.tasks.filter((t) => t.status !== "done" && t.due_on && t.due_on < c.today).length) }, { label: "nx.fact.done", value: int(c.tasks.filter((t) => t.status === "done").length) }] },
];
export const dept = (id: string) => DEPARTMENTS.find((d) => d.id === id);
export const DEPT_IDS = DEPARTMENTS.map((d) => d.id);
/** The department that owns a finding, so that each one appears in one place first. */
export const OWNER: Record<RecType, DeptId> = { expense_spike: "operations", product_decline: "product", margin_drop: "finance", supplier_cost: "procurement", cash_risk: "bi", customer_decline: "marketing", overdue_invoices: "finance", low_margin_seller: "product" };

export interface Reading { id: DeptId; status: "attention" | "active" | "standby"; facts: Fact[]; findings: Recommendation[]; /** Measured, in milliseconds. */ ms: number }
export function readDepartment(d: Department, c: Context): Reading {
  const t = performance.now(), facts = d.read && c.ledger.first ? d.read(c) : [], findings = c.recs.filter((r) => d.recs.includes(r.type));
  return { id: d.id, status: !d.read || !c.ledger.first ? "standby" : findings.length ? "attention" : "active", facts, findings, ms: performance.now() - t };
}
/** Which departments a question concerns. */
export const forIntent = (i: Intent): Department[] => DEPARTMENTS.filter((d) => d.intents.includes(i));
/** Tools of the language model, by the department whose figures they return. */
export const TOOL_DEPT: Record<string, DeptId> = { get_financial_summary: "finance", get_monthly_history: "strategy", get_expense_breakdown: "operations", get_product_performance: "product", get_customer_activity: "support", get_cash_forecast: "bi", get_findings: "ceo" };
