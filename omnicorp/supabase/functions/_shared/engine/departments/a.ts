import type { Department } from "../types.ts";
import { addDays, avg, by, fmt, from, group, has, isLaunch, list, money, months, num, pct, planCost, planPrice, planUnits, plural, str, sum, top, trend } from "../util.ts";

export const ceo: Department = {
  id: 1, slug: "ceo", name: "CEO Office", role: "Chief Executive Officer",
  mission: "Turns the departments' work into one decision and keeps a record of what was decided.",
  responsibilities: ["Overall company management", "Strategic coordination", "Business objectives", "Department supervision", "Final decision recommendations", "Resolving department conflicts", "Reviewing major projects"],
  profile: "You are the CEO. Weigh the departments against each other, name the single most important decision and say what would change your mind. Do not repeat department findings.",
  keywords: ["ceo$", "board", "yonetim kurulu", "decision", "karar"],
  needs: ["strategy", "rnd", "data", "accounting", "security", "support", "product", "procurement", "legal", "hr", "it", "marketing", "sales", "pr", "logistics", "quality", "operations", "finance", "pm"],
  defaultObjective: "Review the departments' findings and recommend a decision.",
  register: {
    title: "Decision log", entry: "decision", help: "What was decided, why, and when it should be reviewed.",
    fields: [
      { key: "decision", label: "Decision", type: "text", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "reason", label: "Reason", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Done", "Reversed"], required: true },
      { key: "review_by", label: "Review by", type: "date" },
    ],
  },
  analyze(c, o) {
    const open = c.records.filter((r) => r.status === "Open");
    const late = open.filter((r) => str(r.review_by) && str(r.review_by) < c.today);
    o.point("Decisions recorded", c.records.length, "count");
    o.point("Open decisions", open.length, "count");
    o.point("Past their review date", late.length, "count");
    for (const r of late) o.risk(`The decision "${str(r.decision)}" was due for review on ${str(r.review_by)}.`, "medium");
    const reports = Object.entries(c.reports);
    if (!reports.length) return;
    const high = reports.flatMap(([, r]) => r.risks.filter((x) => x.severity === "high"));
    const conf = Math.round(avg(reports.map(([, r]) => r.confidence)));
    const params = [...new Set(reports.flatMap(([, r]) => r.unresolved_questions.map((q) => q.param).filter(Boolean)))];
    o.find(`${plural(reports.length, "department")} reported, with an average confidence of ${conf}%.`);
    o.point("Average department confidence", conf, "percent");
    o.point("High-severity risks raised", high.length, "count");
    const breakeven = from(c, "finance", "breakeven_units"), units = planUnits(c), gap = from(c, "finance", "funding_gap");
    let hold = false;
    if (breakeven !== undefined && units !== undefined) {
      hold = units < breakeven;
      o.find(hold
        ? `The plan does not pay for itself yet: it needs ${fmt(breakeven)} units a month and expects ${fmt(units)}.`
        : `The plan clears break-even: ${fmt(units)} units expected against ${fmt(breakeven)} needed each month.`);
    }
    if (gap && gap > 0) { hold = true; o.find(`Finance reports a funding gap of ${money(gap, c.company.currency)}.`); }
    const unknown = params.length > 0;
    o.rec(hold ? "Do not commit the full budget yet. Close the gap Finance describes, then run this command again."
      : unknown ? `Decide after the missing numbers are filled in (${list(params.map((p) => p!.replace(/_/g, " ")))}). They change the financial result.`
      : high.length ? "Go ahead in stages, and tie each stage to closing one of the high-severity risks."
      : "Go ahead with the plan as prepared.", "high");
    for (const [, r] of reports) for (const x of r.recommendations.filter((x) => x.priority === "high").slice(0, 1)) o.step(x.text);
    o.rec("Record the final decision in the decision log with a review date.", "low");
  },
};

export const finance: Department = {
  id: 2, slug: "finance", name: "Finance", role: "Chief Financial Officer",
  mission: "Reads the monthly ledger, forecasts cash and tests whether a plan pays for itself.",
  responsibilities: ["Budget planning", "Revenue analysis", "Cash flow management", "Financial forecasting", "Profitability analysis", "Financial risk identification", "Cost optimization"],
  profile: "You are the CFO. Reason only from the figures given. Separate one-off from recurring cost, name the most sensitive assumption, and never state a figure that is not in the input.",
  keywords: ["budget", "butce", "financ", "finans", "cash", "nakit", "profit", "kar ", "karlilik", "revenue", "gelir", "expense", "gider", "cost", "maliyet", "invest", "yatirim", "funding", "loan", "kredi$"],
  needs: ["accounting", "data", "procurement", "logistics", "hr", "it", "marketing", "sales", "quality", "operations"],
  defaultObjective: "Assess the financial position and what this work would cost.",
  register: {
    title: "Monthly ledger", entry: "month", help: "One line per month. Forecasts and margins are calculated from these lines.",
    fields: [
      { key: "month", label: "Month", type: "month", required: true },
      { key: "revenue", label: "Revenue", type: "money", required: true, min: 0 },
      { key: "cogs", label: "Cost of goods", type: "money", required: true, min: 0 },
      { key: "payroll", label: "Payroll", type: "money", required: true, min: 0 },
      { key: "marketing", label: "Marketing", type: "money", min: 0 },
      { key: "other", label: "Other expenses", type: "money", min: 0 },
      { key: "cash", label: "Cash at month end", type: "money", required: true },
    ],
  },
  analyze(c, o) {
    const cur = c.company.currency, m = (n: number) => money(n, cur);
    const rs = by(c.records, "month");
    const cost = (r: Record<string, unknown>) => num(r.cogs) + num(r.payroll) + num(r.marketing) + num(r.other);
    const profit = (r: Record<string, unknown>) => num(r.revenue) - cost(r);
    let burn = 0, cash: number | undefined;
    if (rs.length) {
      const last = rs[rs.length - 1], recent = rs.slice(-3);
      const rev = sum(rs.map((r) => num(r.revenue))), cogs = sum(rs.map((r) => num(r.cogs))), prof = sum(rs.map(profit));
      cash = num(last.cash);
      burn = Math.max(0, -avg(recent.map(profit)));
      const gross = rev ? ((rev - cogs) / rev) * 100 : 0, net = rev ? (prof / rev) * 100 : 0;
      o.point(`Revenue, ${rs.length} months`, rev, "money");
      o.point("Gross margin", gross, "percent");
      o.point("Operating margin", net, "percent");
      o.point("Cash", cash, "money");
      o.series.push({ title: "Operating profit by month", unit: "money", points: rs.slice(-12).map((r) => ({ label: str(r.month), value: profit(r) })) });
      o.fig(`revenue:${str(last.month)}`, `Revenue in ${str(last.month)}`, num(last.revenue));
      o.find(`Over ${rs.length} months the company earned ${m(rev)} at a gross margin of ${pct(gross)} and an operating margin of ${pct(net)}.`);
      const t = trend(rs.map((r) => num(r.revenue)));
      if (t) {
        o.point("Revenue forecast, next month", Math.max(0, t.next), "money");
        o.find(`Revenue is ${t.slope >= 0 ? "growing" : "falling"} by about ${m(Math.abs(t.slope))} a month (straight-line fit, R² ${fmt(t.r2, 2)}).`);
        if (t.slope < 0) o.risk("Revenue has a downward trend.", "high");
      }
      if (burn > 0) {
        const runway = cash / burn;
        o.point("Runway", `${fmt(runway, 1)} months`, "text");
        o.risk(`The company lost ${m(burn)} a month over the last three months. Cash lasts about ${fmt(runway, 1)} months at that rate.`, runway < 6 ? "high" : "medium");
      }
      const names: Record<string, string> = { cogs: "cost of goods", payroll: "payroll", marketing: "marketing", other: "other expenses" };
      if (rs.length >= 6 && rev) {
        const share = (part: typeof rs, k: string) => (sum(part.map((r) => num(r[k]))) / (sum(part.map((r) => num(r.revenue))) || 1)) * 100;
        const moves = Object.keys(names).map((k) => ({ k, d: share(rs.slice(-3), k) - share(rs.slice(0, 3), k) })).sort((a, b) => b.d - a.d);
        if (moves[0].d > 1) {
          const saving = (moves[0].d / 100) * avg(recent.map((r) => num(r.revenue)));
          o.find(`${names[moves[0].k][0].toUpperCase() + names[moves[0].k].slice(1)} grew fastest: up ${fmt(moves[0].d, 1)} points of revenue between the first and the last three months.`);
          o.rec(`Bring ${names[moves[0].k]} back to its earlier share of revenue. That is worth about ${m(saving)} a month.`, "high");
        }
        o.series.push({ title: "Where the money goes, last 3 months", unit: "money", points: Object.keys(names).map((k) => ({ label: names[k], value: sum(recent.map((r) => num(r[k]))) })) });
      }
    } else o.ask("Add at least three months to the monthly ledger so Finance can calculate margins and a forecast.");

    if (isLaunch(c)) {
      const budget = c.params.budget, price = planPrice(c), unitCost = planCost(c), units = planUnits(c);
      if (c.params.foreign_budget && !budget)
        o.ask(`The command gives a budget of ${money(c.params.foreign_budget.amount, c.params.foreign_budget.currency)}, but the company works in ${cur}. Enter the budget in ${cur}.`, "budget");
      else if (!budget) o.ask("What is the total budget for this plan?", "budget");
      const ship = from(c, "logistics", "shipping_per_unit") ?? 0, returns = from(c, "quality", "returns_cost_per_unit") ?? 0;
      const people = from(c, "hr", "monthly_people_cost") ?? 0;
      if (price && unitCost) {
        const contribution = price - unitCost - ship - returns;
        o.point("Selling price per unit", price, "money");
        o.point("Contribution per unit", contribution, "money");
        o.find(`Each unit sold at ${m(price)} leaves ${m(contribution)} after ${m(unitCost)} purchase cost${ship ? `, ${m(ship)} delivery` : ""}${returns ? ` and ${m(returns)} expected returns` : ""}.`);
        const wanted = from(c, "marketing", "marketing_budget");
        const mk = c.params.decisions?.marketing_budget ?? (budget && wanted ? Math.min(budget * 0.25, wanted) : wanted) ?? (budget ? budget * 0.25 : 0);
        const fixed = people + mk / months(c);
        if (contribution <= 0) o.risk("The price does not cover the cost of a unit. Selling more increases the loss.", "high");
        else if (fixed > 0) {
          const be = Math.ceil(fixed / contribution);
          o.fig("breakeven_units", "Break-even units a month", be, "count");
          o.point("Break-even", `${fmt(be)} units a month`, "text");
          o.find(`Break-even is ${fmt(be)} units a month, covering ${m(fixed)} of monthly people and marketing cost.`);
          if (units) {
            const monthly = units * contribution - fixed;
            o.point("Monthly result at planned volume", monthly, "money");
            o.find(`At ${fmt(units)} units a month the plan ${monthly >= 0 ? "earns" : "loses"} ${m(Math.abs(monthly))} a month.`);
            if (monthly < 0) o.risk(`Planned volume is ${fmt(be - units)} units a month below break-even.`, "high");
          } else o.ask("How many units a month do you expect to sell?", "monthly_units");
        }
      } else {
        if (!price) o.ask("At what price will one unit sell?", "unit_price");
        if (!unitCost) o.ask("What does one unit cost to buy or make?", "unit_cost");
      }
      if (budget) {
        const moq = from(c, "procurement", "first_order_cost"), asked = from(c, "marketing", "marketing_budget");
        const mkt = c.params.decisions?.marketing_budget ?? (asked === undefined ? undefined : Math.min(asked, budget * 0.25));
        const shares: [string, number, number | undefined][] = [
          ["First stock or build", 0.4, moq], ["Marketing", 0.25, mkt], ["People", 0.15, people ? people * Math.min(months(c), 3) : undefined],
          ["Legal and compliance", 0.05, undefined], ["Delivery and set-up", 0.05, undefined],
        ];
        const lines = shares.map(([label, share, known]) => ({ label, value: known ?? budget * share, known: known !== undefined }));
        const used = sum(lines.map((l) => l.value));
        for (const l of lines) o.point(`Budget: ${l.label.toLowerCase()}`, l.value, "money");
        o.point("Budget: reserve", Math.max(0, budget - used), "money");
        o.series.push({ title: "Launch budget", unit: "money", points: [...lines.map((l) => ({ label: l.label, value: l.value })), { label: "Reserve", value: Math.max(0, budget - used) }] });
        const guessed = lines.filter((l) => !l.known).map((l) => l.label.toLowerCase());
        if (guessed.length) o.find(`The budget lines for ${list(guessed, 6)} use planning shares of the total, because no department had a quote for them.`, "assumption", "Finance planning shares");
        o.fig("marketing_budget", "Marketing budget", lines[1].value);
        o.find(`Finance can release ${m(lines[1].value)} for marketing out of ${m(budget)}.`);
        const gap = used - budget;
        o.fig("funding_gap", "Funding gap", Math.max(0, gap));
        if (gap > 0) { o.risk(`The plan costs ${m(used)}, which is ${m(gap)} more than the budget.`, "high"); o.rec(`Cut the first order or raise ${m(gap)} before starting.`, "high"); }
        else if (budget - used < budget * 0.1) o.risk(`Only ${m(budget - used)} is left as a reserve, less than 10% of the budget.`, "medium");
        if (cash !== undefined && budget > cash) o.risk(`The budget of ${m(budget)} is larger than the ${m(cash)} of cash in the ledger.`, "high");
      }
      o.rec("Release the budget in stages and check actual cost against plan at each one.", "medium");
      o.step("Approve the stage-one budget", "Open a cost line for the plan and compare it with actuals every month");
    } else {
      const savings = [["procurement", "savings"], ["it", "savings"], ["marketing", "savings"]].map(([d, k]) => [d, from(c, d, k) ?? 0] as const).filter((x) => x[1] > 0);
      if (savings.length) {
        const total = sum(savings.map((s) => s[1]));
        o.fig("total_savings", "Savings found, per month", total);
        o.point("Savings found by departments, per month", total, "money");
        o.find(`Departments identified ${m(total)} of possible monthly savings: ${list(savings.map(([d, v]) => `${m(v)} in ${d === "it" ? "IT" : d}`))}.`);
        o.rec(`Act on the ${savings.sort((a, b) => b[1] - a[1])[0][0] === "it" ? "IT" : savings[0][0]} saving first; it is the largest.`, "high");
      }
      if (rs.length) { o.step("Confirm the cost lines with their owners", "Set a monthly target for each line and review it at month end"); }
    }
  },
};

const RULES: [RegExp, string][] = [
  [/rent|office|kira|ofis/i, "Rent and office"], [/salary|payroll|maas|maaş/i, "Payroll"], [/ads?\b|google|meta|campaign|reklam/i, "Marketing"],
  [/aws|hosting|software|subscription|license|yazılım|yazilim/i, "Software"], [/flight|hotel|taxi|travel|otel|uçak/i, "Travel"],
  [/dhl|ups|fedex|freight|shipping|kargo/i, "Shipping"], [/legal|lawyer|audit|consult|avukat|danışman/i, "Professional fees"],
  [/supplier|component|parts|inventory|stock|tedarik|stok/i, "Inventory"], [/tax|vat|vergi|kdv/i, "Taxes"], [/insurance|sigorta/i, "Insurance"],
];
export const categorize = (d: string) => RULES.find(([re]) => re.test(d))?.[1] ?? "Uncategorized";

export const accounting: Department = {
  id: 3, slug: "accounting", name: "Accounting", role: "Chief Accounting Officer",
  mission: "Keeps the transaction book, sorts expenses into categories and chases unpaid invoices.",
  responsibilities: ["Invoice management", "Expense categorization", "Financial records", "Financial statements", "Tax document preparation", "Transaction organization"],
  profile: "You are the chief accountant. Be precise and conservative. Point out missing records and open items. Tax statements need review by a certified accountant.",
  keywords: ["account", "muhasebe", "invoice", "fatura", "tax", "vergi", "bookkeep", "ledger", "expense", "gider", "receipt"],
  needs: [],
  defaultObjective: "Check the books: open invoices, expense categories and gaps in the records.",
  register: {
    title: "Transaction book", entry: "transaction", help: "Leave the category empty and the rules fill it in from the description.",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "description", label: "Description", type: "text", required: true },
      { key: "type", label: "Type", type: "select", options: ["Invoice", "Expense"], required: true },
      { key: "amount", label: "Amount", type: "money", required: true, min: 0 },
      { key: "category", label: "Category", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Paid", "Open"], required: true },
      { key: "due", label: "Due date", type: "date" },
    ],
    auto: (r) => ({ ...r, category: str(r.category) || (r.type === "Invoice" ? "Sales" : categorize(str(r.description))) }),
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records;
    if (!rs.length) { o.ask("Add invoices and expenses to the transaction book so Accounting can check them."); o.step("Collect invoices and receipts for the last three months"); return; }
    const inv = rs.filter((r) => r.type === "Invoice"), exp = rs.filter((r) => r.type === "Expense");
    const open = inv.filter((r) => r.status === "Open"), late = open.filter((r) => str(r.due) && str(r.due) < c.today);
    const owed = sum(open.map((r) => num(r.amount))), lateSum = sum(late.map((r) => num(r.amount)));
    o.point("Invoiced", sum(inv.map((r) => num(r.amount))), "money");
    o.point("Expenses", sum(exp.map((r) => num(r.amount))), "money");
    o.point("Waiting to be paid", owed, "money");
    o.point("Overdue", lateSum, "money");
    const cats = Object.entries(group(exp, "category")).map(([label, v]) => ({ label, value: sum(v.map((r) => num(r.amount))) })).sort((a, b) => b.value - a.value);
    if (cats.length) {
      o.series.push({ title: "Expenses by category", unit: "money", points: cats.slice(0, 8) });
      o.find(`The largest expense category is ${cats[0].label.toLowerCase()} with ${m(cats[0].value)}, ${pct((cats[0].value / (sum(cats.map((x) => x.value)) || 1)) * 100, 0)} of recorded expenses.`);
    }
    if (late.length) {
      o.find(`${plural(late.length, "invoice")} worth ${m(lateSum)} ${late.length === 1 ? "is" : "are"} overdue.`, "data");
      o.risk(`Overdue invoices hold back ${m(lateSum)} of cash.`, lateSum > owed / 2 ? "high" : "medium");
      o.rec(`Chase the overdue invoices, starting with "${str(top(late, (r) => num(r.amount))[0].description)}".`, "high");
    } else if (open.length) o.find(`${plural(open.length, "invoice")} worth ${m(owed)} ${open.length === 1 ? "is" : "are"} open and none is overdue.`, "data");
    const unc = exp.filter((r) => !str(r.category) || r.category === "Uncategorized");
    if (unc.length) o.rec(`Give a category to ${plural(unc.length, "expense")} the rules could not sort.`, "low");
    const seen = new Set<string>();
    const dup = rs.filter((r) => { const k = `${r.date}|${r.amount}|${str(r.description).toLowerCase()}`; const d = seen.has(k); seen.add(k); return d; });
    if (dup.length) o.risk(`${plural(dup.length, "transaction")} look like duplicates (same day, amount and description).`, "medium");
    o.step("Have a certified accountant review the figures before any tax filing");
  },
};

export const hr: Department = {
  id: 4, slug: "hr", name: "Human Resources", role: "HR Director",
  mission: "Knows who works here, what open roles cost and who the plan still needs.",
  responsibilities: ["Recruitment", "Job descriptions", "Employee onboarding", "Workforce planning", "Performance management", "Organizational structure"],
  profile: "You are the HR director. Think in roles, not people. Say which role unblocks the most work, and flag anything that touches employment law for legal review.",
  keywords: ["hire", "hiring", "recruit", "ise al", "staff", "employee", "calisan", "personel", "team", "ekip", "talent", "onboard", "human resources", "insan kaynaklari", "hr$", "job description", "salary", "maas"],
  needs: ["strategy"],
  defaultObjective: "Work out which roles are needed and what they cost.",
  register: {
    title: "Positions", entry: "position", help: "Filled and open roles with their full monthly cost.",
    fields: [
      { key: "title", label: "Role", type: "text", required: true },
      { key: "team", label: "Team", type: "text", required: true },
      { key: "status", label: "Status", type: "select", options: ["Filled", "Open", "Planned"], required: true },
      { key: "monthly_cost", label: "Monthly cost", type: "money", required: true, min: 0 },
      { key: "since", label: "Filled or open since", type: "date" },
      { key: "score", label: "Last review (1–5)", type: "number", min: 1, max: 5 },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records;
    const f = rs.filter((r) => r.status === "Filled"), open = rs.filter((r) => r.status === "Open"), planned = rs.filter((r) => r.status === "Planned");
    const cost = (a: typeof rs) => sum(a.map((r) => num(r.monthly_cost)));
    if (rs.length) {
      o.point("People", f.length, "count"); o.point("Open roles", open.length, "count");
      o.point("Monthly people cost", cost(f), "money"); o.point("Added when open roles are filled", cost(open), "money");
      o.series.push({ title: "Monthly cost by team", unit: "money", points: Object.entries(group(f, "team")).map(([label, v]) => ({ label, value: cost(v) })).sort((a, b) => b.value - a.value) });
      if (open.length) {
        o.find(`${plural(open.length, "role is", "roles are")} open (${list(open.map((r) => str(r.title)))}). Filling ${open.length === 1 ? "it" : "them"} adds ${m(cost(open))} a month.`, "data");
        const old = open.filter((r) => str(r.since) && str(r.since) < addDays(c.today, -90));
        if (old.length) o.risk(`${list(old.map((r) => str(r.title)))} ${old.length === 1 ? "has" : "have"} been open for more than 90 days.`, "medium");
      }
      const low = f.filter((r) => has(r.score) && num(r.score) <= 2);
      if (low.length) o.rec(`Agree an improvement plan for ${plural(low.length, "position")} rated 2 or lower.`, "medium");
    } else o.ask("Add your current positions so HR can compare them with the plan.");
    if (isLaunch(c) || c.intent === "hiring") {
      const pool = [...open, ...planned];
      if (pool.length) {
        o.fig("monthly_people_cost", "Monthly cost of added people", cost(pool));
        o.find(`The plan can use ${plural(pool.length, "role")} already open or planned, at ${m(cost(pool))} a month.`, "data");
        o.rec(`Hire ${str(top(pool, (r) => num(r.monthly_cost))[0].title)} first; it is the largest single commitment, so settle it before the smaller roles.`, "medium");
      } else {
        o.find("A launch usually needs someone who owns product, someone who owns sales and marketing, and someone who owns operations. One person can hold more than one of these at the start.", "template", "HR launch template");
        o.ask("Which roles will you hire for this plan, and at what monthly cost? Add them as Planned positions.");
      }
      o.step("Write a job description for each open role", "Publish the roles after approval", "Prepare a 30-60-90 day onboarding plan");
    }
  },
};

export const marketing: Department = {
  id: 5, slug: "marketing", name: "Marketing", role: "Chief Marketing Officer",
  mission: "Measures what each channel costs per customer and moves money to the ones that work.",
  responsibilities: ["Marketing strategy", "Brand positioning", "Advertising campaigns", "Social media planning", "Market segmentation", "Content creation", "Campaign analysis"],
  profile: "You are the CMO. Tie every idea to a channel, an audience and a measure. Prefer the channels with proven cost per customer. No slogans without a reason.",
  keywords: ["marketing", "pazarlama", "advert", "reklam", "campaign", "kampanya", "brand", "marka", "social media", "sosyal medya", "content", "icerik", "seo$", "promot"],
  needs: ["strategy", "product", "data", "support"],
  defaultObjective: "Plan how to reach customers and what it costs.",
  register: {
    title: "Campaigns", entry: "campaign", help: "Spend, customers and revenue per campaign. Cost per customer and return are calculated.",
    fields: [
      { key: "name", label: "Campaign", type: "text", required: true },
      { key: "channel", label: "Channel", type: "select", options: ["Search ads", "Social ads", "Influencers", "E-mail", "Content", "Events", "Marketplace ads", "Other"], required: true },
      { key: "spend", label: "Spend", type: "money", required: true, min: 0 },
      { key: "customers", label: "New customers", type: "number", required: true, min: 0 },
      { key: "revenue", label: "Revenue from it", type: "money", required: true, min: 0 },
      { key: "status", label: "Status", type: "select", options: ["Running", "Finished", "Planned"], required: true },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency);
    if (c.kind === "clarification" && c.conflict) {
      const { mine, theirs, their_department, label } = c.conflict;
      const ratio = mine ? theirs / mine : 1;
      o.fig("marketing_budget", label, theirs);
      o.find(`Marketing asked for ${m(mine)}; ${their_department} can release ${m(theirs)}. With that amount the plan reaches ${pct(ratio * 100, 0)} of the customers it aimed for, at the same cost per customer.`);
      o.rec(ratio >= 0.5 ? `Start with ${m(theirs)}, spend it on the cheapest channels first, and ask for more once they prove their cost per customer.`
        : "Decide between a smaller customer target and a larger marketing budget. The gap is too wide to close by moving money between channels.", "high");
      if (ratio < 0.5) o.risk(`The marketing plan can reach only ${pct(ratio * 100, 0)} of its target with the money available.`, "high");
      return;
    }
    const rs = c.records.filter((r) => num(r.spend) > 0);
    const spend = sum(rs.map((r) => num(r.spend))), cust = sum(rs.map((r) => num(r.customers))), rev = sum(rs.map((r) => num(r.revenue)));
    const cac = cust ? spend / cust : 0;
    if (rs.length && cust) {
      const ch = Object.entries(group(rs, "channel")).map(([name, v]) => {
        const s = sum(v.map((r) => num(r.spend))), k = sum(v.map((r) => num(r.customers)));
        return { name, spend: s, cac: k ? s / k : Infinity, roas: s ? sum(v.map((r) => num(r.revenue))) / s : 0 };
      }).sort((a, b) => b.roas - a.roas);
      o.point("Spend", spend, "money"); o.point("Cost per new customer", cac, "money"); o.point("Return on ad spend", rev / spend, "ratio");
      o.series.push({ title: "Return on spend by channel", unit: "ratio", points: ch.map((x) => ({ label: x.name, value: Math.round(x.roas * 100) / 100 })) });
      const best = ch[0], worst = ch[ch.length - 1];
      o.find(`${best.name} earns the most: ${fmt(best.roas, 1)} for every 1 spent, at ${m(best.cac)} per customer.`);
      if (ch.length > 1) {
        o.find(`${worst.name} earns the least: ${fmt(worst.roas, 1)} for every 1 spent.`);
        if (worst.roas < 1) { o.risk(`${worst.name} brings in less revenue than it costs.`, "medium"); }
        if (worst.roas < best.roas / 2) o.rec(`Move budget from ${worst.name.toLowerCase()} (${m(worst.spend)} spent) to ${best.name.toLowerCase()} and compare after four weeks.`, "high");
        const waste = sum(ch.filter((x) => x.roas < 1).map((x) => x.spend));
        if (waste && ["reduce_costs", "profitability", "analyze"].includes(c.intent)) o.fig("savings", "Marketing spend that does not pay back", waste);
      }
    } else o.ask("Add past campaigns with spend and new customers. Without them there is no measured cost per customer.");
    const s = c.reports.support?.findings.find((x) => x.text.includes("most common"));
    if (s) o.find(`Customer Support reports: ${s.text} Address it in the message.`, "data", "Customer Support report");
    if (isLaunch(c) || c.intent === "marketing") {
      const units = c.params.monthly_units;
      if (cac && units) {
        const target = units * Math.min(months(c), 3);
        const need = c.params.decisions?.marketing_budget ?? cac * target;
        o.fig("marketing_budget", "Marketing budget", need);
        o.point("Marketing budget requested", need, "money");
        o.find(`Winning ${fmt(target)} customers in the first ${Math.min(months(c), 3)} months costs ${m(cac * target)} at today's ${m(cac)} per customer.`);
      } else if (!units) o.ask("How many units a month do you expect to sell? Marketing sizes the campaign from it.", "monthly_units");
      const who = c.params.markets?.length ? list(c.params.markets) : "the first market";
      o.find(`Work in three phases: awareness before launch, conversion at launch, repeat purchase after it. Each phase gets one main channel and one measure in ${who}.`, "template", "Marketing launch template");
      o.risk("Results in a new market can differ from past campaigns, so treat the cost per customer as a starting point.", "medium");
      o.step("Write the positioning statement and the main message", "Prepare ads, landing page and e-mail for the launch", "Get approval before anything is published", "Review cost per customer every week");
    }
  },
};
