import type { DepartmentOutput } from "@engine/types.ts";
import { Voice } from "./Voice.tsx";
import { DocView } from "./DocView.tsx";
import { ChartGrid, Stats } from "./Charts.tsx";

export const BASIS: Record<string, { label: string; title: string }> = {
  data: { label: "Your data", title: "Read directly from your registers or another department's report" }, calculation: { label: "Calculated", title: "Calculated from your data with fixed formulas" }, document: { label: "Document", title: "Quoted from a company document" },
  assumption: { label: "Assumption", title: "A planning assumption, not a fact about your company" }, template: { label: "General guidance", title: "Rule-based guidance that is the same for every company" }, ai: { label: "AI analysis", title: "Written by the connected AI model. Check before relying on it" },
};
const TONE: Record<string, string> = { data: "bg-green-tint text-green", calculation: "bg-green-tint text-green", document: "bg-green-tint text-green", assumption: "bg-amber-tint text-amber", template: "bg-wash text-soft", ai: "bg-tint text-blue-2" };
export const BasisTag = ({ basis, source }: { basis: string; source?: string }) => <span title={`${BASIS[basis].title}${source ? `. Source: ${source}` : ""}`} className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${TONE[basis]}`}>{BASIS[basis].label}</span>;
export const Severity = ({ level }: { level: string }) => <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${level === "high" ? "bg-red-tint text-red" : level === "medium" ? "bg-amber-tint text-amber" : "bg-wash text-soft"}`}>{level[0].toUpperCase() + level.slice(1)}</span>;
export const Findings = ({ items }: { items: DepartmentOutput["findings"] }) => <ul className="space-y-2.5">{items.map((f, i) => <li key={i} className="max-w-prose"><span className="mr-2">{f.text}</span><BasisTag basis={f.basis} source={f.source} /></li>)}</ul>;

export function Output({ o, engine }: { o: DepartmentOutput; engine: string }) {
  const H = ({ children }: { children: string }) => <h4 className="mb-2 mt-6 font-semibold">{children}</h4>;
  return <div>
    <p className="text-sm text-soft">{engine === "rules" ? "Rule-based report" : "Rule-based report with AI analysis"}. Confidence {o.confidence}%, {o.completion_status === "complete" ? "complete" : "partial because information is missing"}.</p>
    {o.document && <div className="mt-4"><DocView doc={o.document}><Voice doc={o.document} department={o.department_id} /></DocView></div>}
    <H>Findings</H><Findings items={o.findings} />
    {!!o.supporting_data.length && <><H>Supporting data</H><Stats points={o.supporting_data} /><div className="mt-5"><ChartGrid series={o.series} /></div></>}
    {!!o.recommendations.length && <><H>Recommendations</H><ul className="space-y-2">{o.recommendations.map((r, i) => <li key={i} className="max-w-prose"><span className="mr-2">{r.text}</span><Severity level={r.priority} />{r.basis === "ai" && <> <BasisTag basis="ai" /></>}</li>)}</ul></>}
    {!!o.risks.length && <><H>Risks</H><ul className="space-y-2">{o.risks.map((r, i) => <li key={i} className="max-w-prose"><span className="mr-2">{r.text}</span><Severity level={r.severity} />{r.basis === "ai" && <> <BasisTag basis="ai" /></>}</li>)}</ul></>}
    {!!o.steps.length && <><H>Next steps</H><ol className="max-w-prose list-decimal space-y-1 pl-5">{o.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></>}
    {!!o.unresolved_questions.length && <><H>Open questions</H><ul className="max-w-prose list-disc space-y-1 pl-5">{o.unresolved_questions.map((q, i) => <li key={i}>{q.text}</li>)}</ul></>}
    {!!o.notes.length && <><H>Notes</H><ul className="max-w-prose space-y-1 text-soft">{o.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></>}
  </div>;
}
