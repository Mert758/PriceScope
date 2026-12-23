import type { Department } from "../types.ts";
import { avg, by, fmt, from, group, isLaunch, list, money, num, pct, plural, str, sum, top, trend } from "../util.ts";
import { sectorOf } from "../parse.ts";

export const product: Department = {
  id: 11, slug: "product", name: "Product Management", role: "Product Director",
  mission: "Decides what to build next, using reach, impact, confidence and effort.",
  responsibilities: ["Product roadmaps", "Feature prioritization", "Product specifications", "Product lifecycle", "User experience planning", "Product performance"],
  profile: "You are the product director. Start from the customer's problem. Say what to leave out of the first version and how success is measured.",
  keywords: ["product$", "products$", "urun", "feature", "ozellik", "roadmap", "yol haritasi", "mvp$", "user experience", "ux$", "backlog"],
  needs: ["rnd", "strategy", "support"],
  defaultObjective: "Define the product and decide what comes first.",
  register: {
    title: "Backlog", entry: "item", help: "RICE = reach × impact × confidence ÷ effort.",
    fields: [
      { key: "name", label: "Feature or product", type: "text", required: true },
      { key: "reach", label: "Customers reached a month", type: "number", required: true, min: 0 },
      { key: "impact", label: "Impact (1–3)", type: "number", required: true, min: 0, max: 3 },
      { key: "confidence", label: "Confidence (%)", type: "percent", required: true, min: 0, max: 100 },
      { key: "effort", label: "Effort (person-months)", type: "number", required: true, min: 0.1 },
      { key: "status", label: "Status", type: "select", options: ["Idea", "Planned", "Building", "Shipped"], required: true },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency);
    const rice = (r: Record<string, unknown>) => (num(r.reach) * num(r.impact) * num(r.confidence)) / 100 / Math.max(0.1, num(r.effort));
    const rs = top(c.records.filter((r) => r.status !== "Shipped"), rice);
    if (rs.length) {
      o.point("Open items", rs.length, "count"); o.point("Effort in the backlog", `${fmt(sum(rs.map((r) => num(r.effort))), 1)} person-months`, "text");
      o.point("Being built", rs.filter((r) => r.status === "Building").length, "count");
      o.series.push({ title: "RICE score", unit: "count", points: rs.slice(0, 8).map((r) => ({ label: str(r.name), value: Math.round(rice(r)) })) });
      o.find(`Build in this order: ${list(rs.map((r) => str(r.name)), 3)}. The order comes from reach, impact, confidence and effort.`);
      o.rec(`Start with ${str(rs[0].name)} (score ${fmt(rice(rs[0]))}, ${fmt(num(rs[0].effort), 1)} person-months).`, "high");
      const building = rs.filter((r) => r.status === "Building" && rs.indexOf(r) > 2);
      if (building.length) o.risk(`${list(building.map((r) => str(r.name)))} ${building.length === 1 ? "is" : "are"} being built but ${building.length === 1 ? "does" : "do"} not rank in the top three.`, "medium");
    } else o.ask("Add features or product ideas to the backlog so they can be ranked.");
    if (isLaunch(c)) {
      const comp = from(c, "strategy", "competitor_price");
      if (c.params.unit_price) { o.fig("unit_price", "Selling price", c.params.unit_price); o.find(`The plan uses the selling price of ${m(c.params.unit_price)} you gave.`, "data", "Command"); if (comp) o.find(`That is ${pct(Math.abs((c.params.unit_price / comp - 1) * 100), 0)} ${c.params.unit_price >= comp ? "above" : "below"} the average competitor price of ${m(comp)}.`); }
      else if (comp) { o.fig("unit_price", "Selling price", comp); o.find(`No price was given, so the plan uses the average competitor price of ${m(comp)}.`, "assumption", "Strategy report"); o.ask("Confirm the selling price per unit.", "unit_price"); }
      else o.ask("At what price will one unit sell?", "unit_price");
      const best = c.reports.rnd?.findings[0];
      if (best?.basis === "calculation") o.find(`R&D's ranking sets the first product: ${best.text}`, "data", "Research & Development report");
      o.find("Keep the first version to the one problem customers pay to solve, plus what is needed to sell and support it. Move the rest to version two.", "template", "Product launch template");
      o.step("Write a one-page specification for the first version", "Agree what is not in version one", "Set the success measure for the first 90 days");
    }
  },
};

export const it: Department = {
  id: 12, slug: "it", name: "IT Department", role: "Chief Technology Officer",
  mission: "Keeps the list of systems, what they cost and how reliable they are.",
  responsibilities: ["Technical architecture", "Software infrastructure", "System maintenance", "Technical documentation", "Software development planning", "IT resource management"],
  profile: "You are the CTO. Prefer simple, proven technology. Mention cost of ownership, backup and who maintains it.",
  keywords: ["software", "yazilim", "infrastructure", "altyapi", "server", "sunucu", "website", "web site", "app$", "uygulama", "e-commerce", "e-ticaret", "database", "cloud", "bulut", "erp$", "system integration", "it department"],
  needs: ["security", "product"],
  defaultObjective: "Review the systems involved and plan the technical work.",
  register: {
    title: "Systems", entry: "system", help: "Every tool and server the company pays for or depends on.",
    fields: [
      { key: "name", label: "System", type: "text", required: true },
      { key: "monthly_cost", label: "Monthly cost", type: "money", required: true, min: 0 },
      { key: "seats", label: "Paid seats", type: "number", min: 0 },
      { key: "used", label: "Seats in use", type: "number", min: 0 },
      { key: "uptime", label: "Uptime last 30 days (%)", type: "percent", min: 0, max: 100 },
      { key: "backup", label: "Backed up", type: "select", options: ["Yes", "No"], required: true },
      { key: "critical", label: "Business critical", type: "select", options: ["Yes", "No"], required: true },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records;
    if (rs.length) {
      const cost = sum(rs.map((r) => num(r.monthly_cost)));
      const idle = rs.map((r) => ({ r, v: num(r.seats) > num(r.used) ? num(r.monthly_cost) * (1 - num(r.used) / num(r.seats)) : 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
      const up = rs.filter((r) => num(r.uptime) > 0);
      o.point("Systems", rs.length, "count"); o.point("Monthly cost", cost, "money"); if (up.length) o.point("Average uptime", avg(up.map((r) => num(r.uptime))), "percent");
      o.series.push({ title: "Monthly cost by system", unit: "money", points: top(rs, (r) => num(r.monthly_cost)).slice(0, 8).map((r) => ({ label: str(r.name), value: num(r.monthly_cost) })) });
      o.find(`${plural(rs.length, "system")} cost ${m(cost)} a month.`, "data");
      if (idle.length) {
        const s = sum(idle.map((x) => x.v)); o.fig("savings", "Unused software seats", s); o.point("Paid but unused seats", s, "money");
        o.find(`Unused seats cost ${m(s)} a month, most of it in ${str(idle[0].r.name)}.`); o.rec(`Reduce the seats in ${list(idle.map((x) => str(x.r.name)), 3)} at the next renewal.`, "high");
      }
      const nb = rs.filter((r) => r.backup === "No" && r.critical === "Yes");
      if (nb.length) { o.risk(`${list(nb.map((r) => str(r.name)))} ${nb.length === 1 ? "is" : "are"} business critical and not backed up.`, "high"); o.rec(`Set up and test a backup for ${list(nb.map((r) => str(r.name)))}.`, "high"); }
      const down = up.filter((r) => r.critical === "Yes" && num(r.uptime) < 99.5);
      for (const r of down) o.risk(`${str(r.name)} was available ${pct(num(r.uptime), 2)} of the last 30 days, about ${fmt(((100 - num(r.uptime)) / 100) * 720, 1)} hours down.`, "medium");
    } else o.ask("List your systems and their monthly cost so IT can review them.");
    if (isLaunch(c)) {
      o.find("A launch needs a store or website, payments, order handling, analytics and a shared inbox. Buy these as services first; build only what makes the product different.", "template", "IT launch template");
      o.step("Choose the store platform and payment provider", "Set up analytics before the first visitor", "Load-test the order path", "Ask for approval before changing production");
    }
  },
};

export const security: Department = {
  id: 13, slug: "security", name: "Cybersecurity", role: "Security Director",
  mission: "Ranks security risks by likelihood and impact and follows them until they are closed.",
  responsibilities: ["Security risk assessments", "Access control", "Vulnerability management", "Security policies", "Incident response planning", "Security monitoring"],
  profile: "You are the security director. Rank by real-world likelihood and impact. Give defensive measures only, the simplest effective one first.",
  keywords: ["security", "guvenlik", "cyber", "siber", "breach", "hack", "vulnerab", "password", "sifre", "phishing", "incident", "encrypt"],
  needs: [],
  defaultObjective: "Assess security risks and what to fix first.",
  register: {
    title: "Risk register", entry: "risk", help: "Score = likelihood × impact. 15 and above is high.",
    fields: [
      { key: "name", label: "Risk", type: "text", required: true },
      { key: "asset", label: "Affected system", type: "text" },
      { key: "likelihood", label: "Likelihood (1–5)", type: "number", required: true, min: 1, max: 5 },
      { key: "impact", label: "Impact (1–5)", type: "number", required: true, min: 1, max: 5 },
      { key: "measure", label: "Planned measure", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Open", "In progress", "Closed"], required: true },
      { key: "due", label: "Due", type: "date" },
    ],
  },
  analyze(c, o) {
    const score = (r: Record<string, unknown>) => num(r.likelihood) * num(r.impact), open = top(c.records.filter((r) => r.status !== "Closed"), score);
    if (c.records.length) {
      const high = open.filter((r) => score(r) >= 15), late = open.filter((r) => str(r.due) && str(r.due) < c.today), none = open.filter((r) => !str(r.measure));
      o.point("Open risks", open.length, "count"); o.point("High risks", high.length, "count"); o.point("Closed", c.records.length - open.length, "count"); o.point("Past due", late.length, "count");
      o.series.push({ title: "Open risks by score", unit: "count", points: open.slice(0, 8).map((r) => ({ label: str(r.name), value: score(r) })) });
      if (open.length) {
        o.find(`The highest open risk is "${str(open[0].name)}"${str(open[0].asset) ? ` on ${str(open[0].asset)}` : ""} with ${score(open[0])} of 25.`);
        o.rec(str(open[0].measure) ? `Finish "${str(open[0].measure)}" to reduce the highest risk.` : `Define a measure for "${str(open[0].name)}".`, "high");
      } else o.find("Every recorded risk is closed.", "data");
      for (const r of high) o.risk(`${str(r.name)} (score ${score(r)} of 25).`, "high");
      if (late.length) o.risk(`${plural(late.length, "security measure")} ${late.length === 1 ? "is" : "are"} past the due date.`, "medium");
      if (none.length) o.rec(`Write a measure for ${plural(none.length, "open risk")} without one.`, "medium");
    } else o.ask("Add known security risks so they can be ranked.");
    if (isLaunch(c) || c.intent === "security") {
      o.find("Start with the basics: two-step sign-in for every account, least-privilege access, tested backups, automatic updates and a named contact for incidents.", "template", "Security baseline template");
      o.step("Turn on two-step sign-in for every account", "Review who has admin access", "Test restoring a backup", "Write a one-page incident plan");
    }
  },
};

export const data: Department = {
  id: 14, slug: "data", name: "Data Analytics", role: "Chief Data Officer",
  mission: "Follows the measures that matter against their targets and spots trends and outliers.",
  responsibilities: ["Business intelligence", "Statistical analysis", "Data processing", "Performance metrics", "Trend identification", "Data visualization"],
  profile: "You are the chief data officer. State the sample size and how sure the pattern is. Correlation is not cause.",
  keywords: ["data$", "veri$", "verileri", "verisi", "analytic", "analitik", "analyze", "analyse", "analiz", "statistic", "istatistik", "kpi", "metric", "trend", "dashboard", "forecast", "tahmin"],
  needs: [],
  defaultObjective: "Find trends and outliers in the measures we track.",
  register: {
    title: "Measurements", entry: "measurement", help: "One value per measure and month. Trends need at least three months.",
    fields: [
      { key: "metric", label: "Measure", type: "text", required: true },
      { key: "month", label: "Month", type: "month", required: true },
      { key: "value", label: "Value", type: "number", required: true },
      { key: "target", label: "Target", type: "number" },
      { key: "better", label: "Better when", type: "select", options: ["Higher", "Lower"], required: true },
    ],
  },
  analyze(c, o) {
    const g = Object.entries(group(c.records, "metric"));
    if (!g.length) { o.ask("Add monthly values for your key measures so Data Analytics can find trends."); return; }
    o.point("Measures tracked", g.length, "count"); o.point("Data points", c.records.length, "count");
    let missed = 0;
    for (const [name, rows] of g) {
      const r = by(rows, "month"), y = r.map((x) => num(x.value)), last = r[r.length - 1], higher = last.better !== "Lower", t = trend(y);
      o.series.push({ title: name, unit: "count", points: r.slice(-12).map((x) => ({ label: str(x.month), value: num(x.value) })) });
      if (t && avg(y)) {
        const rel = (t.slope / Math.abs(avg(y))) * 100, good = t.slope > 0 === higher;
        if (Math.abs(rel) >= 1 && t.r2 >= 0.5) {
          o.find(`${name} is ${t.slope > 0 ? "rising" : "falling"} by ${pct(Math.abs(rel))} a month over ${y.length} months (R² ${fmt(t.r2, 2)}). That is ${good ? "good" : "bad"}.`);
          if (!good) o.risk(`${name} is moving the wrong way.`, Math.abs(rel) > 5 ? "high" : "medium");
        } else o.find(`${name} shows no clear trend over ${y.length} months.`);
      }
      if (num(last.target)) {
        const ok = higher ? num(last.value) >= num(last.target) : num(last.value) <= num(last.target);
        if (!ok) { missed++; o.rec(`Find out why ${name.toLowerCase()} missed its target in ${str(last.month)}: ${fmt(num(last.value), 2)} against ${fmt(num(last.target), 2)}.`, "medium"); }
      }
      const sd = Math.sqrt(avg(y.map((v) => (v - avg(y)) ** 2))), out = r.find((x) => sd > 0 && y.length >= 6 && Math.abs(num(x.value) - avg(y)) > 2 * sd);
      if (out) o.find(`${name} had an unusual value in ${str(out.month)}: ${fmt(num(out.value), 2)}.`);
    }
    o.point("Targets missed in the latest month", missed, "count");
  },
};

export const procurement: Department = {
  id: 15, slug: "procurement", name: "Procurement", role: "Procurement Director",
  mission: "Compares suppliers on price, quality, speed and reliability.",
  responsibilities: ["Supplier research", "Supplier comparison", "Purchase planning", "Cost analysis", "Procurement recommendations", "Supplier performance evaluation"],
  profile: "You are the procurement director. Compare total cost, not only price. Watch for single-supplier dependence. Buying needs human approval.",
  keywords: ["supplier", "tedarik", "procure", "satin al", "purchase", "vendor", "sourcing", "wholesale", "toptan", "raw material", "hammadde", "manufactur", "imalat"],
  needs: ["product"],
  defaultObjective: "Compare suppliers and recommend where to buy.",
  register: {
    title: "Suppliers", entry: "supplier", help: "Score = 40% price + 30% quality + 15% speed + 15% on-time delivery, compared within the same item.",
    fields: [
      { key: "name", label: "Supplier", type: "text", required: true },
      { key: "item", label: "Item", type: "text", required: true },
      { key: "unit_cost", label: "Unit cost", type: "money", required: true, min: 0 },
      { key: "min_order", label: "Minimum order (units)", type: "number", min: 0 },
      { key: "lead_days", label: "Lead time (days)", type: "number", required: true, min: 0 },
      { key: "quality", label: "Quality (1–10)", type: "number", required: true, min: 1, max: 10 },
      { key: "on_time", label: "On time (%)", type: "percent", min: 0, max: 100 },
      { key: "monthly_units", label: "Units bought a month", type: "number", min: 0 },
    ],
  },
  analyze(c, o) {
    const m = (n: number) => money(n, c.company.currency), rs = c.records.filter((r) => num(r.unit_cost) > 0);
    if (!rs.length) { o.ask(isLaunch(c) ? "What does one unit cost to buy or make? Add at least two supplier quotes." : "Add suppliers with unit cost and lead time so they can be compared.", isLaunch(c) ? "unit_cost" : undefined); if (isLaunch(c)) o.step("Ask three suppliers for a quote on the same specification", "Order samples before the first volume order"); return; }
    const items = Object.entries(group(rs, "item"));
    const score = (r: Record<string, unknown>, all: typeof rs) => {
      const p = Math.min(...all.map((x) => num(x.unit_cost))), l = Math.min(...all.map((x) => Math.max(1, num(x.lead_days))));
      return 40 * (p / num(r.unit_cost)) + 3 * num(r.quality) + 15 * (l / Math.max(1, num(r.lead_days))) + 0.15 * num(r.on_time);
    };
    o.point("Suppliers", new Set(rs.map((r) => str(r.name))).size, "count"); o.point("Items", items.length, "count");
    let savings = 0;
    // The first item that matches what the command is about, else the one bought most.
    const sector = sectorOf(`${c.command} ${c.params.product ?? ""}`);
    const words = c.command.toLowerCase();
    const main = items.find(([i]) => words.includes(i.toLowerCase())) ?? items.find(([i]) => sector && sectorOf(i)?.key === sector.key) ?? [...items].sort((a, b) => sum(b[1].map((r) => num(r.monthly_units))) - sum(a[1].map((r) => num(r.monthly_units))))[0];
    for (const [item, all] of items) {
      const ranked = top(all, (r) => score(r, all)), best = ranked[0];
      if (all.length > 1) {
        if (item === main[0]) o.series.push({ title: `Supplier score: ${item}`, unit: "count", points: ranked.map((r) => ({ label: str(r.name), value: Math.round(score(r, all)) })) });
        o.find(`For ${item}, ${str(best.name)} scores best (${fmt(score(best, all))} of 100): ${m(num(best.unit_cost))} a unit, ${fmt(num(best.lead_days))} days, quality ${fmt(num(best.quality), 1)}.`);
        for (const r of all) if (r !== best && num(r.unit_cost) > num(best.unit_cost)) savings += num(r.monthly_units) * (num(r.unit_cost) - num(best.unit_cost));
      } else o.risk(`${item} comes from one supplier, ${str(best.name)}.`, "medium");
    }
    if (savings > 0) { o.fig("savings", "Cheaper suppliers", savings); o.point("Possible saving a month", savings, "money"); o.rec(`Move volume to the best-scoring suppliers. At current volume that saves ${m(savings)} a month.`, "high"); }
    const slow = rs.filter((r) => num(r.on_time) > 0 && num(r.on_time) < 85);
    if (slow.length) o.risk(`${list([...new Set(slow.map((r) => str(r.name)))])} delivered on time in fewer than 85% of cases.`, "medium");
    if (isLaunch(c)) {
      const best = top(main[1], (r) => score(r, main[1]))[0], first = num(best.min_order) * num(best.unit_cost);
      o.fig("unit_cost", "Unit cost", c.params.unit_cost ?? num(best.unit_cost)); o.fig("lead_time_days", "Lead time in days", num(best.lead_days), "count");
      o.find(`The plan is costed with ${main[0]} from ${str(best.name)}.`, "data");
      if (first) { o.fig("first_order_cost", "First order", first); o.point("First order", first, "money"); o.find(`The smallest first order is ${fmt(num(best.min_order))} units, or ${m(first)}.`); }
      o.step(`Order samples from ${str(best.name)}`, "Negotiate price steps and payment terms", "Get approval before placing the first order");
    }
  },
};
