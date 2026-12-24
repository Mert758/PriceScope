import assert from "node:assert/strict";
import { test } from "node:test";
import { demoRecords } from "../supabase/functions/_shared/engine/demo.ts";
import { DEPARTMENTS } from "../supabase/functions/_shared/engine/departments/index.ts";
import { docText } from "../supabase/functions/_shared/engine/jobs.ts";
import { companyStatus, statusReport } from "../supabase/functions/_shared/engine/status.ts";
const T = "2026-12-24", demo = demoRecords(T);
test("the status names facts, problems and dates in both languages", () => {
  for (const lang of ["en", "tr"] as const) { const s = companyStatus(demo, T, "EUR", lang), all = JSON.stringify(s); assert.ok(!/NaN|undefined|Infinity/.test(all), all.match(/.{60}(NaN|undefined|Infinity)/)?.[0]); assert.equal(s.have.length, 20); assert.equal(s.missing.length, 0); assert.ok(s.kpis.length >= 8 && s.alerts.length > 8 && s.past.length > 15 && s.next.length > 8); assert.ok(s.past.every((e) => e.date <= T) && s.next.every((e) => e.late || e.date > T)); assert.equal(s.alerts[0].level, "high");
    for (const p of ["day", "week", "month"] as const) assert.ok(docText(statusReport(s, p, T, "X", "EUR", lang, (x) => x)).length > 300); }
  const en = companyStatus(demo, T, "EUR", "en"); assert.ok(en.alerts.some((a) => a.text === "1 invoice is overdue: €48,200.")); assert.equal(en.kpis.find((k) => k.label === "Owed to you")!.value, "€99,350");
});
test("an empty company has only gaps, one for each department", () => { const s = companyStatus({}, T, "TRY", "tr"); assert.equal(s.missing.length, 20); assert.equal(s.kpis.length + s.alerts.length + s.past.length + s.next.length + s.have.length, 0); });
test("random entries never break the status", () => { let k = 5; const r = () => (k = (k * 1664525 + 1013904223) % 4294967296) / 4294967296, pick = <X,>(a: X[]) => a[Math.floor(r() * a.length)];
  for (let i = 0; i < 400; i++) { const raw = Object.fromEntries(DEPARTMENTS.map((d) => [d.slug, Array.from({ length: Math.floor(r() * 5) }, () => Object.fromEntries(d.register.fields.map((f) => [f.key, f.type === "select" ? pick(f.options!) : f.type === "date" ? pick(["2026-12-20", "2027-01-05", "x", "2020-01-01"]) : f.type === "month" ? pick(["2026-11", "2026-12", "2025-01"]) : f.type === "text" ? pick(["A", "", "<b>"]) : pick([0, 1, 5, 1e9, -3, "x", null])])))])); const s = JSON.stringify(companyStatus(raw as any, T, pick(["EUR", "TRY", "???"]), pick(["en", "tr"] as const))); assert.ok(!/NaN|undefined|Infinity/.test(s), s.match(/.{80}(NaN|undefined|Infinity).{20}/)?.[0]); } });
