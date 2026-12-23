import type { Department } from "../types.ts";
import { blocOf } from "../parse.ts";
import { addDays, avg, by, days, fmt, from, group, isLaunch, list, money, months, num, pct, planCost, plural, str, sum, top } from "../util.ts";

const blocList = (m: string[] = []) => [...new Set(m.map(blocOf))];

export const logistics: Department = {
  id: 16, slug: "logistics", name: "Logistics", role: "Logistics Director",
  mission: "Watches stock and delivery, and says when to reorder.",
  responsibilities: ["Supply chain planning", "Delivery management", "Inventory coordination", "Transportation planning", "Distribution optimization"],
  profile: "You are the logistics director. Think in lead times, safety stock and cost per delivered unit. Mention customs when goods cross borders.",
  keywords: ["logistic", "lojistik", "shipping", "kargo", "deliver", "teslimat", "inventory", "stok", "stock", "warehouse", "depo", "transport", "nakliye", "supply chain", "customs", "gumruk", "export", "ihracat", "import$", "ithalat"],
  needs: ["procurement"],
  defaultObjective: "Check stock, delivery cost and how goods reach the customer.",
  register: {
    title: "Stock and delivery", entry: "item", help: "Reorder point = daily sales × lead time + safety stock.",
    fields: [
      { key: "item", label: "Item", type: "text", required: true },
      { key: "stock", label: "In stock", type: "number", required: true, min: 0 },
      { key: "daily_sales", label: "Sold a day", type: "number", required: true, min: 0 },
      { key: "lead_days", label: "Resupply time (days)", type: "number", required: true, min: 0 },
      { key: "safety", label: "Safety stock", type: "number", min: 0 },
      { key: "ship_cost", label: "Delivery cost per unit", type: "money", min: 0 },
      { key: "on_time", label: "Delivered on time (%)", type: "percent", min: 0, max: 100 },
    ],
  },
  analyze(c, o) {
    const rs = c.records;
    if (rs.length) {
      const cover = (r: Record<string, unknown>) => (num(r.daily_sales) ? num(r.stock) / num(r.daily_sales) : Infinity);
      const reorder = rs.filter((r) => num(r.stock) <= num(r.daily_sales) * num(r.lead_days) + num(r.safety));
      const slow = rs.filter((r) => cover(r) > 180), ship = rs.filter((r) => num(r.ship_cost) > 0), ot = rs.filter((r) => num(r.on_time) > 0);
      o.point("Items", rs.length, "count"); o.point("Below reorder point", reorder.length, "count");
      if (ot.length) o.point("Delivered on time", avg(ot.map((r) => num(r.on_time))), "percent");
      o.series.push({ title: "Days of stock left", unit: "days", points: rs.filter((r) => cover(r) < 1e6).map((r) => ({ label: str(r.item), value: Math.round(cover(r)) })) });
      for (const r of reorder) {
        const late = cover(r) < num(r.lead_days);
        o.find(`${str(r.item)} has ${fmt(cover(r))} days of stock left and resupply takes ${fmt(num(r.lead_days))} days.`);
        if (late) o.risk(`${str(r.item)} will run out about ${fmt(num(r.lead_days) - cover(r))} days before new stock arrives.`, "high");
      }
      if (reorder.length) o.rec(`Reorder ${list(reorder.map((r) => str(r.item)))} now. Purchasing needs approval.`, "high");
      if (slow.length) o.rec(`Sell down ${list(slow.map((r) => str(r.item)))}; there is stock for more than six months.`, "medium");
      if (ot.length && avg(ot.map((r) => num(r.on_time))) < 90) o.risk(`Only ${pct(avg(ot.map((r) => num(r.on_time))), 0)} of deliveries arrive on time.`, "medium");
      if (ship.length) { const a = avg(ship.map((r) => num(r.ship_cost))); o.fig("shipping_per_unit", "Delivery cost per unit", a); o.point("Average delivery cost", a, "money"); }
    } else o.ask("Add stock items with daily sales and lead time so Logistics can set reorder points.");
    if (isLaunch(c)) {
      const lead = from(c, "procurement", "lead_time_days");
      if (lead) o.find(`The first order takes ${fmt(lead)} days. Add time for customs and quality checks before the launch date.`, "data", "Procurement report");
      if ((c.params.markets?.length ?? 0) > 0) o.find(`Plan delivery to ${list(c.params.markets!)} with one fulfilment partner first, then open local stock where volume justifies it.`, "template", "Logistics launch template");
      if (blocList(c.params.markets).length > 1) o.risk("Goods will cross customs borders. Duties and delays are not in the cost per unit yet.", "medium");
      o.step("Get quotes from two fulfilment partners", "Clarify duties and who pays them", "Test one delivery to each market");
    }
  },
};

export const quality: Department = {
  id: 17, slug: "quality", name: "Quality Assurance", role: "Quality Director",
  mission: "Counts defects, finds the causes that matter and defines the tests.",
  responsibilities: ["Quality standards", "Product testing plans", "Process audits", "Error identification", "Quality documentation", "Performance verification"],
  profile: "You are the quality director. Work with defect rates and causes. Define a pass/fail criterion for every test you propose.",
  keywords: ["quality", "kalite", "defect", "hata", "kusur", "test plan", "testing", "inspection", "audit", "denetim", "iso 9001", "standard"],
  needs: ["product", "procurement"],
  defaultObjective: "Check quality results and define the tests needed.",
  register: {
    title: "Inspections", entry: "inspection", help: "Defect rate is calculated per product and per cause.",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "product", label: "Product", type: "text", required: true },
      { key: "checked", label: "Units checked", type: "number", required: true, min: 1 },
      { key: "defects", label: "Defects", type: "number", required: true, min: 0 },
      { key: "cause", label: "Main cause", type: "text" },
    ],
  },
  analyze(c, o) {
    const rs = c.records.filter((r) => num(r.checked) > 0);
    if (rs.length) {
      const checked = sum(rs.map((r) => num(r.checked))), bad = sum(rs.map((r) => num(r.defects))), rate = (bad / checked) * 100;
      o.point("Units checked", checked, "count"); o.point("Defect rate", rate, "percent");
      const causes = Object.entries(group(rs.filter((r) => num(r.defects) > 0), "cause")).map(([label, v]) => ({ label, value: sum(v.map((r) => num(r.defects))) })).sort((a, b) => b.value - a.value);
      const prods = Object.entries(group(rs, "product")).map(([label, v]) => ({ label, value: (sum(v.map((r) => num(r.defects))) / sum(v.map((r) => num(r.checked)))) * 100 })).sort((a, b) => b.value - a.value);
      o.series.push({ title: "Defects by cause", unit: "count", points: causes.slice(0, 8) }, { title: "Defect rate by product", unit: "percent", points: prods.map((p) => ({ ...p, value: Math.round(p.value * 10) / 10 })) });
      o.find(`${fmt(bad)} of ${fmt(checked)} units had a defect, a rate of ${pct(rate)}.`);
      if (causes.length) { o.find(`${causes[0].label} causes ${pct((causes[0].value / bad) * 100, 0)} of all defects.`); o.rec(`Fix ${causes[0].label.toLowerCase()} first; it removes more defects than any other cause.`, "high"); }
      if (rate > 2) o.risk(`The defect rate of ${pct(rate)} is above the 2% planning limit.`, rate > 5 ? "high" : "medium");
      const cost = planCost(c);
      if (isLaunch(c) && cost) { o.fig("returns_cost_per_unit", "Expected returns per unit", (rate / 100) * cost); o.find(`At this rate returns cost about ${money((rate / 100) * cost, c.company.currency)} for every unit sold.`); }
    } else o.ask("Add inspection results so Quality can calculate a defect rate.");
    if (isLaunch(c) || c.intent === "quality") {
      o.find("Test samples before the first order, check a random sample from every delivery, and stop the line when defects pass the agreed limit.", "template", "Quality test template");
      o.step("Write pass and fail criteria for the product", "Test samples from the chosen supplier", "Check the first delivery before it is sold");
    }
  },
};

export const pr: Department = {
  id: 18, slug: "pr", name: "Public Relations", role: "Communications Director",
  mission: "Follows what is said about the company and prepares statements for approval.",
  responsibilities: ["Public communication", "Press releases", "Media relations", "Brand reputation", "Crisis communication", "Corporate announcements"],
  profile: "You are the communications director. Write plainly, claim only what can be proven, and flag every quote or number that needs confirmation before publishing.",
  keywords: ["press", "basin", "public relations", "halkla iliskiler", "media relations", "medya iliskileri", "announce", "duyuru", "reputation", "itibar", "crisis", "kriz", "journalist"],
  needs: ["marketing", "legal", "support", "product"],
  defaultObjective: "Prepare communication and protect the company's reputation.",
  register: {
    title: "Media mentions", entry: "mention", help: "Tone and reach show how the company is seen.",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "outlet", label: "Outlet", type: "text", required: true },
      { key: "headline", label: "Headline", type: "text", required: true },
      { key: "tone", label: "Tone", type: "select", options: ["Positive", "Neutral", "Negative"], required: true },
      { key: "reach", label: "Reach", type: "number", min: 0 },
      { key: "answered", label: "Answered", type: "select", options: ["Yes", "No", "Not needed"], required: true },
    ],
  },
  analyze(c, o) {
    const rs = c.records;
    if (rs.length) {
      const n = (t: string) => rs.filter((r) => r.tone === t), neg = n("Negative"), open = neg.filter((r) => r.answered === "No");
      o.point("Mentions", rs.length, "count"); o.point("Positive", n("Positive").length, "count"); o.point("Negative", neg.length, "count"); o.point("Reach", sum(rs.map((r) => num(r.reach))), "count");
      o.series.push({ title: "Mentions by tone", unit: "count", points: ["Positive", "Neutral", "Negative"].map((t) => ({ label: t, value: n(t).length })) });
      o.find(`${n("Positive").length} of ${rs.length} mentions were positive and ${neg.length} negative.`, "data");
      if (open.length) { const w = top(open, (r) => num(r.reach))[0]; o.risk(`${str(w.outlet)} published "${str(w.headline)}" and no answer was given.`, "high"); o.rec(`Prepare an answer to ${str(w.outlet)}. It goes out only after approval.`, "high"); }
    }
    if (isLaunch(c) || c.intent === "pr") {
      const where = c.params.markets?.length ? ` in ${list(c.params.markets)}` : "";
      o.find(`Draft announcement: "${c.company.name} is preparing ${c.params.product ? `a new ${c.params.product} line` : "a new offer"}${where}. [Quote from management, to be confirmed.] [Launch date, to be confirmed.]"`, "template", "Press release template");
      o.step("Confirm the quote and the launch date", "List ten journalists who cover this field", "Publish the announcement after approval");
      o.rec("Do not publish claims about performance or savings until Quality or Legal has confirmed them.", "medium");
    } else if (!rs.length) o.ask("Add media mentions so PR can judge the company's reputation.");
  },
};

export const strategy: Department = {
  id: 19, slug: "strategy", name: "Strategy", role: "Chief Strategy Officer",
  mission: "Compares the company with its competitors and picks where to play.",
  responsibilities: ["Long-term strategy", "Competitor research", "Business expansion", "Market opportunities", "Business model analysis", "Strategic planning"],
  profile: "You are the chief strategy officer. Make a choice and say what the company will not do. Name the competitor move that would hurt most.",
  keywords: ["strateg", "strateji", "competit", "rakip", "rekabet", "expan", "buyume", "genisle", "growth", "market research", "pazar arastir", "business model", "is modeli", "business plan", "is plani", "opportunit", "firsat", "vision"],
  needs: [],
  defaultObjective: "Compare us with competitors and recommend a direction.",
  register: {
    title: "Competitors", entry: "competitor", help: "Rate competitors 1–10. Average price feeds the pricing plan.",
    fields: [
      { key: "name", label: "Competitor", type: "text", required: true },
      { key: "market", label: "Market", type: "text", required: true },
      { key: "price", label: "Typical price", type: "money", min: 0 },
      { key: "quality", label: "Quality (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "service", label: "Service (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "reach", label: "Reach (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "weakness", label: "Main weakness", type: "text" },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records;
    if (rs.length) {
      const p = rs.filter((r) => num(r.price) > 0), dims: [string, string][] = [["quality", "quality"], ["service", "service"], ["reach", "reach"]];
      const strength = (r: Record<string, unknown>) => avg(dims.map(([k]) => num(r[k])));
      o.point("Competitors", rs.length, "count");
      if (p.length) {
        const a = avg(p.map((r) => num(r.price))), lo = Math.min(...p.map((r) => num(r.price))), hi = Math.max(...p.map((r) => num(r.price)));
        o.fig("competitor_price", "Average competitor price", a); o.point("Average competitor price", a, "money"); o.point("Price range", `${m(lo)} to ${m(hi)}`, "text");
        o.find(`Competitors charge ${m(lo)} to ${m(hi)}, ${m(a)} on average.`);
      }
      const s = top(rs, strength), weak = dims.map(([k, l]) => ({ l, v: avg(rs.map((r) => num(r[k]))) })).sort((a, b) => a.v - b.v)[0];
      o.series.push({ title: "Competitor strength (1–10)", unit: "count", points: s.slice(0, 8).map((r) => ({ label: str(r.name), value: Math.round(strength(r) * 10) / 10 })) });
      o.find(`${str(s[0].name)} is the strongest competitor (${fmt(strength(s[0]), 1)} of 10).${str(s[0].weakness) ? ` Its weakness: ${str(s[0].weakness)}.` : ""}`);
      o.find(`Competitors are weakest in ${weak.l}, with ${fmt(weak.v, 1)} of 10 on average. That is the clearest opening.`);
      o.rec(`Compete on ${weak.l} rather than on price.`, "high");
      o.risk(`${str(s[0].name)} could answer with lower prices or more advertising.`, "medium");
    } else o.ask("Add three to five competitors with price and ratings so Strategy can compare.");
    if (isLaunch(c)) {
      const mk = c.params.markets ?? [];
      if (!mk.length) o.ask("Which countries do you want to enter first?", "markets");
      else if (mk.length > 1) { o.rec(`Enter ${mk[0]} first and prepare ${list(mk.slice(1))} once the first market repeats orders.`, "medium"); }
      o.find("Enter with one product, one customer group and one market. Widen only after customers buy a second time.", "template", "Strategy entry template");
      o.step("Choose the first market and customer group", "Write down what the company will not do in year one");
    }
  },
};

export const pm: Department = {
  id: 20, slug: "pm", name: "Project Management", role: "Project Management Director",
  mission: "Orders the work, finds the critical path and watches the dates.",
  responsibilities: ["Project creation", "Task distribution", "Deadline management", "Task dependencies", "Progress monitoring", "Project reporting"],
  profile: "You are the project management director. Sequence the work, name the critical path and the first milestone that would show the plan is slipping.",
  keywords: ["project", "proje", "timeline", "takvim", "deadline", "milestone", "schedule", "plan$", "planla", "coordinate", "koordin", "roadmap", "yol haritasi"],
  needs: ["strategy", "rnd", "data", "accounting", "security", "support", "product", "procurement", "legal", "hr", "it", "marketing", "sales", "pr", "logistics", "quality", "operations", "finance"],
  defaultObjective: "Turn the departments' work into one schedule.",
  register: {
    title: "Milestones", entry: "milestone", help: "Dates and progress for the projects you run.",
    fields: [
      { key: "name", label: "Milestone", type: "text", required: true },
      { key: "project", label: "Project", type: "text", required: true },
      { key: "due", label: "Due", type: "date", required: true },
      { key: "progress", label: "Progress (%)", type: "percent", required: true, min: 0, max: 100 },
      { key: "owner", label: "Owner", type: "text" },
    ],
  },
  analyze(c, o) {
    const rs = c.records, open = rs.filter((r) => num(r.progress) < 100), late = open.filter((r) => str(r.due) < c.today);
    if (rs.length) {
      o.point("Milestones", rs.length, "count"); o.point("Finished", rs.length - open.length, "count"); o.point("Late", late.length, "count"); o.point("Average progress", avg(rs.map((r) => num(r.progress))), "percent");
      o.series.push({ title: "Progress", unit: "percent", points: by(rs, "due").slice(0, 10).map((r) => ({ label: str(r.name), value: num(r.progress) })) });
      for (const r of late.slice(0, 3)) o.risk(`"${str(r.name)}" (${str(r.project)}) was due ${fmt(days(str(r.due), c.today))} days ago and is ${pct(num(r.progress), 0)} done.`, "high");
      const next = by(open.filter((r) => str(r.due) >= c.today), "due")[0];
      if (next) o.find(`The next milestone is "${str(next.name)}" on ${str(next.due)}, ${pct(num(next.progress), 0)} done.`, "data");
    }
    const reps = Object.values(c.reports);
    if (!reps.length) { if (!rs.length) o.ask("Add milestones so Project Management can follow them."); return; }
    const all = sum(reps.map((r) => r.steps.length));
    o.point("Implementation steps collected", all, "count");
    if (isLaunch(c)) {
      const total = months(c) * 30, lead = from(c, "procurement", "lead_time_days") ?? 45;
      if (!c.params.timeline_months) o.ask("In how many months should this be done? The schedule assumes 12.", "timeline_months");
      const phases: [string, number][] = [["Validate: research, legal checks, supplier samples", 0.25], ["Prepare: product, first order, store, campaign", 0.35], ["Launch in the first market", 0.15], ["Stabilise and prepare the next market", 0.25]];
      let d = 0;
      for (const [name, share] of phases) { const end = d + Math.round(total * share); o.step(`${addDays(c.today, d)} to ${addDays(c.today, end)}: ${name}`); d = end; }
      o.find(`The schedule has four phases over ${plural(months(c), "month")}, ending ${addDays(c.today, d)}.`, c.params.timeline_months ? "calculation" : "assumption");
      const prep = Math.round(total * 0.35);
      if (lead > prep) o.risk(`Suppliers need ${fmt(lead)} days but the preparation phase has ${fmt(prep)}. The launch date is not realistic.`, "high");
      else o.find(`The critical path runs through the first order: ${fmt(lead)} of the ${fmt(prep)} preparation days${from(c, "procurement", "lead_time_days") ? "" : " (lead time assumed)"}.`);
      o.point("Planned duration", `${months(c)} months`, "text");
    } else if (all) {
      o.find(`${plural(reps.length, "department")} proposed ${plural(all, "step")}.`);
      o.rec("Give every accepted step an owner and a date in the milestone list.", "medium");
    }
    const lowConf = Object.entries(c.reports).filter(([, r]) => r.confidence < 40);
    if (lowConf.length) o.risk(`${plural(lowConf.length, "department")} reported with low confidence because data is missing.`, "medium");
  },
};
