import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_COMPANY } from "../supabase/functions/_shared/engine/demo.ts";
import { DEPARTMENTS } from "../supabase/functions/_shared/engine/departments/index.ts";
import { INTENTS } from "../supabase/functions/_shared/engine/intents.ts";
import { docText, JOBS, runJob } from "../supabase/functions/_shared/engine/jobs.ts";
import { plan } from "../supabase/functions/_shared/engine/planner.ts";
import { cleanRecords, runDepartment } from "../supabase/functions/_shared/engine/run.ts";
let s = 42; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296, pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const nums = [0, 0, 1, 2, 0.1, 3.5, 7, 100, 99999, 1e9, 1e15, -5, "12", "abc", "", null, NaN], words = ["", "A", "ş", "<b>x</b>", "Headphones", "x".repeat(300), "${x}", "'; drop", "0", null], dates = ["2026-12-24", "1999-01-01", "2099-12-31", "2026-02-30", "x", "", null], months = ["2026-01", "2026-13", "2025-12", "x", "2026-02", "2026-03"];
const value = (f: { type: string; options?: string[] }) => f.type === "select" ? pick([...f.options!, "?", ""]) : f.type === "date" ? pick(dates) : f.type === "month" ? pick(months) : f.type === "text" ? pick(words) : pick(nums);
const bad = /NaN|undefined|Infinity|\[object|null/;
test("1,500 random registers never break a department or invent NaN", () => {
  for (let i = 0; i < 1500; i++) { const d = pick(DEPARTMENTS), records = Array.from({ length: Math.floor(rnd() * 8) }, () => Object.fromEntries(d.register.fields.map((f) => [f.key, value(f)]))), params: any = {}; for (const k of ["budget", "unit_price", "unit_cost", "monthly_units"]) if (rnd() < 0.5) params[k] = pick([0.01, 1, 50, 1e6, 1e12]); if (rnd() < 0.4) params.markets = ["Germany"];
    const o = runDepartment(d.slug, { company: DEMO_COMPANY, params, intent: pick(INTENTS).id, kind: "work", command: "x", objective: "x", records: records as any, reports: {}, missing: [], excerpts: [], today: "2026-12-24" }); const t = JSON.stringify([o.findings, o.supporting_data, o.recommendations, o.risks, o.series]); assert.ok(!bad.test(t), `${d.slug}: ${/.{80}(NaN|undefined|Infinity|null).{30}/.exec(t)?.[0]} ${JSON.stringify(records)}`); assert.ok(o.confidence >= 0 && o.confidence <= 100); }
});
test("1,500 random job orders end in a document or a clear reason", () => {
  for (let i = 0; i < 1500; i++) { const j = pick(JOBS), d = DEPARTMENTS.find((x) => x.slug === j.slug)!, records = Array.from({ length: Math.floor(rnd() * 6) }, () => Object.fromEntries(d.register.fields.map((f) => [f.key, value(f)]))), inputs = Object.fromEntries(j.inputs.map((f) => [f.key, String(f.type === "number" ? pick([0, 1, 7.5, 1e6, 1e12, "-1", "x", ""]) : f.type === "date" ? pick(dates) ?? "" : pick(words) ?? "")]));
    const r = runJob({ id: j.id, inputs, lang: pick(["en", "tr"] as const) }, { company: DEMO_COMPANY, records: cleanRecords(j.slug, records as any), today: "2026-12-24" }); if ("missing" in r) assert.ok(r.missing.length > 5); else assert.ok(!/NaN|undefined|Infinity|∞/.test(docText(r.doc)), `${j.id} ${JSON.stringify(inputs)}: ${docText(r.doc).slice(0, 400)}`); }
});
test("random commands never break the planner", () => { const w = ["launch", "budget", "€", "50.000", "k", "şirket", "without", "legal", "(", "[", "*", "\\", "in 0 months", "9999999999999 USD", "marka", "kur", "\n", "🙂", "%", "$1,2,3"]; for (let i = 0; i < 3000; i++) { const p = plan(Array.from({ length: Math.ceil(rnd() * 9) }, () => pick(w)).join(" "), { currency: "EUR" }); for (const t of p.tasks) assert.ok(t.dependsOn.every((d) => p.tasks.some((x) => x.slug === d))); } });
