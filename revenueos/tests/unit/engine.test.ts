import { describe, expect, it } from "vitest";
import {
  Ledger, addDays, addMonths, answer, bucketFor, buckets, categorize, customerStats, detectIntent, forecast, previousRange, presetRange,
  productStats, recommend, rollingMonth, type Dataset, type Expense, type Invoice, type Sale,
} from "@engine";
import { buildDemo } from "@/data/demo";

const T = "2026-06-30";
const base = (o: Partial<Dataset> = {}): Dataset => ({
  business: { id: "b", name: "B", industry: "retail", currency: "EUR", opening_balance: 1000, opening_date: "2026-01-01" },
  suppliers: [], customers: [], sales: [], expenses: [], invoices: [], cash: [],
  products: [{ id: "p", name: "P", sku: null, category: "C", price: 10, unit_cost: 4, supplier_id: null, active: true }], ...o,
});
let n = 0;
const sale = (on: string, q = 1, o: Partial<Sale> = {}, cost = 4, discount = 0): Sale => ({
  id: `s${++n}`, sold_on: on, reference: null, customer_id: null, channel: null, status: "completed",
  items: [{ product_id: "p", description: "P", quantity: q, unit_price: 10, unit_cost: cost, discount }], ...o,
});
const exp = (on: string, amount: number, o: Partial<Expense> = {}): Expense => ({
  id: `e${++n}`, spent_on: on, amount, category: "rent", vendor: "V", description: null, paid_on: on, due_on: null, recurring: false, receipt_path: null, ...o,
});
const inv = (o: Partial<Invoice>): Invoice => ({
  id: `i${++n}`, direction: "receivable", number: "1", party: "X", category: "other", issued_on: "2026-06-01", due_on: "2026-07-01", amount: 200, direct_cost: 50, paid_on: null, ...o,
});
const june = { from: "2026-06-01", to: "2026-06-30" };

describe("dates", () => {
  it("clamps month ends and handles leap years", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
  });
  it("puts previous periods directly before, without overlap", () => {
    for (const p of ["today", "7d", "30d", "6m", "1y"] as const) {
      const r = presetRange(p, T);
      expect(addDays(previousRange(r, p).to, 1)).toBe(r.from);
    }
  });
  it("covers a range exactly once with buckets", () => {
    for (const p of ["7d", "30d", "6m", "1y"] as const) {
      const r = presetRange(p, T), b = buckets(r, bucketFor(r));
      expect(b[0].from).toBe(r.from);
      expect(b[b.length - 1].to).toBe(r.to);
      for (let i = 1; i < b.length; i++) expect(b[i].from).toBe(addDays(b[i - 1].to, 1));
    }
  });
});

describe("ledger", () => {
  it("follows the published definitions, by hand", () => {
    const l = new Ledger(base({
      sales: [sale("2026-06-10", 5, {}, 4, 3), sale("2026-06-11", 1, { status: "refunded" })],
      expenses: [exp("2026-06-02", 20), exp("2026-06-03", 12, { category: "inventory" }), exp("2026-06-04", 7, { paid_on: null, due_on: "2026-07-05" })],
      invoices: [inv({}), inv({ direction: "payable", amount: 30, direct_cost: 0, category: "marketing", paid_on: "2026-06-20" })],
      cash: [{ id: "c", occurred_on: "2026-06-15", amount: -100, kind: "owner_draw", note: null }],
    }));
    const s = l.summary(june);
    expect(s.revenue).toBe(247);            // 5 x 10 - 3 discount + 200 invoice
    expect(s.cogs).toBe(70);                // 5 x 4 + 50
    expect(s.expenses).toBe(57);            // 20 + 7 + 30, stock purchase excluded
    expect(s.netProfit).toBe(120);
    expect(s.orders).toBe(1);
    expect(s.averageOrder).toBe(47);
    expect(l.cashBalance(T)).toBe(885);     // 1000 + 47 - 20 - 12 - 30 - 100
  });
  it("keeps cents exact over many lines", () => {
    const l = new Ledger(base({ sales: Array.from({ length: 1000 }, () => { const s = sale("2026-06-10"); s.items[0].unit_price = 0.1; s.items[0].unit_cost = 0; return s; }) }));
    expect(l.summary(june).revenue).toBe(100);
  });
  it("ignores movements before the opening date", () => {
    expect(new Ledger(base({ sales: [sale("2025-12-31")] })).cashBalance(T)).toBe(1000);
  });
  it("gives the same totals from every view", () => {
    const l = new Ledger(buildDemo(T)), r = presetRange("1y", T), s = l.summary(r);
    const sum = (x: number[]) => Math.round(x.reduce((a, b) => a + b, 0) * 100) / 100;
    expect(sum(l.series(r, "month").map((x) => x.revenue))).toBe(s.revenue);
    expect(sum(l.series(r, "week").map((x) => x.netProfit))).toBe(s.netProfit);
    expect(sum(l.expensesByCategory(r).map((x) => x.amount))).toBe(s.expenses);
    expect(sum(l.revenueByCategory(r).map((x) => x.amount))).toBe(s.revenue);
    const invoiced = sum(l.ds.invoices.filter((v) => v.issued_on >= r.from && v.issued_on <= r.to).map((v) => v.amount));
    expect(sum([invoiced, ...productStats(l, r, previousRange(r)).map((x) => x.revenue)])).toBe(s.revenue);
  });
});

describe("forecast", () => {
  const steady = (o: Partial<Dataset> = {}) => base({ sales: Array.from({ length: 90 }, (_, i) => sale(addDays(T, -i))), ...o });
  it("refuses with too little history", () => {
    expect(forecast(new Ledger(base({ sales: [sale(addDays(T, -5))] })), T, 30)).toMatchObject({ ok: false });
  });
  it("projects steady sales exactly, with no spread", () => {
    const f = forecast(new Ledger(steady()), T, 30);
    if (!f.ok) throw new Error();
    expect(f.start).toBe(1900);
    expect(f.end).toEqual({ expected: 2200, low: 2200, high: 2200 });
    expect(f.backtestError).toBe(0);
  });
  it("repeats monthly bills once a month, also on the 31st, and never twice", () => {
    const rent = ["2026-03-31", "2026-04-30", "2026-05-31"].map((d) => exp(d, 100, { recurring: true }));
    const f = forecast(new Ledger(steady({ expenses: [...rent, exp("2026-06-30", 100, { recurring: true })] })), T, 90);
    if (!f.ok) throw new Error();
    expect(f.scheduled.map((s) => s.on)).toEqual(["2026-07-31", "2026-08-31"]);
    expect(f.outflow.variable).toBe(0);
  });
  it("settles open invoices, and leaves overdue ones out of the cautious case", () => {
    const f = forecast(new Ledger(steady({ invoices: [inv({ issued_on: "2026-05-01", due_on: "2026-06-01" }), inv({ due_on: "2026-07-10", amount: 70 })] })), T, 30);
    if (!f.ok) throw new Error();
    expect(f.inflow.invoices).toBe(270);
    expect(f.end.expected - f.end.low).toBe(200);
  });
  it("continues loan repayments", () => {
    const f = forecast(new Ledger(steady({ cash: ["2026-04-15", "2026-05-15", "2026-06-15"].map((d, i) => ({ id: `${i}`, occurred_on: d, amount: -50, kind: "loan_repayment" as const, note: null })) })), T, 60);
    expect(f.ok && f.outflow.recurring).toBe(100);
  });
});

describe("customers and products", () => {
  it("separates new, returning and inactive customers", () => {
    const customers = ["a", "b", "c"].map((id) => ({ id, name: id, email: null, phone: null }));
    const l = new Ledger(base({ customers, sales: [sale("2026-05-05", 1, { customer_id: "a" }), sale("2026-06-05", 1, { customer_id: "a" }), sale("2026-06-06", 1, { customer_id: "b" }), sale("2026-03-01", 1, { customer_id: "c" })] }));
    expect(customerStats(l, june, { from: "2026-05-01", to: "2026-05-31" }, T)).toMatchObject({ total: 3, active: 2, fresh: 1, returning: 1, inactive: 1, retention: 1, averageSpend: 10 });
  });
  it("flags falling sales and rising costs only with enough units", () => {
    const l = new Ledger(base({ sales: [sale("2026-05-10", 40, {}, 4), sale("2026-06-10", 20, {}, 5)] }));
    const [p] = productStats(l, june, { from: "2026-05-01", to: "2026-05-31" });
    expect(p.trend).toBe(-0.5);
    expect(p.costChange).toBe(0.25);
    expect(p.flags).toEqual(expect.arrayContaining(["declining", "rising_cost"]));
    const few = new Ledger(base({ sales: [sale("2026-05-10", 4), sale("2026-06-10", 1)] }));
    expect(productStats(few, june, { from: "2026-05-01", to: "2026-05-31" })[0].trend).toBeNull();
  });
});

describe("demo business", () => {
  it.each(["2026-12-24", "2026-03-31", "2027-01-02", "2028-02-29", "2027-07-15"])("tells its story on %s", (t) => {
    const l = new Ledger(buildDemo(t));
    const types = recommend(l, t).map((x) => x.id);
    for (const id of ["overdue_invoices", "expense_spike:utilities", "supplier_cost:sup-1", "customer_decline", "margin_drop"]) expect(types).toContain(id);
    expect(l.cashBalance(t)).toBeGreaterThan(20_000);
    expect(l.summary(presetRange("1y", t)).netProfit).toBeGreaterThan(20_000);
    expect(l.ds.sales.every((s) => s.sold_on <= t)).toBe(true);
    expect(recommend(l, t).every((x) => x.impact > 0 && Number.isFinite(x.impact) && x.evidence.length > 0)).toBe(true);
    expect(customerStats(l, rollingMonth(t), rollingMonth(t, 1), t).fresh).toBeGreaterThan(0);
  });
  it("has no two guests with the same name", () => { const c = buildDemo(T).customers; expect(new Set(c.map((x) => x.name)).size).toBe(c.length); });
  it("is identical for everybody on the same day", () => expect(buildDemo(T)).toEqual(buildDemo(T)));
});

describe("built-in analyst", () => {
  const l = new Ledger(buildDemo(T));
  it.each([
    ["Why did my profit decrease this month?", "profit_change"], ["Which products generate the most profit?", "top_products"], ["Which expenses increased?", "expenses"],
    ["How can I improve my profit margin?", "margin"], ["Which customers have stopped purchasing?", "customers"], ["What is my expected cash flow next month?", "forecast"],
    ["Which products are underperforming?", "weak_products"], ["What are my biggest financial risks?", "risks"],
    ["Bu ay kârım neden azaldı?", "profit_change"], ["En çok kâr getiren ürünler hangileri?", "top_products"], ["Hangi giderler arttı?", "expenses"], ["Hangi müşteriler artık alışveriş yapmıyor?", "customers"],
    ["Gelecek ay nakit akışım nasıl olacak?", "forecast"], ["Hangi ürünler düşük performans gösteriyor?", "weak_products"], ["En büyük finansal risklerim neler?", "risks"],
    ["Warum ist mein Gewinn gesunken?", "profit_change"], ["Welche Ausgaben sind gestiegen?", "expenses"], ["¿Qué clientes dejaron de comprar?", "customers"], ["¿Cuáles son mis mayores riesgos?", "risks"],
    ["لماذا انخفض ربحي هذا الشهر؟", "profit_change"], ["ما هي أكبر المخاطر المالية؟", "risks"],
  ])("understands: %s", (q, intent) => expect(detectIntent(q)).toBe(intent));
  it("admits what it cannot answer", () => expect(answer(l, T, "What is the weather?").blocks).toEqual([{ t: "say", key: "unknown" }]));
  it("keeps the topic in a follow-up", () => {
    const a = answer(l, T, "and last month?", "expenses");
    expect(a.intent).toBe("expenses");
    expect(a.period).toEqual({ from: "2026-05-01", to: "2026-05-31" });
  });
  it("shows parts that add up to the profit change", () => {
    const t = answer(l, T, "Why did my profit change?").blocks.find((b) => b.t === "table");
    if (t?.t !== "table") throw new Error();
    const e = t.rows.map((r) => r[3].v as number);
    expect(e[0] + e[1] + e[2]).toBeCloseTo(e[3], 2);
  });
  it("marks forecasts as forecasts", () => {
    const b = answer(l, T, "forecast").blocks.find((x) => x.t === "say" && x.key === "forecast_30");
    expect(b).toMatchObject({ forecast: true });
  });
  it("does not invent anything for an empty business", () => expect(answer(new Ledger(base()), T, "profit").blocks).toEqual([{ t: "say", key: "no_data" }]));
});

describe("expense categories", () => {
  it.each([["Pier 9 rent", "rent"], ["Elektrik faturası", "utilities"], ["Google Ads", "marketing"], ["Personel maaş", "payroll"], ["Versicherung", "insurance"], ["Blue Anchor Seafood", "inventory"], ["zzz", null]])("%s", (s, c) => expect(categorize(s)).toBe(c));
});
