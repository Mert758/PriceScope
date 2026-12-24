import type { Doc, JobRequest } from "./jobs.ts";

export type Basis = "data" | "calculation" | "document" | "assumption" | "template" | "ai";
export type Level = "low" | "medium" | "high";
export type Rec = Record<string, unknown>;

export interface Finding { text: string; basis: Basis; source: string }
export interface DataPoint { label: string; value: number | string; unit?: "money" | "percent" | "count" | "days" | "ratio" | "text" }
export interface Figure { key: string; label: string; value: number; unit: "money" | "count" }
export interface Recommendation { text: string; priority: Level; basis?: Basis }
export interface Risk { text: string; severity: Level; basis?: Basis }
export interface Question { text: string; param?: ParamKey }
export interface Series { title: string; unit: DataPoint["unit"]; points: { label: string; value: number }[] }

/** What every department hands back to the orchestrator. */
export interface DepartmentOutput {
  task_id: string;
  department_id: number;
  objective: string;
  findings: Finding[];
  supporting_data: DataPoint[];
  series: Series[];
  figures: Figure[];
  recommendations: Recommendation[];
  risks: Risk[];
  steps: string[];
  confidence: number;
  unresolved_questions: Question[];
  completion_status: "complete" | "partial";
  notes: string[];
  /** The finished piece of work, when a concrete job was given. */
  document?: Doc;
}

export interface Params {
  budget?: number;
  timeline_months?: number;
  markets?: string[];
  product?: string;
  unit_price?: number;
  unit_cost?: number;
  monthly_units?: number;
  /** Amount written in another currency than the company's: never converted silently. */
  foreign_budget?: { amount: number; currency: string };
  /** A concrete job for one department. */
  job?: JobRequest;
  /** A person's ruling on a conflict, keyed by figure. */
  decisions?: Record<string, number>;
}
export type ParamKey = "budget" | "timeline_months" | "markets" | "product" | "unit_price" | "unit_cost" | "monthly_units";

export interface Company { name: string; industry: string; size: string; country: string; currency: string; is_demo?: boolean }

export interface Context {
  company: Company;
  params: Params;
  intent: string;
  kind: "work" | "clarification";
  command: string;
  objective: string;
  /** This department's own register. */
  records: Rec[];
  /** Reports of the departments this task depends on, by department slug. */
  reports: Record<string, DepartmentOutput>;
  /** Departments whose report was needed but is not available, with the reason. */
  missing: { slug: string; reason: string }[];
  excerpts: { document: string; text: string }[];
  today: string;
  /** Clarification tasks: the figure the departments disagree on. */
  conflict?: { figure: string; label: string; mine: number; theirs: number; their_department: string };
  /** Project Management only: the real tasks of this command. */
  plan?: { title: string; department: string; stage: number; status: string }[];
}

export interface Field {
  key: string; label: string;
  type: "text" | "number" | "money" | "percent" | "date" | "month" | "select";
  required?: boolean; options?: string[]; min?: number; max?: number; hint?: string;
}
export interface Register { title: string; entry: string; help: string; fields: Field[]; auto?: (r: Rec) => Rec }

export interface Department {
  id: number; slug: string; name: string; role: string;
  mission: string;
  responsibilities: string[];
  /** Department-specific instruction profile for the shared AI model. */
  profile: string;
  /** Words that bring the department into a command (EN + TR stems, accent-free; "$" = whole word). */
  keywords: string[];
  /** Departments whose findings it uses when they take part. */
  needs: string[];
  defaultObjective: string;
  register: Register;
  analyze: (c: Context, o: Out) => void;
}

/** Collects one department's output. */
export class Out {
  findings: Finding[] = []; data: DataPoint[] = []; series: Series[] = []; figures: Figure[] = [];
  recs: Recommendation[] = []; risks: Risk[] = []; questions: Question[] = []; steps: string[] = []; notes: string[] = [];
  private src: string;
  constructor(src: string) { this.src = src; }
  find(text: string, basis: Basis = "calculation", source = this.src) { this.findings.push({ text, basis, source }); }
  point(label: string, value: number | string, unit?: DataPoint["unit"]) { this.data.push({ label, value, unit }); }
  fig(key: string, label: string, value: number, unit: Figure["unit"] = "money") {
    if (Number.isFinite(value)) this.figures.push({ key, label, value: Math.round(value * 100) / 100, unit });
  }
  rec(text: string, priority: Level = "medium") { this.recs.push({ text, priority }); }
  risk(text: string, severity: Level = "medium") { this.risks.push({ text, severity }); }
  ask(text: string, param?: ParamKey) { this.questions.push({ text, param }); }
  step(...t: string[]) { this.steps.push(...t); }
}
