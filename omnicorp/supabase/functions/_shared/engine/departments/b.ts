import type { Department } from "../types.ts";
import { addDays, avg, by, days, fmt, fold, from, group, has, isLaunch, list, money, num, pct, planPrice, plural, str, sum, top } from "../util.ts";
import { blocOf } from "../parse.ts";

const STAGE: Record<string, number> = { Lead: 0.1, Qualified: 0.25, Proposal: 0.5, Negotiation: 0.75, Won: 1, Lost: 0 };

export const sales: Department = {
  id: 6, slug: "sales", name: "Sales", role: "Chief Sales Officer",
  mission: "Runs the pipeline and turns it into a weighted forecast.",
  responsibilities: ["Sales strategies", "Lead generation planning", "Customer acquisition", "Sales pipeline management", "Sales forecasting", "Sales performance analysis"],
  profile: "You are the head of sales. Focus on the next action per deal and on where deals get stuck. Quote win rates only when they are in the input.",
  keywords: ["sales", "sell", "satis", "lead$", "leads$", "pipeline", "deal", "customer acquisition", "musteri kazan", "prospect", "crm$", "distributor", "distribut", "bayi"],
  needs: ["product", "marketing", "strategy"],
  defaultObjective: "Review the pipeline and plan how to win more customers.",
  register: {
    title: "Pipeline", entry: "deal", help: "Forecast weight by stage: Lead 10%, Qualified 25%, Proposal 50%, Negotiation 75%.",
    fields: [
      { key: "customer", label: "Customer", type: "text", required: true },
      { key: "value", label: "Value", type: "money", required: true, min: 0 },
      { key: "stage", label: "Stage", type: "select", options: Object.keys(STAGE), required: true },
      { key: "close", label: "Expected close", type: "date" },
      { key: "last_contact", label: "Last contact", type: "date" },
      { key: "units", label: "Units a month", type: "number", min: 0 },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records;
    const open = rs.filter((r) => !["Won", "Lost"].includes(str(r.stage))), won = rs.filter((r) => r.stage === "Won"), lost = rs.filter((r) => r.stage === "Lost");
    const w = (r: Record<string, unknown>) => num(r.value) * (STAGE[str(r.stage)] ?? 0);
    if (rs.length) {
      const total = sum(open.map((r) => num(r.value))), weighted = sum(open.map(w));
      o.point("Open pipeline", total, "money"); o.point("Weighted forecast", weighted, "money");
      if (won.length + lost.length) o.point("Win rate", (won.length / (won.length + lost.length)) * 100, "percent");
      o.series.push({ title: "Open pipeline by stage", unit: "money", points: Object.keys(STAGE).slice(0, 4).map((s) => ({ label: s, value: sum(open.filter((r) => r.stage === s).map((r) => num(r.value))) })) });
      o.find(`${plural(open.length, "open deal")} worth ${m(total)}, or ${m(weighted)} after weighting by stage.`);
      if (won.length + lost.length >= 5) o.find(`${pct((won.length / (won.length + lost.length)) * 100, 0)} of closed deals were won (${won.length} of ${won.length + lost.length}).`);
      const cold = open.filter((r) => str(r.last_contact) && days(str(r.last_contact), c.today) > 30);
      if (cold.length) {
        o.risk(`${plural(cold.length, "deal")} worth ${m(sum(cold.map((r) => num(r.value))))} had no contact for more than 30 days.`, "medium");
        o.rec(`Contact ${list(top(cold, w).map((r) => str(r.customer)), 3)} this week.`, "high");
      }
      const big = top(open, (r) => num(r.value))[0];
      if (big && total && num(big.value) > total * 0.4) o.risk(`${str(big.customer)} alone is ${pct((num(big.value) / total) * 100, 0)} of the open pipeline.`, "medium");
    } else o.ask("Add open and closed deals to the pipeline so Sales can forecast.");
    if (isLaunch(c) || c.intent === "sales") {
      const committed = sum(open.map((r) => num(r.units) * (STAGE[str(r.stage)] ?? 0)));
      const units = c.params.monthly_units;
      if (units) {
        o.fig("monthly_units", "Planned units a month", units, "count");
        const price = planPrice(c);
        if (price) { o.point("Planned monthly revenue", units * price, "money"); o.find(`${fmt(units)} units a month at ${m(price)} is ${m(units * price)} of monthly revenue.`); }
        if (committed) o.find(`The pipeline covers ${fmt(committed)} of those units after weighting (${pct((committed / units) * 100, 0)}). The rest has to come from new customers.`);
      } else if (committed) {
        o.fig("monthly_units", "Units a month from the pipeline", committed, "count");
        o.find(`Weighted deals in the pipeline add up to ${fmt(committed)} units a month. Used as the volume forecast because no target was given.`);
      } else o.ask("How many units a month do you want to sell?", "monthly_units");
      const mk = from(c, "marketing", "marketing_budget");
      if (mk) o.find(`Marketing plans to spend ${m(mk)}. Sales should agree the lead hand-over before that starts.`, "data", "Marketing report");
      o.find("Open with one channel you control, such as your own store, and one partner channel, such as a distributor or marketplace. Add more after the first repeat orders.", "template", "Sales launch template");
      o.step("Define the ideal customer and list the first 50 accounts", "Prepare the price list and discount limits", "Agree the lead hand-over with Marketing", "Review the pipeline weekly");
    }
  },
};

const TOPICS: [string, RegExp][] = [
  ["Delivery", /late|deliver|shipping|arriv|kargo|teslim|gec/], ["Product defect", /broken|defect|not work|stopped|faulty|bozuk|ariza|calismiyor/],
  ["Refund", /refund|return|money back|iade/], ["Billing", /invoice|charge|bill|fatura|ucret/], ["How to use", /how|setup|connect|pair|manual|nasil|kurulum/],
];
export const classify = (t: string) => TOPICS.find(([, re]) => re.test(fold(t)))?.[0] ?? "Other";

export const support: Department = {
  id: 7, slug: "support", name: "Customer Support", role: "Customer Experience Director",
  mission: "Sorts what customers write, watches satisfaction and drafts replies.",
  responsibilities: ["Customer inquiries", "Complaint classification", "Response preparation", "Customer satisfaction", "Customer retention", "Support documentation"],
  profile: "You are the head of customer experience. Look for the cause behind repeated complaints and say which department should fix it. Replies are calm, specific and short.",
  keywords: ["customer support", "support", "destek", "complain", "sikayet", "ticket", "satisfaction", "memnuniyet", "refund", "iade", "customer service", "musteri hizmet", "churn", "retention"],
  needs: [],
  defaultObjective: "Find out what customers struggle with and what would keep them.",
  register: {
    title: "Tickets", entry: "ticket", help: "The topic is set from the message when you leave it empty.",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "customer", label: "Customer", type: "text" },
      { key: "message", label: "Message", type: "text", required: true },
      { key: "topic", label: "Topic", type: "select", options: ["Delivery", "Product defect", "Refund", "Billing", "How to use", "Other"] },
      { key: "status", label: "Status", type: "select", options: ["Open", "Solved"], required: true },
      { key: "satisfaction", label: "Satisfaction (1–5)", type: "number", min: 1, max: 5 },
    ],
    auto: (r) => ({ ...r, topic: str(r.topic) || classify(str(r.message)) }),
  },
  analyze(c, o) {
    const rs = c.records;
    if (!rs.length) { o.ask("Add customer messages as tickets so Support can find the common problems."); o.step("Write a help page for the five questions you expect most"); return; }
    const open = rs.filter((r) => r.status === "Open"), rated = rs.filter((r) => has(r.satisfaction));
    const topics = Object.entries(group(rs, "topic")).map(([label, v]) => ({ label, value: v.length, rows: v })).sort((a, b) => b.value - a.value);
    const sat = avg(rated.map((r) => num(r.satisfaction)));
    o.point("Tickets", rs.length, "count"); o.point("Open", open.length, "count");
    if (rated.length) o.point("Average satisfaction", `${fmt(sat, 1)} of 5`, "text");
    o.series.push({ title: "Tickets by topic", unit: "count", points: topics.map(({ label, value }) => ({ label, value })) });
    o.find(`The most common topic is ${topics[0].label.toLowerCase()}: ${topics[0].value} of ${rs.length} tickets.`);
    const owner: Record<string, string> = { Delivery: "Logistics", "Product defect": "Quality Assurance", Refund: "Accounting", Billing: "Accounting", "How to use": "Product Management", Other: "Customer Support" };
    o.rec(`Ask ${owner[topics[0].label] ?? "Customer Support"} to remove the cause of ${topics[0].label.toLowerCase()} tickets, starting with this one: "${str(topics[0].rows[0].message)}"`, "high");
    if (rated.length && sat < 3.5) o.risk(`Average satisfaction is ${fmt(sat, 1)} of 5.`, sat < 2.5 ? "high" : "medium");
    const old = open.filter((r) => days(str(r.date), c.today) > 7);
    if (old.length) o.risk(`${plural(old.length, "ticket")} ${old.length === 1 ? "has" : "have"} been open for more than a week.`, "medium");
    if (isLaunch(c)) o.step("Prepare reply templates and a help page before launch", "Set a first-response target");
  },
};

const BLOC_CHECKS: Record<string, string[]> = {
  EU: ["Check which EU product rules apply and whether CE marking is needed", "Check VAT registration or the One Stop Shop scheme", "Prepare a privacy notice that meets the GDPR", "Review the 14-day withdrawal right for online sales"],
  UK: ["Check which UK product marking applies", "Check UK VAT registration", "Prepare a UK GDPR privacy notice"],
  US: ["Check federal product rules, for example FCC rules for electronics", "Check sales tax duties state by state", "Check state privacy laws such as the one in California"],
  TR: ["Check KVKK duties for personal data", "Check e-commerce registration duties and consumer law", "Check import and conformity rules for the product"],
  GCC: ["Check the national conformity scheme for the product", "Check labelling language rules", "Check VAT registration"],
  OTHER: ["Check product safety, tax and privacy rules with a local adviser"],
};
export const legal: Department = {
  id: 8, slug: "legal", name: "Legal", role: "Legal Department",
  mission: "Tracks contracts and lists what a lawyer has to check before you commit.",
  responsibilities: ["Contract review assistance", "Legal document preparation", "Regulatory research", "Compliance checklists", "Legal risk identification", "Business policy review"],
  profile: "You support the legal department. You do not give legal advice. Identify issues, state which jurisdiction they belong to, and always say when a qualified lawyer must review.",
  keywords: ["legal", "hukuk", "contract", "sozlesme", "compliance", "uyum$", "regulat", "mevzuat", "licen", "lisans", "gdpr", "kvkk", "trademark", "patent", "lawsuit", "privacy", "international", "uluslararasi"],
  needs: ["product"],
  defaultObjective: "List the legal points to check and the contracts that need attention.",
  register: {
    title: "Contracts", entry: "contract", help: "Renewal and end dates drive the warnings.",
    fields: [
      { key: "name", label: "Contract", type: "text", required: true },
      { key: "party", label: "Other party", type: "text", required: true },
      { key: "value", label: "Yearly value", type: "money", min: 0 },
      { key: "ends", label: "Ends or renews", type: "date", required: true },
      { key: "auto_renew", label: "Renews by itself", type: "select", options: ["Yes", "No"], required: true },
      { key: "reviewed", label: "Reviewed by a lawyer", type: "select", options: ["Yes", "No"], required: true },
    ],
  },
  analyze(c, o) {
    const rs = c.records, m = (n: number) => money(n, c.company.currency);
    const soon = by(rs.filter((r) => str(r.ends) >= c.today && str(r.ends) <= addDays(c.today, 90)), "ends");
    const expired = rs.filter((r) => str(r.ends) && str(r.ends) < c.today && r.auto_renew !== "Yes"), un = rs.filter((r) => r.reviewed === "No");
    if (rs.length) {
      o.point("Contracts", rs.length, "count"); o.point("Ending within 90 days", soon.length, "count"); o.point("Not reviewed by a lawyer", un.length, "count");
      for (const r of soon) o.find(`"${str(r.name)}" with ${str(r.party)} ${r.auto_renew === "Yes" ? "renews by itself" : "ends"} on ${str(r.ends)}.`, "data");
      for (const r of expired) o.risk(`"${str(r.name)}" with ${str(r.party)} ended on ${str(r.ends)}.`, "high");
      if (un.length) o.risk(`${plural(un.length, "contract")} worth ${m(sum(un.map((r) => num(r.value))))} a year ${un.length === 1 ? "was" : "were"} never reviewed by a lawyer.`, "medium");
      if (soon.some((r) => r.auto_renew === "Yes")) o.rec(`Decide whether to keep ${list(soon.filter((r) => r.auto_renew === "Yes").map((r) => `"${str(r.name)}"`))} before the renewal date.`, "high");
    }
    if (isLaunch(c) || c.intent === "legal") {
      const markets = c.params.markets ?? [];
      if (!markets.length) o.ask("In which countries will you sell? The checklist depends on it.", "markets");
      const checks = [...new Set((markets.length ? markets : ["-"]).flatMap((x) => BLOC_CHECKS[blocOf(x)]))];
      o.point("Compliance points to check", checks.length + 3, "count");
      o.find(`The compliance checklist has ${checks.length + 3} points${markets.length ? ` for ${list(markets)}` : ""}. It is a starting list, not legal advice.`, "template", "Legal checklist template");
      o.step("Choose the company form and register it", "Search and register the trademark", ...checks, "Prepare terms of sale and supplier contracts");
      o.risk("Selling before product and tax rules are confirmed can lead to fines or a sales stop.", "medium");
    }
    o.rec("Have a qualified lawyer review contracts, filings and the compliance checklist before you act on them.", "high");
  },
};

export const operations: Department = {
  id: 9, slug: "operations", name: "Operations", role: "Chief Operating Officer",
  mission: "Finds the step that limits output and checks whether the company can deliver the plan.",
  responsibilities: ["Daily operations", "Workflow optimization", "Internal processes", "Operational efficiency", "Business continuity", "Resource planning"],
  profile: "You are the COO. Look for the bottleneck, single points of failure and hand-overs between teams. Give practical steps with an owner.",
  keywords: ["operation", "operasyon", "process", "surec", "workflow", "efficien", "verimli", "capacity", "kapasite", "production", "uretim", "productivity"],
  needs: ["hr", "procurement", "logistics", "quality", "it", "sales"],
  defaultObjective: "Check capacity, bottlenecks and the way work flows.",
  register: {
    title: "Processes", entry: "process", help: "Capacity against current load shows the bottleneck.",
    fields: [
      { key: "name", label: "Process", type: "text", required: true },
      { key: "owner", label: "Owner", type: "text" },
      { key: "capacity", label: "Capacity (units a month)", type: "number", required: true, min: 0 },
      { key: "load", label: "Current load (units a month)", type: "number", required: true, min: 0 },
      { key: "backup", label: "Someone can step in", type: "select", options: ["Yes", "No"], required: true },
    ],
  },
  analyze(c, o) {
    const rs = c.records.filter((r) => num(r.capacity) > 0), use = (r: Record<string, unknown>) => (num(r.load) / num(r.capacity)) * 100;
    const units = c.params.monthly_units ?? from(c, "sales", "monthly_units");
    if (rs.length) {
      const s = top(rs, use), b = s[0], spare = Math.min(...rs.map((r) => num(r.capacity) - num(r.load)));
      o.point("Processes", rs.length, "count"); o.point("Highest load", use(b), "percent"); o.point("Spare capacity of the whole chain", `${fmt(Math.max(0, spare))} units a month`, "text");
      o.series.push({ title: "Load by process", unit: "percent", points: s.map((r) => ({ label: str(r.name), value: Math.round(use(r)) })) });
      o.find(`${str(b.name)} is the bottleneck at ${pct(use(b), 0)} of capacity. The whole chain can take ${fmt(Math.max(0, spare))} more units a month.`);
      if (use(b) > 85) { o.risk(`${str(b.name)} runs at ${pct(use(b), 0)}. Small delays there hold up everything.`, use(b) > 95 ? "high" : "medium"); o.rec(`Add capacity to ${str(b.name).toLowerCase()} before anything else; improving other steps will not raise output.`, "high"); }
      const alone = rs.filter((r) => r.backup === "No");
      if (alone.length) { o.risk(`${list(alone.map((r) => str(r.name)))} ${alone.length === 1 ? "depends" : "depend"} on one person.`, "medium"); o.rec(`Train a stand-in for ${list(alone.map((r) => str(r.name).toLowerCase()))}.`, "medium"); }
      if (units && isLaunch(c)) {
        o.find(units <= spare ? `The planned ${fmt(units)} units a month fit into today's spare capacity.` : `The planned ${fmt(units)} units a month need ${fmt(units - Math.max(0, spare))} more than today's spare capacity.`);
        if (units > spare) o.risk("Current capacity cannot deliver the planned volume.", "high");
      }
    } else o.ask("Add your main processes with capacity and load so Operations can find the bottleneck.");
    const lead = from(c, "procurement", "lead_time_days");
    if (lead && isLaunch(c)) o.find(`Suppliers need ${fmt(lead)} days, so order at least that long before launch.`, "data", "Procurement report");
    if (isLaunch(c)) o.step("Map the path from order to delivery and name an owner for each step", "Run a pilot with a small order volume", "Write down what happens when a supplier or system fails");
  },
};

export const rnd: Department = {
  id: 10, slug: "rnd", name: "Research & Development", role: "Research Director",
  mission: "Scores ideas on demand, feasibility and effort so the strongest go first.",
  responsibilities: ["Market research", "Technical research", "Product innovation", "Product feasibility", "Technology evaluation", "Research documentation"],
  profile: "You are the research director. Separate what is known from what must be tested, and propose the cheapest test for the riskiest assumption.",
  keywords: ["research", "arastir", "r&d", "innovat", "inovasyon", "prototype", "prototip", "feasib", "fizibilite", "technology", "teknoloji", "invent", "experiment"],
  needs: [],
  defaultObjective: "Research the options and say which ones are feasible.",
  register: {
    title: "Research projects", entry: "project", help: "Score = 40% demand + 40% feasibility + 20% ease. All ratings 1–10.",
    fields: [
      { key: "name", label: "Idea or project", type: "text", required: true },
      { key: "demand", label: "Demand (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "feasibility", label: "Feasibility (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "ease", label: "Ease (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "evidence", label: "Evidence", type: "text", hint: "Interviews, tests, studies" },
      { key: "stage", label: "Stage", type: "select", options: ["Idea", "Research", "Prototype", "Ready"], required: true },
    ],
  },
  analyze(c, o) {
    const score = (r: Record<string, unknown>) => (num(r.demand) * 0.4 + num(r.feasibility) * 0.4 + num(r.ease) * 0.2) * 10;
    const rs = top(c.records, score);
    if (rs.length) {
      o.point("Projects", rs.length, "count"); o.point("Best score", `${fmt(score(rs[0]))} of 100`, "text"); o.point("Ready or in prototype", rs.filter((r) => ["Ready", "Prototype"].includes(str(r.stage))).length, "count");
      o.series.push({ title: "Score by project", unit: "count", points: rs.slice(0, 8).map((r) => ({ label: str(r.name), value: Math.round(score(r)) })) });
      o.find(`"${str(rs[0].name)}" scores highest with ${fmt(score(rs[0]))} of 100 (demand ${num(rs[0].demand)}, feasibility ${num(rs[0].feasibility)}, ease ${num(rs[0].ease)}).`);
      if (rs[1]) o.find(`Next is "${str(rs[1].name)}" with ${fmt(score(rs[1]))}.`);
      const thin = rs.filter((r) => !str(r.evidence)).slice(0, 5);
      if (thin.length) o.risk(`No evidence is recorded for ${list(thin.map((r) => `"${str(r.name)}"`), 3)}. The ratings are opinions until tested.`, "medium");
      o.rec(`Take "${str(rs[0].name)}" to the next stage (now: ${str(rs[0].stage).toLowerCase()}).`, "high");
    } else o.ask("Add product ideas to the research register so R&D can compare them.");
    if (isLaunch(c) || c.intent === "research") {
      if (!c.params.product && !rs.length) o.ask("What product or category is this about?", "product");
      o.find("Test the riskiest assumption first: interview 10 to 15 target customers, then measure demand with a landing page or pre-order before paying for tooling or stock.", "template", "R&D research template");
      o.step("Interview 10 to 15 target customers", "Build or source a sample and test it", "Decide to continue, change or stop based on the results");
      o.notes.push("No live web research was done. Market facts come only from your registers and documents.");
    }
  },
};
