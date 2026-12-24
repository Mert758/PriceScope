import { jobById, runJob } from "./jobs.ts";
import { bySlug } from "./departments/index.ts";
import { type Context, type DepartmentOutput, type Field, type Figure, Out, type Rec } from "./types.ts";
import { fold, money, fmt, sum } from "./util.ts";

/** How much a finding is worth as evidence. */
const WEIGHT: Record<string, number> = { data: 1, calculation: 1, document: 0.9, ai: 0.5, assumption: 0.3, template: 0.2 };

export function confidence(o: Pick<DepartmentOutput, "findings" | "unresolved_questions">, missing: number, hasData: boolean) {
  if (!o.findings.length) return 10;
  const evidence = sum(o.findings.map((f) => WEIGHT[f.basis])) / o.findings.length;
  // Without own data or a colleague's report, good rules still produce little certainty.
  return Math.max(10, Math.min(hasData ? 95 : 55, Math.round(30 + 65 * evidence - 8 * o.unresolved_questions.length - 6 * missing)));
}

/** Keeps only entries that fit the register: a wrong entry must never turn into a wrong figure. */
export function cleanRecords(slug: string, records: Rec[]): Rec[] {
  const { fields, auto } = bySlug[slug].register;
  return records.map((raw) => {
    const r: Rec = {};
    for (const f of fields) {
      const v = raw?.[f.key];
      if (v === undefined || v === null || v === "") continue;
      if (checkField(f, v)) continue;
      r[f.key] = ["number", "money", "percent"].includes(f.type) ? Number(v) : String(v);
    }
    return auto ? auto(r) : r;
  }).filter((r) => fields.every((f) => !f.required || r[f.key] !== undefined));
}
/** What is wrong with a value, or null. Also used by the entry form. */
export function checkField(f: Field, v: unknown): string | null {
  if (v === undefined || v === null || v === "") return f.required ? `${f.label} is required.` : null;
  if (["number", "money", "percent"].includes(f.type)) {
    const n = Number(v);
    if (!Number.isFinite(n)) return `${f.label} must be a number.`;
    if (f.min !== undefined && n < f.min) return `${f.label} must be at least ${f.min}.`;
    if (f.max !== undefined && n > f.max) return `${f.label} must be at most ${f.max}.`;
  } else if (f.type === "date" && !(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !isNaN(Date.parse(String(v))))) return `${f.label} must be a date.`;
  else if (f.type === "month" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v))) return `${f.label} must be a month.`;
  else if (f.type === "select" && !f.options!.includes(String(v))) return `${f.label} has an unknown value.`;
  return null;
}

/** Runs one department's own logic. Pure: same input, same output, no model involved. */
export function runDepartment(slug: string, c: Context, taskId = ""): DepartmentOutput {
  const d = bySlug[slug], o = new Out(d.register.title);
  const records = cleanRecords(slug, c.records);
  d.analyze({ ...c, records }, o);
  if (c.kind !== "clarification") {
    for (const e of c.excerpts.slice(0, 3)) o.find(`“${e.text}”`, "document", e.document);
    for (const m of c.missing) o.notes.push(`${bySlug[m.slug].name} was not available: ${m.reason}.`);
  }
  const job = c.params.job, mine = c.kind !== "clarification" && job && jobById(job.id)?.slug === slug, made = mine ? runJob(job, { company: c.company, records, today: c.today }) : null;
  if (made && "missing" in made) o.ask(made.missing);
  const out: DepartmentOutput = {
    ...(made && "doc" in made ? { document: made.doc } : {}),
    task_id: taskId, department_id: d.id, objective: c.objective, findings: o.findings, supporting_data: o.data, series: o.series,
    figures: o.figures, recommendations: o.recs, risks: o.risks, steps: o.steps, unresolved_questions: o.questions, notes: o.notes,
    confidence: 0, completion_status: o.questions.length || c.missing.length ? "partial" : "complete",
  };
  out.confidence = confidence(out, c.missing.length, records.length > 0 || Object.keys(c.reports).length > 0);
  return out;
}

export interface Issue { type: "missing" | "unsupported" | "incomplete" | "duplicate"; text: string }

/** Quality review of one department's report. */
export function review(o: DepartmentOutput, evidence: string): Issue[] {
  const issues: Issue[] = [];
  if (!o.findings.length) issues.push({ type: "incomplete", text: "The report has no findings." });
  if (!o.recommendations.length && !o.steps.length && !o.unresolved_questions.length) issues.push({ type: "incomplete", text: "The report proposes no action." });
  for (const q of o.unresolved_questions) issues.push({ type: "missing", text: q.text });
  const known = numbers(evidence);
  for (const f of o.findings.filter((f) => f.basis === "ai")) {
    const odd = [...numbers(f.text)].filter((n) => !known.has(n) && Number(n) > 12);
    if (odd.length) issues.push({ type: "unsupported", text: `The AI model stated ${odd.join(", ")}, which appears nowhere in the input: “${f.text}”` });
  }
  return issues;
}
export function numbers(s: string): Set<string> {
  return new Set([...s.matchAll(/(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?/g)].map((m) => String(Number(m[0].replace(/,/g, "")))));
}

/** Figures that must mean the same thing in every department. */
export const COMPARABLE: Record<string, string> = { marketing_budget: "Marketing budget", unit_price: "Selling price", unit_cost: "Unit cost", monthly_units: "Planned units a month" };
export interface Position { department_id: number; task_id: string; value: number; unit: Figure["unit"] }
export interface Conflict { figure: string; label: string; positions: Position[] }

export function findConflicts(reports: DepartmentOutput[], tolerance = 0.1): Conflict[] {
  const out: Conflict[] = [];
  for (const [figure, label] of Object.entries(COMPARABLE)) {
    const positions = reports.flatMap((r) => r.figures.filter((f) => f.key === figure)
      .map((f) => ({ department_id: r.department_id, task_id: r.task_id, value: f.value, unit: f.unit })));
    if (positions.length < 2) continue;
    const v = positions.map((p) => p.value), hi = Math.max(...v), lo = Math.min(...v);
    if (hi > 0 && (hi - lo) / hi > tolerance) out.push({ figure, label, positions });
  }
  return out;
}
export const showFigure = (v: number, unit: string, currency: string) => (unit === "money" ? money(v, currency) : fmt(v));

/** Word overlap between two sentences, 0 to 1. */
export function similarity(a: string, b: string) {
  const w = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter((x) => x.length > 3));
  const x = w(a), y = w(b), both = [...x].filter((k) => y.has(k)).length;
  return x.size + y.size === 0 ? 0 : both / (x.size + y.size - both);
}

/** A clarification updates a department's earlier report instead of standing next to it. */
export function combine(reports: DepartmentOutput[]): DepartmentOutput[] {
  const out = new Map<number, DepartmentOutput>();
  for (const r of reports) {
    const a = out.get(r.department_id);
    if (!a) { out.set(r.department_id, r); continue; }
    out.set(r.department_id, {
      ...a, findings: [...a.findings, ...r.findings], recommendations: [...r.recommendations, ...a.recommendations], risks: [...a.risks, ...r.risks],
      steps: [...a.steps, ...r.steps], unresolved_questions: [...a.unresolved_questions, ...r.unresolved_questions], notes: [...a.notes, ...r.notes],
      figures: [...a.figures.filter((f) => !r.figures.some((g) => g.key === f.key)), ...r.figures], confidence: Math.min(a.confidence, r.confidence),
    });
  }
  return [...out.values()];
}
