// Runs a command completely in the visitor's browser: same rules as the real app, fictional NOVATECH data, no server.
import { DEMO_COMMAND, DEMO_COMPANY, DEMO_PARAMS, demoRecords } from "@engine/demo.ts";
import { bySlug } from "@engine/departments/index.ts";
import { plan, type Plan } from "@engine/planner.ts";
import { buildReport, type ReportContent } from "@engine/report.ts";
import { combine, findConflicts, runDepartment, showFigure } from "@engine/run.ts";
import type { Context, DepartmentOutput } from "@engine/types.ts";

export const planLocal = (text: string) => plan(text, { currency: DEMO_COMPANY.currency });
export function runLocal(text: string, p: Plan = planLocal(text)): { stages: string[][]; report: ReportContent } {
  const today = new Date().toISOString().slice(0, 10), records = demoRecords(today), out: Record<string, DepartmentOutput> = {}, stages: string[][] = [], company = { ...DEMO_COMPANY, is_demo: true }, conflicts: ReturnType<typeof findConflicts> = [];
  // Numbers missing from the visitor's text come from the sample plan, except for a command about something else.
  const params = text === DEMO_COMMAND || ["launch_company", "launch_product", "business_plan", "expansion", "marketing"].includes(p.intent) ? { ...DEMO_PARAMS, ...p.params } : p.params;
  const ctx = (slug: string, objective: string, deps: string[]): Context => ({ company, params, intent: p.intent, kind: "work", command: text, objective, records: records[slug] ?? [], reports: Object.fromEntries(deps.map((d) => [d, out[d]])), missing: [], excerpts: [], today });
  for (const t of p.tasks) {
    (stages[t.stage] ??= []).push(t.slug); out[t.slug] = runDepartment(t.slug, ctx(t.slug, t.objective, t.dependsOn), t.slug);
    if (t.slug !== "finance" || !out.marketing) continue;
    const c = findConflicts([out.marketing, out.finance]).find((x) => x.figure === "marketing_budget"); if (!c) continue;
    const of = (s: string) => c.positions.find((q) => q.department_id === bySlug[s].id)!.value; conflicts.push(c);
    out.marketing = combine([out.marketing, runDepartment("marketing", { ...ctx("marketing", "Rework the campaign to fit the budget.", []), kind: "clarification", conflict: { figure: c.figure, label: c.label, mine: of("marketing"), theirs: of("finance"), their_department: "Finance" } }, "marketing")])[0];
  }
  const report = buildReport({ type: "full", company, command: text, intent: p.intent, params, date: today, engine: "rules", reports: Object.values(out), conflicts: conflicts.map((c) => ({ ...c, status: "resolved", resolution: `Marketing reworked its plan to ${showFigure(c.positions.find((q) => q.department_id === bySlug.finance.id)!.value, "money", company.currency)}.` })) });
  return { stages: stages.filter(Boolean), report };
}
