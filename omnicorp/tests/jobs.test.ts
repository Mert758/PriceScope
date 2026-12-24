import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_COMPANY, demoRecords } from "../supabase/functions/_shared/engine/demo.ts";
import { DEPARTMENTS } from "../supabase/functions/_shared/engine/departments/index.ts";
import { docText, JOBS, jobsOf, matchJob, runJob } from "../supabase/functions/_shared/engine/jobs.ts";
import { cleanRecords } from "../supabase/functions/_shared/engine/run.ts";
import { translated } from "../src/office/labels.ts";
const TODAY = "2026-12-24", demo = demoRecords(TODAY), fill = (id: string) => Object.fromEntries(JOBS.find((j) => j.id === id)!.inputs.map((f) => [f.key, f.type === "number" ? "20" : f.type === "date" ? "2027-01-10" : f.type === "lines" ? "Alpha, 3\nBeta, 5\n7" : f.key === "item" ? "Headphones" : "Test value"]));
const run = (id: string, inputs: Record<string, string>, records?: Record<string, unknown>[], lang: "en" | "tr" = "en", currency = "EUR") => runJob({ id, inputs, lang }, { company: { ...DEMO_COMPANY, currency }, records: records ?? cleanRecords(id.split(".")[0], demo[id.split(".")[0]]), today: TODAY });
const text = (r: ReturnType<typeof run>) => { assert.ok("doc" in r, "missing" in r ? r.missing : ""); return docText(r.doc); };
test("every department has jobs, and each delivers in both languages", () => {
  for (const d of DEPARTMENTS) assert.ok(jobsOf(d.slug).length >= 2, d.slug);
  for (const j of JOBS) { const t = (["en", "tr"] as const).map((l) => text(run(j.id, j.id === "data.stats" ? { numbers: "1;2;3" } : fill(j.id), undefined, l))); for (const s of t) assert.ok(s.length > 60 && !/NaN|undefined|Infinity|\[object/.test(s), `${j.id}: ${s}`); assert.notEqual(t[0], t[1], j.id); }
});
test("with an empty register a job says what is missing or works from the typed facts only", () => { for (const j of JOBS) { const r = run(j.id, j.id === "data.stats" ? { numbers: "1;2" } : fill(j.id), []); if ("doc" in r) assert.ok(!/Shenzhen|Headphones 2/.test(docText(r.doc)), j.id); else assert.ok(r.missing.length > 10, j.id); } });
test("arithmetic of concrete jobs", () => {
  assert.match(text(run("sales.quote", { customer: "Ada", item: "Lamp", qty: "10", price: "100", discount: "10", vat: "20" })), /Total: €1,080/);
  assert.match(text(run("sales.quote", { customer: "Ada", item: "Lamba", qty: "10", price: "100", discount: "10", vat: "20" }, [], "tr", "TRY")), /Toplam: ₺1\.080/);
  assert.match(text(run("finance.breakeven", { fixed: "1000", price: "30", cost: "20" })), /100 units/);
  assert.match(text(run("data.stats", { numbers: "2; 4; 4; 5; 7,5" })), /Average\t4.5[\s\S]*Median\t4/);
  assert.match(text(run("logistics.reorder", { cover: "10" }, [{ item: "A", stock: 50, daily_sales: 10, lead_days: 6, safety: 5 }])), /A\t50\t65\t115/);
  assert.match(text(run("pm.schedule", { name: "X", steps: "Design, 5\nBuild 10", start: "2027-01-01" })), /Build\t10\t6 January 2027\t15 January 2027/);
  const b = run("marketing.budget", { budget: "10000" }); assert.ok("doc" in b); const rows = b.doc.lines.flatMap((l) => ("table" in l ? l.table.rows : [])); assert.equal(rows.reduce((s, r) => s + Number(r[1].replace(/[^\d.]/g, "")), 0), 10000);
});
test("wrong input is refused", () => { const r = run("sales.quote", { customer: "", item: "x", qty: "abc", price: "-1" }); assert.ok("missing" in r); });
test("free sentences find the right job", () => { for (const [s, t, id] of [["hr", "Yazılımcı için iş ilanı yaz", "hr.posting"], ["accounting", "geciken faturalara hatırlatma yaz", "accounting.reminders"], ["sales", "Write a quote for Ada", "sales.quote"], ["logistics", "stok ne zaman biter", "logistics.runout"]]) assert.equal(matchJob(s, t)?.id, id, t); assert.equal(matchJob("hr", "merhaba"), undefined); });
test("every register label has a Turkish name", () => { for (const d of DEPARTMENTS) for (const s of [d.register.title, ...d.register.fields.flatMap((f) => [f.label, ...(f.options ?? [])])]) assert.ok(translated(s), `${d.slug}: ${s}`); });
