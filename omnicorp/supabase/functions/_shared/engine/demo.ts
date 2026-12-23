import type { Company, Params, Rec } from "./types.ts";
import { addDays } from "./util.ts";

export const DEMO_COMPANY: Company & { time_zone: string } = { name: "NOVATECH", industry: "Consumer electronics", size: "11-50", country: "Germany", currency: "EUR", time_zone: "Europe/Berlin" };
export const DEMO_COMMAND = "Create a new international electronics company and prepare its business launch.";
export const DEMO_PARAMS: Params = { budget: 600000, timeline_months: 12, markets: ["Germany", "United Arab Emirates"], monthly_units: 1800, unit_price: 129 };

/** Invented figures for the fictional company NOVATECH, dated relative to today. */
export function demoRecords(today: string): Record<string, Rec[]> {
  const d = (n: number) => addDays(today, n);
  const month = (back: number) => { const x = new Date(today + "T00:00:00Z"); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() - back); return x.toISOString().slice(0, 7); };
  const rows = (keys: string[], data: unknown[][]): Rec[] => data.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]]).filter(([, v]) => v !== null)));
  const revenue = [212, 219, 228, 224, 239, 247, 251, 262, 258, 271, 279, 284], cogs = [104, 108, 113, 112, 121, 127, 131, 138, 138, 147, 153, 158];
  let cash = 540000;
  return {
    ceo: rows(["decision", "date", "reason", "status", "review_by"], [
      ["Focus on audio and smart-home products", d(-160), "Highest margin and repeat purchase", "Done", d(-20)],
      ["Move the warehouse to a fulfilment partner", d(-75), "Own warehouse is at its limit", "Open", d(-6)],
      ["Prepare entry into the Gulf region", d(-30), "Requests from two distributors", "Open", d(45)],
    ]),
    finance: revenue.map((r, i) => {
      const row = { month: month(12 - i), revenue: r * 1000, cogs: cogs[i] * 1000, payroll: 58000 + i * 900, marketing: 21000 + i * 1100, other: 17500 + (i % 3) * 900 };
      cash += row.revenue - row.cogs - row.payroll - row.marketing - row.other;
      return { ...row, cash };
    }),
    accounting: rows(["date", "description", "type", "amount", "category", "status", "due"], [
      [d(-52), "Invoice 2041 Mediahaus Nord", "Invoice", 48200, "Sales", "Open", d(-22)],
      [d(-38), "Invoice 2047 Elektro Lindner", "Invoice", 21900, "Sales", "Paid", d(-8)],
      [d(-21), "Invoice 2053 Volt & Co", "Invoice", 33750, "Sales", "Open", d(9)],
      [d(-14), "Invoice 2058 SmartLiving Store", "Invoice", 17400, "Sales", "Open", d(16)],
      [d(-45), "Components from Shenzhen Aurix", "Expense", 61200, "Inventory", "Paid", null],
      [d(-33), "Cloud hosting", "Expense", 3150, "Software", "Paid", null],
      [d(-30), "Office rent", "Expense", 7800, "Rent and office", "Paid", null],
      [d(-26), "Social ads campaign", "Expense", 14200, "Marketing", "Paid", null],
      [d(-18), "DHL freight", "Expense", 9650, "Shipping", "Open", d(12)],
      [d(-9), "Trade fair booth deposit", "Expense", 6400, "Uncategorized", "Open", d(20)],
    ]),
    hr: rows(["title", "team", "status", "monthly_cost", "since", "score"], [
      ["Managing director", "Management", "Filled", 9200, d(-1400), 4], ["Product manager", "Product", "Filled", 6900, d(-800), 4],
      ["Hardware engineer", "Product", "Filled", 7100, d(-620), 5], ["Marketing manager", "Marketing", "Filled", 6200, d(-540), 3],
      ["Sales manager", "Sales", "Filled", 6800, d(-700), 4], ["Support agent", "Support", "Filled", 3900, d(-310), 2],
      ["Warehouse lead", "Operations", "Filled", 4300, d(-450), 3], ["Accountant", "Finance", "Filled", 5400, d(-900), 4],
      ["Quality engineer", "Operations", "Open", 5900, d(-118), null], ["Export sales manager", "Sales", "Open", 7200, d(-35), null],
      ["Community manager", "Marketing", "Planned", 4400, null, null],
    ]),
    marketing: rows(["name", "channel", "spend", "customers", "revenue", "status"], [
      ["Headphone launch", "Social ads", 42000, 840, 88200, "Finished"], ["Always-on search", "Search ads", 31000, 1240, 124000, "Running"],
      ["Creator reviews", "Influencers", 24000, 260, 19800, "Finished"], ["Newsletter", "E-mail", 3200, 310, 27900, "Running"],
      ["Marketplace boost", "Marketplace ads", 18500, 610, 57300, "Running"],
    ]),
    sales: rows(["customer", "value", "stage", "close", "last_contact", "units"], [
      ["Gulf Digital Trading", 310000, "Negotiation", d(40), d(-6), 420], ["Mediahaus Nord", 120000, "Proposal", d(25), d(-41), 180],
      ["Volt & Co", 64000, "Qualified", d(60), d(-12), 90], ["Casa Smart Iberia", 88000, "Lead", d(90), d(-3), 130],
      ["Elektro Lindner", 72000, "Won", d(-15), d(-16), 95], ["SmartLiving Store", 41000, "Won", d(-32), d(-33), 60],
      ["TechnoPark Wien", 53000, "Lost", d(-28), d(-30), 0], ["Nordic Sound", 47000, "Lost", d(-50), d(-52), 0], ["Hifi Brandt", 26000, "Won", d(-61), d(-62), 35],
    ]),
    support: rows(["date", "customer", "message", "topic", "status", "satisfaction"], [
      [d(-3), "K. Weber", "The left earbud stopped working after two weeks", "Product defect", "Open", null],
      [d(-5), "A. Rossi", "My parcel arrived six days late", "Delivery", "Solved", 3], [d(-8), "L. Haddad", "How do I pair the speaker with my TV?", "How to use", "Solved", 5],
      [d(-11), "P. Novak", "Charging case is broken, please replace it", "Product defect", "Open", null], [d(-13), "S. Meyer", "I returned the lamp and still wait for my refund", "Refund", "Solved", 2],
      [d(-16), "J. Bauer", "Delivery never arrived", "Delivery", "Solved", 2], [d(-19), "M. Silva", "The speaker is faulty, no sound on one side", "Product defect", "Solved", 3],
      [d(-22), "T. Klein", "Setup in the app does not finish", "How to use", "Solved", 4],
    ]),
    legal: rows(["name", "party", "value", "ends", "auto_renew", "reviewed"], [
      ["Supply agreement", "Shenzhen Aurix", 480000, d(68), "Yes", "No"], ["Office lease", "Hafen Immobilien", 93600, d(400), "No", "Yes"],
      ["Freight contract", "DHL", 110000, d(35), "Yes", "Yes"], ["App development", "Pixelwerk", 54000, d(210), "No", "No"],
    ]),
    operations: rows(["name", "owner", "capacity", "load", "backup"], [
      ["Goods-in inspection", "Quality", 3600, 3310, "No"], ["Packing", "Warehouse", 5200, 3300, "Yes"], ["Order entry", "Sales", 6000, 3290, "Yes"], ["Carrier hand-over", "Warehouse", 5600, 3300, "No"],
    ]),
    rnd: rows(["name", "demand", "feasibility", "ease", "evidence", "stage"], [
      ["Noise-cancelling headphones, second generation", 9, 8, 6, "214 survey answers, 3 retailer talks", "Prototype"],
      ["Smart air-quality sensor", 7, 8, 7, "42 interviews", "Research"], ["Solar outdoor speaker", 6, 5, 4, null, "Idea"], ["Kids' headphones with volume limit", 7, 9, 8, "Requests from two distributors", "Research"],
    ]),
    product: rows(["name", "reach", "impact", "confidence", "effort", "status"], [
      ["Headphones 2 with app equaliser", 3200, 3, 80, 5, "Building"], ["One-step pairing", 2600, 2, 90, 1.5, "Planned"], ["Multi-room audio", 900, 2, 50, 6, "Building"], ["Spare-part shop", 700, 1, 80, 1, "Idea"], ["Arabic app language", 1100, 2, 70, 0.8, "Idea"],
    ]),
    it: rows(["name", "monthly_cost", "seats", "used", "uptime", "backup", "critical"], [
      ["Online store", 1450, null, null, 99.92, "Yes", "Yes"], ["Accounting suite", 420, 8, 5, 99.99, "Yes", "Yes"], ["CRM", 960, 24, 13, 99.95, "Yes", "Yes"],
      ["Design tools", 540, 10, 4, 99.9, "No", "No"], ["Warehouse system", 780, 12, 11, 98.7, "No", "Yes"],
    ]),
    security: rows(["name", "asset", "likelihood", "impact", "measure", "status", "due"], [
      ["Shared admin account in the store", "Online store", 4, 4, "Give each admin a personal account with two-step sign-in", "In progress", d(-4)], ["No restore test for backups", "Warehouse system", 3, 5, null, "Open", d(20)],
      ["Phishing e-mails to accounting", "E-mail", 4, 3, "Short training and payment double-check", "In progress", d(15)], ["Outdated plugin", "Online store", 2, 4, "Updated", "Closed", d(-40)],
    ]),
    data: [
      ...[2.1, 2.2, 2.2, 2.3, 2.4, 2.4, 2.5, 2.6].map((v, i) => ({ metric: "Store conversion (%)", month: month(8 - i), value: v, target: 2.5, better: "Higher" })),
      ...[4.1, 4.4, 4.3, 4.9, 5.2, 5.6, 5.8, 6.3].map((v, i) => ({ metric: "Return rate (%)", month: month(8 - i), value: v, target: 4.5, better: "Lower" })),
    ],
    procurement: rows(["name", "item", "unit_cost", "min_order", "lead_days", "quality", "on_time", "monthly_units"], [
      ["Shenzhen Aurix", "Headphones", 46.5, 2000, 55, 8, 91, 1400], ["Dongguan Clearwave", "Headphones", 43.2, 3000, 62, 7, 82, 0], ["Brno Audio Works", "Headphones", 58, 500, 21, 9, 97, 200],
      ["Shenzhen Aurix", "Chargers", 6.9, 5000, 45, 7, 90, 900], ["Porto Energia", "Chargers", 6.1, 2500, 24, 8, 95, 600], ["LumiCore", "Smart lamps", 14.8, 1000, 38, 7, 88, 500],
    ]),
    logistics: rows(["item", "stock", "daily_sales", "lead_days", "safety", "ship_cost", "on_time"], [
      ["Headphones", 2350, 52, 55, 400, 5.4, 91], ["Chargers", 4100, 48, 24, 300, 3.2, 94], ["Smart lamps", 3900, 16, 38, 150, 6.1, 87],
    ]),
    quality: rows(["date", "product", "checked", "defects", "cause"], [
      [d(-6), "Headphones", 400, 14, "Battery contact"], [d(-20), "Headphones", 380, 11, "Battery contact"], [d(-12), "Chargers", 500, 3, "Loose casing"], [d(-27), "Smart lamps", 250, 6, "Packaging damage"], [d(-35), "Headphones", 420, 7, "Loose casing"],
    ]),
    pr: rows(["date", "outlet", "headline", "tone", "reach", "answered"], [
      [d(-9), "Klangwelt Magazin", "NOVATECH headphones: strong sound, weak charging case", "Negative", 48000, "No"], [d(-24), "Smart Home Weekly", "Five lamps worth buying this winter", "Positive", 31000, "Not needed"], [d(-41), "Hafen Kurier", "Local electronics maker hires", "Positive", 12000, "Not needed"], [d(-55), "GadgetForum", "NOVATECH app gets an update", "Neutral", 8000, "Not needed"],
    ]),
    strategy: rows(["name", "market", "price", "quality", "service", "reach", "weakness"], [
      ["Sonera Audio", "Europe", 149, 9, 6, 9, "slow repair service"], ["PulseOne", "Europe", 89, 6, 4, 8, "high return rate"], ["Desert Sound", "Gulf region", 119, 7, 6, 5, "small product range"], ["Klarton", "Germany", 139, 8, 7, 5, "weak online store"],
    ]),
    pm: rows(["name", "project", "due", "progress", "owner"], [
      ["Prototype approved", "Headphones 2", d(-18), 100, "Product"], ["Supplier contract signed", "Headphones 2", d(-5), 60, "Procurement"], ["App update ready", "Headphones 2", d(30), 45, "IT"], ["Fulfilment partner chosen", "Warehouse move", d(18), 70, "Logistics"],
    ]),
  };
}

export const DEMO_DOCUMENTS = [
  { name: "NOVATECH market notes.txt", folder: "Strategy", category: "strategy", tags: ["demo", "electronics"],
    text: "FICTIONAL DEMONSTRATION DATA. Market notes for the international electronics launch.\n\nTwo distributors in the United Arab Emirates asked for headphones with an Arabic app and Arabic packaging.\n\nRetailers in Germany expect a two-year warranty handled inside the country. Competitors take 12 days on average to repair a device.\n\nThe launch should open with one headphone model in two colours. A wider range raised stock cost in the last launch." },
  { name: "NOVATECH supplier policy.txt", folder: "Policies", category: "internal_policies", tags: ["demo", "suppliers"],
    text: "FICTIONAL DEMONSTRATION DATA. Supplier policy.\n\nEvery supplier needs a signed quality agreement before the first volume order. Orders above EUR 50,000 need approval from the managing director.\n\nNo supplier may provide more than 70% of the volume of one item for longer than twelve months." },
];
