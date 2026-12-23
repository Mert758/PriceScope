import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_COMMAND, DEMO_COMPANY, DEMO_PARAMS, demoRecords } from "../supabase/functions/_shared/engine/demo.ts";
import { bySlug, DEPARTMENTS } from "../supabase/functions/_shared/engine/departments/index.ts";
import { INTENTS } from "../supabase/functions/_shared/engine/intents.ts";
import { detectActions, parseMoney, parseNumber, parseParams } from "../supabase/functions/_shared/engine/parse.ts";
import { arrange, plan } from "../supabase/functions/_shared/engine/planner.ts";
import { buildReport } from "../supabase/functions/_shared/engine/report.ts";
import { combine, findConflicts, review, runDepartment } from "../supabase/functions/_shared/engine/run.ts";
import type { Context, DepartmentOutput, Params } from "../supabase/functions/_shared/engine/types.ts";

const TODAY = "2026-12-23", eur = { currency: "EUR" };
const slugs = (t: string, o = {}) => plan(t, { ...eur, ...o }).tasks.map((x) => x.slug);

function simulate(text: string, given: Params = {}, records: Record<string, Record<string, unknown>[]> = demoRecords(TODAY)) {
  const p = plan(text, eur), out: Record<string, DepartmentOutput> = {};
  for (const t of p.tasks) {
    const c: Context = { company: { ...DEMO_COMPANY, is_demo: true }, params: { ...p.params, ...given }, intent: p.intent, kind: "work", command: text, objective: t.objective, records: records[t.slug] ?? [], reports: Object.fromEntries(t.dependsOn.map((d) => [d, out[d]])), missing: [], excerpts: [], today: TODAY };
    out[t.slug] = runDepartment(t.slug, c, t.slug);
  }
  return { p, out };
}
const allText = (o: DepartmentOutput) => JSON.stringify([o.findings, o.recommendations, o.risks, o.supporting_data, o.steps, o.series]);

test("there are 20 complete departments", () => {
  assert.deepEqual(DEPARTMENTS.map((d) => d.id), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(new Set(DEPARTMENTS.map((d) => d.register.title)).size, 20);
  for (const d of DEPARTMENTS) {
    assert.ok(d.responsibilities.length >= 5 && d.register.fields.length >= 4, d.slug);
    for (const n of d.needs) assert.ok(bySlug[n], `${d.slug} needs ${n}`);
  }
  for (const i of INTENTS) for (const s of Object.keys(i.tasks)) assert.ok(bySlug[s], `${i.id}: ${s}`);
});
test("the dependency graph of all departments has no circle", () => {
  const { stage } = arrange(DEPARTMENTS.map((d) => d.slug));
  assert.ok(stage.ceo > stage.pm && stage.pm > stage.finance && stage.finance > stage.marketing && stage.marketing > stage.strategy);
});
test("numbers in several notations", () => {
  for (const [s, n] of [["1,250.50", 1250.5], ["1.250,50", 1250.5], ["50.000", 50000], ["2.5", 2.5], ["1,000,000", 1e6], ["300", 300]] as const) assert.equal(parseNumber(s), n, s);
  assert.equal(parseMoney("a budget of €1.5 million")[0].amount, 1.5e6);
  assert.equal(parseMoney("250 bin TL")[0].amount, 250000);
  assert.deepEqual(parseMoney("$300k").map((m) => [m.amount, m.currency]), [[300000, "USD"]]);
});
test("parameters from a command", () => {
  const p = parseParams("Launch headphones in Germany and Dubai within 6 months, budget €500k, selling price 129 EUR, 1,500 units a month", "EUR");
  assert.deepEqual(p, { budget: 500000, unit_price: 129, timeline_months: 6, monthly_units: 1500, markets: ["Germany", "United Arab Emirates"], product: "electronics" });
  assert.equal(parseParams("6 ay içinde 250.000 TL bütçe ile", "TRY").budget, 250000);
  const f = parseParams("budget $100k", "EUR");
  assert.equal(f.budget, undefined); assert.deepEqual(f.foreign_budget, { amount: 100000, currency: "USD" });
  assert.deepEqual(parseParams("We have 3 offices and 40 people", "EUR"), {});
});
test("only relevant departments are chosen", () => {
  const hire = slugs("Hire a sales manager");
  assert.ok(hire.includes("hr") && hire.length <= 6, hire.join());
  const cost = slugs("Find where we can reduce expenses without hurting sales.");
  assert.ok(cost.includes("finance") && cost.includes("procurement") && !cost.includes("pr") && !cost.includes("rnd"), cost.join());
  const sec = slugs("Run a security audit of our systems");
  assert.ok(sec.includes("security") && sec.length <= 4, sec.join());
  for (const i of [DEMO_COMMAND, "I want to launch an international clothing brand. Research the market, create a business strategy, calculate the required budget, develop the marketing strategy, plan operations, and prepare a launch roadmap."]) {
    const s = slugs(i);
    assert.equal(plan(i, eur).intent, "launch_company");
    assert.ok(s.length >= 10 && s.length < 20 && ["strategy", "finance", "marketing", "operations", "pm", "ceo"].every((x) => s.includes(x)), s.join());
  }
});
test("Turkish commands", () => {
  assert.equal(plan("Yeni bir marka kurmak istiyorum, pazar araştırması ve bütçe hazırla", eur).intent, "launch_company");
  assert.equal(plan("Yeni bir giyim markası kur, Almanya pazarı için plan hazırla", eur).intent, "launch_company");
  assert.equal(plan("Launch a premium coffee brand", eur).intent, "launch_company");
  assert.equal(plan("Launch our new headphones", eur).intent, "launch_product");
  assert.equal(plan("Reduce our monthly software costs", eur).intent, "reduce_costs");
  assert.equal(plan("Giderleri azaltmanın yollarını bul", eur).intent, "reduce_costs");
  assert.ok(slugs("Müşteri şikayetlerini incele").includes("support"));
  assert.ok(!slugs("Müşteri şikayetlerini verimli çöz").includes("data"));
});
test("exclusions, switched-off departments and own choice", () => {
  const p = plan("Launch a new product without legal", eur);
  assert.ok(!p.tasks.some((t) => t.slug === "legal") && p.skipped.some((s) => s.slug === "legal"));
  assert.ok(!p.tasks.some((t) => t.dependsOn.includes("legal")));
  assert.ok(!slugs("Launch a new product", { disabled: ["marketing"] }).includes("marketing"));
  assert.deepEqual(slugs("Look at this", { only: ["it"] }), ["it"]);
  assert.equal(plan("hello there", eur).tasks.length, 0);
});
test("a proposal of the AI model is checked", () => {
  const p = plan("hello there", { ...eur, proposal: { intent: "nonsense", departments: [{ slug: "it", objective: "Look" }, { slug: "hackers" }] } });
  assert.deepEqual(p.tasks.map((t) => t.slug), ["it"]);
});
test("external actions are found and need approval", () => {
  assert.deepEqual(detectActions("Prepare the newsletter and send the e-mail to all customers").map((a) => a.kind), ["send_email"]);
  assert.deepEqual(detectActions("Buy 500 units and sign the contract").map((a) => a.kind), ["purchase", "sign_contract"]);
  assert.deepEqual(detectActions("Analyze our customers"), []);
});
test("the demonstration scenario is coherent", () => {
  const { out } = simulate(DEMO_COMMAND, DEMO_PARAMS);
  for (const [s, o] of Object.entries(out)) {
    assert.ok(o.findings.length, `${s} has findings`);
    assert.ok(!/NaN|undefined|Infinity|null/.test(allText(o)), `${s}: ${allText(o).match(/.{60}(NaN|undefined|Infinity|null).{20}/)?.[0]}`);
  }
  const fin = out.finance.figures, get = (k: string) => fin.find((f) => f.key === k)?.value;
  assert.ok(get("breakeven_units")! > 0);
  assert.equal(get("marketing_budget"), 150000);
  const c = findConflicts(Object.values(out));
  assert.deepEqual(c.map((x) => x.figure), ["marketing_budget"]);
});
test("a person's decision ends the contradiction", () => {
  const { out } = simulate(DEMO_COMMAND, { ...DEMO_PARAMS, decisions: { marketing_budget: 180000 } });
  assert.equal(findConflicts(Object.values(out)).length, 0);
});
test("every department works with an empty register and with broken entries", () => {
  const broken = Object.fromEntries(DEPARTMENTS.map((d) => [d.slug, [{}, Object.fromEntries(d.register.fields.map((f) => [f.key, "x"]))]]));
  for (const rec of [{}, broken]) for (const d of DEPARTMENTS) for (const text of [DEMO_COMMAND, "Analyze my company"]) {
    const o = runDepartment(d.slug, { company: DEMO_COMPANY, params: {}, intent: plan(text, eur).intent, kind: "work", command: text, objective: "x", records: (rec as any)[d.slug] ?? [], reports: {}, missing: [], excerpts: [], today: TODAY });
    assert.ok(!/NaN|undefined|Infinity/.test(allText(o)), `${d.slug}: ${allText(o)}`);
    if (rec !== broken) assert.ok(o.findings.every((f) => !["data", "calculation"].includes(f.basis)) || !["finance", "sales"].includes(d.slug), `${d.slug} invents data`);
  }
});
test("without data the launch plan asks instead of inventing", () => {
  const { out } = simulate(DEMO_COMMAND, {}, {});
  const asked = new Set(Object.values(out).flatMap((o) => o.unresolved_questions.map((q) => q.param)));
  for (const p of ["budget", "unit_price", "unit_cost", "monthly_units", "markets"]) assert.ok(asked.has(p as any), p);
  assert.ok(out.finance.confidence < 60);
});
test("finance arithmetic", () => {
  const { out } = simulate(DEMO_COMMAND, { ...DEMO_PARAMS, unit_price: 100, unit_cost: 60 }, { hr: [{ title: "A", team: "B", status: "Planned", monthly_cost: 8000 }] });
  // 100 - 60 = 40 per unit; 8,000 people + 150,000 / 12 marketing = 20,500 a month; 20,500 / 40 = 512.5
  assert.equal(out.finance.figures.find((f) => f.key === "breakeven_units")!.value, 513);
});
test("invented numbers of the AI model are flagged", () => {
  const o = { findings: [{ text: "Demand will rise 47% to 9,000 units.", basis: "ai", source: "m" }], recommendations: [{ text: "x", priority: "low" }], steps: [], unresolved_questions: [] } as unknown as DepartmentOutput;
  assert.equal(review(o, "units: 9000").filter((i) => i.type === "unsupported").length, 1);
  assert.equal(review(o, "9000 and 47").length, 0);
});
test("the report merges duplicates and uses real outputs", () => {
  const { p, out } = simulate(DEMO_COMMAND, DEMO_PARAMS), reports = combine(Object.values(out));
  const r = buildReport({ type: "full", company: { ...DEMO_COMPANY, is_demo: true }, command: DEMO_COMMAND, intent: p.intent, params: DEMO_PARAMS, date: TODAY, engine: "rules", reports });
  assert.equal(r.sections.length, reports.length);
  assert.ok(r.is_demo && r.summary.length >= 3 && r.steps.length > 10);
  const known = new Set(reports.flatMap((x) => x.recommendations.map((y) => y.text)));
  assert.ok(r.recommendations.every((x) => known.has(x.text)));
  if (process.env.SHOW) console.log(JSON.stringify({ summary: r.summary, rec: r.recommendations, risks: r.risks, s: r.sections.map((x) => [x.department, x.findings.map((f) => f.text)]), unresolved: r.unresolved, steps: r.steps }, null, 1));
});
