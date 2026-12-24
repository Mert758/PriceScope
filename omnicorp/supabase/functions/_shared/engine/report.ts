import type { Doc } from "./jobs.ts";
import { byId, bySlug } from "./departments/index.ts";
import { intentById } from "./intents.ts";
import { type Conflict, type Issue, showFigure, similarity } from "./run.ts";
import type { Company, DataPoint, DepartmentOutput, Finding, Level, Params, ParamKey, Series } from "./types.ts";
import { list, plural } from "./util.ts";

export type ReportType = "executive" | "financial" | "marketing" | "sales" | "research" | "operational" | "project" | "full";
export const REPORT_TYPES: Record<ReportType, { label: string; departments: string[] | null }> = {
  executive: { label: "Executive report", departments: null },
  financial: { label: "Financial report", departments: ["finance", "accounting", "procurement"] },
  marketing: { label: "Marketing report", departments: ["marketing", "pr", "support", "strategy"] },
  sales: { label: "Sales report", departments: ["sales", "marketing", "support", "product"] },
  research: { label: "Research report", departments: ["rnd", "strategy", "data", "product"] },
  operational: { label: "Operational report", departments: ["operations", "logistics", "quality", "it", "security", "hr", "procurement"] },
  project: { label: "Project report", departments: ["pm", "ceo"] },
  full: { label: "Full company report", departments: null },
};

export interface ReportContent {
  type: ReportType; company: string; is_demo: boolean; currency: string; date: string; command: string; engine: "rules" | "rules+ai";
  summary: string[]; objective: string; outcome: string;
  departments: { id: number; name: string; role: string; confidence: number; reason?: string }[];
  sections: { department: string; objective: string; findings: Finding[]; notes: string[] }[];
  data: { department: string; points: DataPoint[]; series: Series[] }[];
  recommendations: { text: string; priority: Level; departments: string[] }[];
  risks: { text: string; severity: Level; department: string }[];
  steps: { text: string; department: string }[];
  unresolved: { text: string; department: string; param?: ParamKey }[];
  /** Finished pieces of work. Missing in reports written before this existed. */
  documents?: Doc[];
  conflicts: { label: string; positions: string; status: string; resolution: string }[];
  quality: { text: string; department: string }[];
}
export interface ReportInput {
  type: ReportType; company: Company; command: string; intent: string; params: Params; date: string; engine: "rules" | "rules+ai";
  reports: DepartmentOutput[];
  issues?: { department_id: number; issues: Issue[] }[];
  conflicts?: (Conflict & { status: string; resolution: string })[];
  failed?: { department_id: number; error: string }[];
  /** Written by the AI model when it is available. */
  summary?: string[];
}
const ORDER: Record<Level, number> = { high: 0, medium: 1, low: 2 };

export function buildReport(i: ReportInput): ReportContent {
  const want = REPORT_TYPES[i.type].departments;
  const rs = i.reports.filter((r) => !want || want.includes(byId[r.department_id].slug));
  const name = (id: number) => byId[id].name;

  const recommendations: ReportContent["recommendations"] = [];
  for (const r of rs) for (const x of r.recommendations) {
    const same = recommendations.find((y) => similarity(y.text, x.text) >= 0.6);     // duplicate work: merge, keep both names
    if (same) { if (!same.departments.includes(name(r.department_id))) same.departments.push(name(r.department_id)); if (ORDER[x.priority] < ORDER[same.priority]) same.priority = x.priority; }
    else recommendations.push({ text: x.text, priority: x.priority, departments: [name(r.department_id)] });
  }
  recommendations.sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
  const risks = rs.flatMap((r) => r.risks.map((x) => ({ text: x.text, severity: x.severity, department: name(r.department_id) }))).sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const seen = new Set<string>();
  const unresolved = rs.flatMap((r) => r.unresolved_questions.map((q) => ({ ...q, department: name(r.department_id) })))
    .filter((q) => { const k = q.param ?? q.text; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const f of i.failed ?? []) unresolved.push({ text: `This department did not finish: ${f.error}`, department: name(f.department_id) });
  const pick = i.type === "executive" ? 2 : 99;

  return {
    type: i.type, company: i.company.name, is_demo: !!i.company.is_demo, currency: i.company.currency, date: i.date, command: i.command, engine: i.engine,
    objective: i.command, outcome: intentById(i.intent).outcome,
    summary: i.summary?.length ? i.summary : summarize(rs, recommendations, risks, unresolved.length),
    departments: rs.map((r) => ({ id: r.department_id, name: name(r.department_id), role: byId[r.department_id].role, confidence: r.confidence })),
    sections: rs.map((r) => ({ department: name(r.department_id), objective: r.objective, findings: r.findings.slice(0, pick), notes: i.type === "executive" ? [] : r.notes })),
    data: rs.filter((r) => r.supporting_data.length).map((r) => ({ department: name(r.department_id), points: r.supporting_data, series: r.series })),
    recommendations: recommendations.slice(0, i.type === "executive" ? 6 : 40), risks: risks.slice(0, i.type === "executive" ? 6 : 40),
    steps: orderSteps(rs), unresolved, documents: rs.flatMap((r) => r.document ?? []),
    conflicts: (i.conflicts ?? []).map((c) => ({ label: c.label, status: c.status, resolution: c.resolution, positions: c.positions.map((p) => `${name(p.department_id)}: ${showFigure(p.value, p.unit, i.company.currency)}`).join("; ") })),
    quality: (i.issues ?? []).flatMap((x) => x.issues.filter((y) => y.type !== "missing").map((y) => ({ text: y.text, department: name(x.department_id) }))),
  };
}

function orderSteps(rs: DepartmentOutput[]) {
  const first = rs.filter((r) => byId[r.department_id].slug === "pm"), rest = rs.filter((r) => !["pm", "ceo"].includes(byId[r.department_id].slug));
  return [...first, ...rest].flatMap((r) => r.steps.map((text) => ({ text, department: byId[r.department_id].name })));
}

/** Rule-based summary: takes the decision, the money and the largest risk from the reports as they are. */
function summarize(rs: DepartmentOutput[], recs: ReportContent["recommendations"], risks: ReportContent["risks"], open: number): string[] {
  const of = (s: string) => rs.find((r) => r.department_id === bySlug[s].id), out: string[] = [];
  for (const r of rs) if (r.document) out.push(`${byId[r.department_id].name} finished: ${r.document.title}.`);
  const decision = of("ceo")?.recommendations[0]?.text;
  if (decision) out.push(decision);
  const fin = of("finance")?.findings.filter((f) => f.basis === "calculation") ?? [];
  const key = fin.find((f) => /At .* units a month the plan/.test(f.text)) ?? fin.find((f) => /Break-even is/.test(f.text)) ?? fin.find((f) => /possible monthly savings/.test(f.text)) ?? fin[0];
  if (key) out.push(key.text);
  const weight = ["Finance", "Operations", "Logistics", "Sales", "Procurement", "Accounting", "IT Department", "Marketing"];
  const rank = (d: string) => (weight.indexOf(d) + 1) || 99;
  const top = recs.filter((r) => r.priority === "high" && r.text !== decision).sort((a, b) => rank(a.departments[0]) - rank(b.departments[0]))[0];
  if (top) out.push(`Most urgent action (${top.departments[0]}): ${top.text}`);
  if (risks[0]) out.push(`Largest risk (${risks[0].department}): ${risks[0].text}`);
  if (!out.length) for (const r of rs) if (r.findings[0]) out.push(`${byId[r.department_id].name}: ${r.findings[0].text}`);
  if (open) out.push(`${plural(open, "question")} still open. Answer ${open === 1 ? "it" : "them"} to make the result more precise.`);
  return out.length ? out : [`${list(rs.map((r) => byId[r.department_id].name), 6)} reported no findings.`];
}
