import {
  Ledger, addDays, addMonths, daysBetween, monthOf, weekday,
  type Dataset, type Expense, type ExpenseCategory, type ISODate, type Product, type Sale,
} from "@engine";

/**
 * "Harbor Table", a fictional seafood restaurant. Every name and figure is invented.
 * The generator is seeded, so everybody sees the same business on the same day, and
 * the data always ends today. The story inside the data gives each analysis something
 * real to find: dearer seafood, a fading dish, lapsed regulars, a power bill spike and
 * two late catering invoices.
 */
export const DEMO_BUSINESS = "Harbor Table";

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MENU: [name: string, category: string, price: number, cost: number, weight: number, supplier: number][] = [
  ["Grilled sea bass", "Mains", 29, 10.4, 11, 0],
  ["Garlic shrimp linguine", "Mains", 24, 8.2, 13, 0],
  ["Lobster roll", "Mains", 32, 17.9, 9, 0],
  ["Fish and chips", "Mains", 19, 6.1, 14, 0],
  ["Harbor burger", "Mains", 18, 6.3, 12, 1],
  ["Ribeye steak", "Mains", 38, 16.2, 6, 1],
  ["Roast chicken", "Mains", 22, 6.9, 8, 1],
  ["Mushroom risotto", "Mains", 20, 4.8, 7, 2],
  ["Clam chowder", "Starters", 11, 2.9, 13, 0],
  ["Oysters, half dozen", "Starters", 21, 10.9, 7, 0],
  ["Burrata and tomato", "Starters", 14, 5.1, 8, 2],
  ["Caesar salad", "Starters", 13, 3.2, 9, 2],
  ["Key lime pie", "Desserts", 9, 2.1, 9, 3],
  ["Chocolate tart", "Desserts", 10, 2.6, 7, 3],
  ["House wine, glass", "Drinks", 10, 2.4, 24, 3],
  ["Craft beer", "Drinks", 8, 2.2, 21, 3],
  ["Lemonade", "Drinks", 5, 0.7, 14, 3],
  ["Espresso", "Drinks", 4, 0.5, 15, 3],
];
const SUPPLIERS = ["Blue Anchor Seafood", "Greenfield Meats", "Valley Produce", "Union Beverage and Bakery"];
const FIRST = ["Amelia", "Noah", "Priya", "Mateo", "Sofia", "Liam", "Hana", "Omar", "Elena", "Jonas", "Leila", "Ethan", "Marta", "Kenji", "Zeynep", "Lucas", "Nadia", "Oliver", "Ines", "Daniel"];
const LAST = ["Carter", "Nguyen", "Patel", "Rossi", "Bennett", "Haddad", "Silva", "Meyer", "Okafor", "Lindqvist", "Demir", "Walsh", "Torres", "Kowalski", "Reyes"];

const cents = (n: number) => Math.round(n * 100) / 100;

export function buildDemo(today: ISODate): Dataset {
  const r = rng(20_417);
  const start = addDays(addMonths(today, -25), 1);
  const span = daysBetween(start, today);
  const suppliers = SUPPLIERS.map((name, i) => ({ id: `sup-${i + 1}`, name, email: null }));

  // Seafood gets about 17% dearer over the last three months; everything else drifts slowly.
  const costAt = (i: number, daysAgo: number) => {
    const m = MENU[i];
    const slow = 1 - 0.03 * (daysAgo / 760);
    const sea = m[5] === 0 ? 1 + 0.17 * Math.min(1, Math.max(0, (100 - daysAgo) / 85)) : 1;
    return cents(m[3] * slow * sea);
  };
  const products: Product[] = MENU.map((m, i) => ({
    id: `prd-${i + 1}`, name: m[0], sku: `HT-${101 + i}`, category: m[1], price: m[2], unit_cost: costAt(i, 0), supplier_id: `sup-${m[5] + 1}`, active: true,
  }));

  const customers = Array.from({ length: 140 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${LAST[((i % FIRST.length) * 7 + Math.floor(i / FIRST.length)) % LAST.length]}`;
    return { id: `cus-${i + 1}`, name, email: `${name.toLowerCase().replace(/ /g, ".")}${i}@example.com`, phone: null };
  });
  // Each guest has a join day, a habit strength, and maybe a day on which visits fade out.
  const guests = customers.map((_, i) => ({
    joined: i < 95 ? 0 : i >= 126 ? span - Math.floor(r() * 70) : Math.floor(r() * (span - 10)),
    habit: 0.3 + r() * r() * 3,
    fades: i % 11 === 3 ? span - 75 - Math.floor(r() * 45) : i % 9 === 4 ? Math.floor(span * (0.35 + r() * 0.4)) : Infinity,
  }));

  const sales: Sale[] = [];
  const byWeekday = [1.12, 0.62, 0.74, 0.86, 1.0, 1.36, 1.5];
  const season = [0.86, 0.9, 0.95, 1, 1.06, 1.12, 1.15, 1.13, 1.04, 0.98, 0.95, 1.05];
  const stock: Record<number, number>[] = [];
  let n = 0;
  for (let day = 0; day <= span; day++) {
    const on = addDays(start, day), ago = span - day;
    const growth = 0.88 + 0.16 * (day / span);
    const orders = Math.max(3, Math.round(21 * byWeekday[weekday(on)] * season[+on.slice(5, 7) - 1] * growth * (0.86 + r() * 0.28)));
    const used: Record<number, number> = {};
    // The roast chicken loses about 45% of its orders in the last six weeks.
    const weights = MENU.map((m, i) => (i === 6 && ago < 42 ? m[4] * 0.55 : i === 9 && ago < 60 ? m[4] * 0.8 : m[4]));
    const pool = guests.map((g, i) => (day >= g.joined && day < g.fades ? g.habit : 0) * (i % 11 === 3 ? 2.2 : 1));
    const poolSum = pool.reduce((a, b) => a + b, 0), weightSum = weights.reduce((a, b) => a + b, 0);
    const pick = (w: number[], sum: number) => { let x = r() * sum, i = 0; while (i < w.length - 1 && (x -= w[i]) > 0) i++; return i; };
    for (let o = 0; o < orders; o++) {
      const c = r();
      const channel = c < 0.68 ? "Dine-in" : c < 0.87 ? "Delivery" : "Takeaway";
      const lines = new Map<number, number>();
      const picks = 3 + Math.floor(r() * 4);
      for (let k = 0; k < picks; k++) { const i = pick(weights, weightSum); lines.set(i, (lines.get(i) ?? 0) + 1); }
      n++;
      sales.push({
        id: `sal-${n}`, sold_on: on, reference: `T-${10_000 + n}`, channel,
        customer_id: r() < 0.55 ? customers[pick(pool, poolSum)].id : null,
        status: r() < 0.006 ? "refunded" : "completed",
        items: [...lines].map(([i, q]) => {
          used[i] = (used[i] ?? 0) + q;
          // Prices went up once, a year ago.
          const price = ago > 365 ? cents(MENU[i][2] * 0.95) : MENU[i][2];
          return { product_id: products[i].id, description: MENU[i][0], quantity: q, unit_price: price, unit_cost: costAt(i, ago), discount: r() < 0.05 ? cents(price * q * 0.1) : 0 };
        }),
      });
    }
    stock.push(used);
  }

  const expenses: Expense[] = [];
  let e = 0;
  const add = (on: ISODate, category: ExpenseCategory, amount: number, vendor: string, description: string, recurring: boolean, due: ISODate | null = null) => {
    if (on < start || on > today) return;
    const unpaid = due !== null && due > today;
    expenses.push({ id: `exp-${++e}`, spent_on: on, amount: cents(amount), category, vendor, description, paid_on: unpaid ? null : due ?? on, due_on: due, recurring, receipt_path: null });
  };
  for (let m = `${monthOf(start)}-01`; m <= today; m = addMonths(m, 1)) {
    const d = (n: number) => addDays(m, n - 1);
    const ago = Math.max(0, daysBetween(m, today));
    const year = ago > 365 ? 0.96 : 1;
    add(d(2), "rent", 6200 * year, "Pier 9 Properties", "Restaurant rent", true);
    add(d(27), "payroll", (13_400 + r() * 500) * year, "Team payroll", "Salaries and social security", true);
    add(d(5), "insurance", 640, "Mariner Mutual", "Business insurance", true);
    add(d(8), "software", 285, "TableDesk", "POS and booking system", true);
    add(d(14), "professional", 420, "Lane Accounting", "Monthly bookkeeping", true);
    add(d(18), "marketing", (780 + r() * 260) * year, "Local ads", "Social and search campaigns", false);
    add(d(23), "maintenance", 240 + r() * 520, "FixRight Services", "Kitchen repairs", false);
    add(d(20), "bank_fees", 610 + r() * 90, "CardPoint", "Card processing fees", false);
  }
  // Power bill: every month on the same day as today, so the newest one carries the spike.
  for (let k = 0; k < 25; k++) {
    const on = addMonths(addDays(today, -4), -k);
    add(on, "utilities", k === 0 ? 2140 : 1290 + r() * 150, "City Power and Water", "Electricity and water", false);
  }
  // Suppliers are paid weekly for what the kitchen used, on 14-day terms.
  for (let day = 6; day <= span; day += 7) {
    for (let s = 0; s < 4; s++) {
      let total = 0;
      for (let k = day - 6; k <= day; k++) for (const i in stock[k]) if (MENU[i][5] === s) total += stock[k][i] * costAt(+i, span - k);
      const on = addDays(start, day);
      if (total) add(on, "inventory", total * (0.97 + r() * 0.07), SUPPLIERS[s], "Weekly delivery", false, addDays(on, 14));
    }
    add(addDays(start, day), "delivery", 210 + r() * 70, "QuickPlate Courier", "Delivery commission", false);
  }

  const inv = (i: number, party: string, issuedAgo: number, terms: number, amount: number, paid: number | null) => ({
    id: `inv-${i}`, direction: "receivable" as const, number: `HT-2${String(i).padStart(3, "0")}`, party, category: "other" as const,
    issued_on: addDays(today, -issuedAgo), due_on: addDays(today, -issuedAgo + terms), amount, direct_cost: cents(amount * 0.38), paid_on: paid === null ? null : addDays(today, -paid),
  });
  const invoices = [
    inv(1, "Northwind Events", 330, 30, 2850, 304), inv(2, "Lakeside Weddings", 262, 30, 4200, 238), inv(3, "Brightside Agency", 205, 30, 1640, 171),
    inv(4, "Northwind Events", 128, 30, 3100, 96), inv(5, "Port City Museum", 84, 30, 2380, 57), inv(6, "Brightside Agency", 71, 30, 1920, null),
    inv(7, "Lakeside Weddings", 52, 30, 3650, null), inv(8, "Northwind Events", 11, 30, 2760, null),
  ];

  const cash: Dataset["cash"] = [];
  for (let m = 1; m <= 25; m++) {
    const on = addMonths(`${monthOf(start)}-15`, m - 1);
    if (on < start || on > today) continue;
    cash.push({ id: `csh-${m}`, occurred_on: on, amount: -1500, kind: "loan_repayment", note: "Equipment loan" });
    cash.push({ id: `csh-o${m}`, occurred_on: on, amount: -4500, kind: "owner_draw", note: null });
  }

  const ds: Dataset = {
    business: { id: "demo", name: DEMO_BUSINESS, industry: "restaurant", currency: "USD", opening_balance: 0, opening_date: start },
    suppliers, products, customers, sales, expenses, invoices, cash,
  };
  // The opening balance is chosen so that the restaurant holds about 24,000 today, whichever day that is.
  ds.business.opening_balance = Math.round((24_000 - new Ledger(ds).cashBalance(today)) / 100) * 100;
  return ds;
}
