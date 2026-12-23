import { forecast, openInvoices } from "./cashflow.ts";
import { customerStats } from "./customers.ts";
import { addDays, monthOf, monthRange, rollingMonth } from "./dates.ts";
import { change, type Ledger } from "./metrics.ts";
import { productStats } from "./products.ts";
import { recommend, type Recommendation } from "./recommendations.ts";
import { category, date, int, money, pct, pt, text, type ISODate, type Range, type Value } from "./types.ts";

/**
 * Built-in analyst: understands a fixed set of questions with keyword rules and answers
 * them from the calculation engine. It is what answers when no language model is
 * connected, and the interface always says so.
 */
export type Intent = "profit_change" | "top_products" | "weak_products" | "expenses" | "margin" | "customers" | "forecast" | "risks" | "revenue" | "cash";
export const INTENTS: Intent[] = ["profit_change", "top_products", "expenses", "margin", "customers", "forecast", "weak_products", "risks", "revenue", "cash"];

export type Block =
  | { t: "say"; key: string; params?: Record<string, Value>; forecast?: boolean }
  | { t: "table"; columns: string[]; rows: Value[][] }
  | { t: "calc"; key: string; params: Record<string, Value> }
  | { t: "rec"; rec: Recommendation };
export interface Answer { intent: Intent | null; period: Range | null; compared: Range | null; blocks: Block[] }

const WORDS: [Intent, RegExp][] = [
  ["forecast", /forecast|next month|expected cash|predict|project|tahmin|gelecek ay|önümüzdeki|beklenen|prognos|nächsten monat|erwartet|pronóstic|próximo mes|esperad|previsi|توقع|الشهر القادم|المقبل/],
  ["risks", /risk|risik|danger|worr|threat|tehlike|gefahr|sorge|riesgo|peligro|مخاطر|خطر/],
  ["customers", /customer|client|buyer|müşteri|kunde|cliente|عملاء|العملاء|زبائن|عميل/],
  ["weak_products", /(under-?perform|worst|weak|least|slow|declin|bad).*(product|item|dish|sell)|(product|item|dish).*(under-?perform|worst|weak|declin|least|bad)|(ürün).*(kötü|düşük|zayıf|az|azal)|(en kötü|en az|zayıf|düşük).*(ürün)|(schwach|schlecht|wenigsten).*(produkt)|(produkt).*(schwach|schlecht|unter)|(peor|menos|bajo).*(producto)|(producto).*(peor|bajo|menos)|(منتجات|المنتجات).*(ضعيف|أضعف|أسوأ|الأقل|أقل|دون)/],
  ["margin", /margin|marj|marge|margen|هامش/],
  ["expenses", /expense|cost|spend|spent|bill|gider|masraf|harcama|maliyet|ausgabe|kosten|gasto|coste|costo|مصروف|المصروفات|نفقات|تكاليف|تكلفة/],
  ["top_products", /product|item|dish|sell|ürün|satan|produkt|verkauft|producto|vend|منتج|المنتجات/],
  ["cash", /cash|balance|invoice|nakit|nakd|bakiye|fatura|kasse|liquid|rechnung|bargeld|efectivo|caja|saldo|factura|نقد|رصيد|فاتور|فواتير/],
  ["profit_change", /profit|earn|kâr|\bkar\b|karım|kârım|kazan|gewinn|beneficio|ganancia|ربح|أرباح|الربح/],
  ["revenue", /revenue|sales|turnover|income|ciro|satış|gelir|umsatz|einnahmen|ingreso|ventas|إيراد|مبيعات/],
];
const BACK = /last month|previous month|geçen ay|önceki ay|letzten monat|vormonat|letzter monat|mes pasado|mes anterior|الشهر الماضي|الشهر السابق/;
const FOLLOW = /^(and|what about|why|how so|more|ya |peki|neden|niye|und |warum|wieso|y |por ?qué|و|لماذا)/;

export function detectIntent(question: string): Intent | null {
  const q = question.toLocaleLowerCase("en").replace(/i̇/g, "i");
  return WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
}

const say = (key: string, params?: Record<string, Value>, isForecast = false): Block => ({ t: "say", key, params, ...(isForecast ? { forecast: true } : {}) });
const dir = (d: number) => (d > 0.0005 ? "up" : d < -0.0005 ? "down" : "flat");

export function answer(l: Ledger, today: ISODate, question: string, last: Intent | null = null): Answer {
  const q = question.trim().toLocaleLowerCase("en").replace(/i̇/g, "i");
  const back = BACK.test(q);
  // Short follow-ups such as "and last month?" keep the previous topic.
  const intent = detectIntent(q) ?? ((back || FOLLOW.test(q)) ? last : null);
  if (!intent) return { intent: null, period: null, compared: null, blocks: [say("unknown")] };
  if (!l.first) return { intent, period: null, compared: null, blocks: [say("no_data")] };

  // "Last month" means the finished calendar month; otherwise the month that ends today.
  const lm = addDays(`${monthOf(today)}-01`, -1);
  const now = back ? monthRange(monthOf(lm)) : rollingMonth(today);
  const prev = back ? monthRange(monthOf(addDays(now.from, -1))) : rollingMonth(today, 1);
  const a = l.summary(now), b = l.summary(prev);
  const compare = l.first <= prev.from;
  const res = (blocks: Block[], period: Range | null = now, compared: Range | null = compare ? prev : null): Answer => ({ intent, period, compared, blocks });
  const recs = () => recommend(l, today);
  const profitCalc: Block = { t: "calc", key: "net_profit", params: { revenue: money(a.revenue), cogs: money(a.cogs), expenses: money(a.expenses), net: money(a.netProfit) } };

  switch (intent) {
    case "profit_change": {
      if (!compare) return res([say("profit_now", { net: money(a.netProfit), margin: pct(a.netMargin) }), profitCalc, say("no_comparison")]);
      const d = a.netProfit - b.netProfit;
      const parts: [string, number][] = [["revenue", a.revenue - b.revenue], ["cogs", -(a.cogs - b.cogs)], ["expenses", -(a.expenses - b.expenses)]];
      const main = [...parts].sort((x, y) => (d < 0 ? x[1] - y[1] : y[1] - x[1]))[0];
      const blocks: Block[] = [
        say(`profit_${dir(d)}`, { net: money(a.netProfit), before: money(b.netProfit), diff: money(Math.abs(d)) }),
        { t: "table", columns: ["item", "before", "now", "effect"], rows: [
          [text("@revenue"), money(b.revenue), money(a.revenue), money(parts[0][1])],
          [text("@cogs"), money(b.cogs), money(a.cogs), money(parts[1][1])],
          [text("@expenses"), money(b.expenses), money(a.expenses), money(parts[2][1])],
          [text("@net_profit"), money(b.netProfit), money(a.netProfit), money(d)],
        ] },
      ];
      if (Math.abs(main[1]) > 0 && Math.sign(main[1]) === Math.sign(d)) blocks.push(say(`driver_${main[0]}_${main[1] > 0 ? "good" : "bad"}`, { amount: money(Math.abs(main[1])) }));
      const was = new Map(l.expensesByCategory(prev).map((x) => [x.category, x.amount]));
      const rise = l.expensesByCategory(now).map((x) => ({ ...x, d: x.amount - (was.get(x.category) ?? 0) })).sort((x, y) => y.d - x.d)[0];
      if (rise && rise.d > 0) blocks.push(say("largest_rise", { category: category(rise.category), amount: money(rise.d) }));
      blocks.push(profitCalc);
      const r = recs().find((x) => !x.once);
      if (r) blocks.push({ t: "rec", rec: r });
      return res(blocks);
    }
    case "revenue": {
      const blocks: Block[] = [say("revenue_now", { revenue: money(a.revenue), orders: int(a.orders), aov: money(a.averageOrder) })];
      const c = change(a.revenue, b.revenue);
      if (compare && c !== null) blocks.push(say(`revenue_${dir(c)}`, { change: pct(Math.abs(c)), before: money(b.revenue) }));
      else blocks.push(say("no_comparison"));
      blocks.push({ t: "table", columns: ["category", "revenue", "share"], rows: l.revenueByCategory(now).map((x) => [x.kind === "invoices" ? text("@invoices") : x.category ? text(x.category) : text("@uncategorized"), money(x.amount), pct(a.revenue ? x.amount / a.revenue : 0)]) });
      return res(blocks);
    }
    case "top_products": {
      const p = productStats(l, now, prev).filter((x) => x.units > 0).slice(0, 5);
      if (!p.length) return res([say("no_product_sales")]);
      const total = productStats(l, now, prev).reduce((s, x) => s + x.grossProfit, 0);
      return res([
        say("top_product", { product: text(p[0].product.name), profit: money(p[0].grossProfit), margin: pct(p[0].margin) }),
        { t: "table", columns: ["product", "units", "revenue", "gross_profit", "margin"], rows: p.map((x) => [text(x.product.name), int(x.units), money(x.revenue), money(x.grossProfit), pct(x.margin)]) },
        ...(total > 0 ? [say("top_share", { share: pct(p.reduce((s, x) => s + x.grossProfit, 0) / total), count: int(p.length) })] : []),
        { t: "calc", key: "gross_profit", params: { product: text(p[0].product.name), revenue: money(p[0].revenue), cost: money(p[0].cost), profit: money(p[0].grossProfit) } },
      ]);
    }
    case "weak_products": {
      const all = productStats(l, now, prev);
      const p = all.filter((x) => x.flags.includes("declining") || x.flags.includes("loss_making") || x.flags.includes("least_profitable"))
        .sort((x, y) => x.grossProfit - x.prevGrossProfit - (y.grossProfit - y.prevGrossProfit)).slice(0, 5);
      if (!p.length) return res([say(all.some((x) => x.units) ? "no_weak_products" : "no_product_sales")]);
      const blocks: Block[] = [
        say("weak_intro", { count: int(p.length) }),
        { t: "table", columns: ["product", "units_before", "units", "gross_profit", "margin"], rows: p.map((x) => [text(x.product.name), int(x.prevUnits), int(x.units), money(x.grossProfit), pct(x.margin)]) },
      ];
      const r = recs().find((x) => x.type === "product_decline");
      if (r) blocks.push({ t: "rec", rec: r });
      return res(blocks);
    }
    case "expenses": {
      const was = new Map(l.expensesByCategory(prev).map((x) => [x.category, x.amount]));
      const rows = l.expensesByCategory(now).map((x) => ({ ...x, before: was.get(x.category) ?? 0 })).sort((x, y) => y.amount - y.before - (x.amount - x.before));
      if (!rows.length) return res([say("no_expenses")]);
      const up = rows.filter((x) => x.amount > x.before);
      const c = change(a.expenses, b.expenses);
      const blocks: Block[] = [say("expenses_now", { total: money(a.expenses), share: pct(a.revenue ? a.expenses / a.revenue : 0) })];
      if (!compare) blocks.push(say("no_comparison"));
      else {
        if (c !== null) blocks.push(say(`expenses_${dir(c)}`, { change: pct(Math.abs(c)), before: money(b.expenses) }));
        blocks.push(up.length ? say("largest_rise", { category: category(up[0].category), amount: money(up[0].amount - up[0].before) }) : say("no_rises"));
      }
      blocks.push({ t: "table", columns: ["category", "before", "now", "difference"], rows: rows.slice(0, 8).map((x) => [category(x.category), money(x.before), money(x.amount), money(x.amount - x.before)]) });
      const r = recs().find((x) => x.type === "expense_spike");
      if (r) blocks.push({ t: "rec", rec: r });
      return res(blocks);
    }
    case "margin": {
      const blocks: Block[] = [
        say("margin_now", { gross: pct(a.grossMargin), net: pct(a.netMargin) }),
        ...(compare ? [say(`margin_${dir(a.netMargin - b.netMargin)}`, { change: pt(Math.abs(a.netMargin - b.netMargin)), before: pct(b.netMargin) })] : [say("no_comparison")]),
        { t: "calc", key: "net_margin", params: { net: money(a.netProfit), revenue: money(a.revenue), margin: pct(a.netMargin) } },
      ];
      const r = recs().filter((x) => ["supplier_cost", "low_margin_seller", "expense_spike", "margin_drop"].includes(x.type)).slice(0, 3);
      blocks.push(r.length ? say("margin_levers") : say("no_levers"), ...r.map((rec): Block => ({ t: "rec", rec })));
      return res(blocks);
    }
    case "customers": {
      const c = customerStats(l, now, prev, today);
      if (!c.total) return res([say("no_customers")]);
      const gone = c.rows.filter((x) => x.inactive || x.declining).sort((x, y) => y.earlier - y.recent - (x.earlier - x.recent)).slice(0, 6);
      const blocks: Block[] = [say("customers_now", { active: int(c.active), total: int(c.total), inactive: int(c.inactive) })];
      if (gone.length) blocks.push(say("customers_gone"), { t: "table", columns: ["customer", "last_order", "spend_90_before", "spend_last_90"], rows: gone.map((x) => [text(x.customer.name), date(x.last!), money(x.earlier), money(x.recent)]) });
      else blocks.push(say("customers_stable"));
      const r = recs().find((x) => x.type === "customer_decline");
      if (r) blocks.push({ t: "rec", rec: r });
      return res(blocks);
    }
    case "cash": {
      const inv = openInvoices(l, today);
      return res([
        say("cash_now", { balance: money(l.cashBalance(today)), date: date(today) }),
        say("cash_moves", { in: money(a.cashIn), out: money(a.cashOut) }),
        say("invoices_open", { receivable: money(inv.receivable), payable: money(inv.payable), overdue: money(inv.overdue) }),
        { t: "calc", key: "cash", params: { opening: money(l.ds.business.opening_balance), date: date(l.ds.business.opening_date), balance: money(l.cashBalance(today)) } },
      ], now, null);
    }
    case "forecast": {
      const f = forecast(l, today, 30);
      if (!f.ok) return res([say("forecast_short", { days: int(f.historyDays), needed: int(f.needed) })], null, null);
      return res([
        say("cash_now", { balance: money(f.start), date: date(today) }),
        say("forecast_30", { expected: money(f.end.expected), low: money(f.end.low), high: money(f.end.high), date: date(addDays(today, 30)) }, true),
        { t: "calc", key: "forecast", params: { start: money(f.start), sales: money(f.inflow.sales), invoices: money(f.inflow.invoices), out: money(f.outflow.recurring + f.outflow.bills + f.outflow.variable), end: money(f.end.expected) } },
        say("forecast_basis", undefined, true),
        ...(f.backtestError !== null ? [say("forecast_backtest", { error: pct(f.backtestError) }, true)] : []),
      ], { from: today, to: addDays(today, 30) }, null);
    }
    case "risks": {
      const r = recs();
      if (!r.length) return res([say("no_risks")]);
      return res([say("risks_intro", { count: int(Math.min(4, r.length)) }), ...r.slice(0, 4).map((rec): Block => ({ t: "rec", rec }))]);
    }
  }
}
