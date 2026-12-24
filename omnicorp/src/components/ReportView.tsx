import { useState } from "react";
import { REPORT_TYPES, type ReportContent, type ReportType } from "@engine/report.ts";
import { useApp, useToast } from "../lib/app.tsx";
import { DocView } from "./DocView.tsx";
import { ChartGrid, Stats } from "./Charts.tsx";
import { Findings, Severity } from "./Output.tsx";
import { Button, Demo } from "./ui.tsx";

export function Export({ title, content }: { title: string; content: ReportContent }) {
  const toast = useToast(), [busy, setBusy] = useState("");
  const run = async (kind: "pdf" | "docx") => { setBusy(kind); try { const m = await import("../lib/export.ts"); await (kind === "pdf" ? m.exportPdf : m.exportDocx)(title, content); } catch (e) { console.error(e); toast("The file could not be created. Try again.", true); } setBusy(""); };
  return <><Button busy={busy === "pdf"} disabled={!!busy} onClick={() => run("pdf")}>Download PDF</Button><Button busy={busy === "docx"} disabled={!!busy} onClick={() => run("docx")}>Download DOCX</Button></>;
}
export function ReportView({ c }: { c: ReportContent }) {
  const { day } = useApp(), H = ({ children }: { children: string }) => <h3 className="mb-3 mt-9 text-lg font-semibold">{children}</h3>;
  return <article>
    <div className="flex flex-wrap items-center gap-3 text-sm text-soft"><span>{REPORT_TYPES[c.type as ReportType].label}, {day(c.date)}</span><span>{c.engine === "rules" ? "Rule-based, no AI model was used" : "Rule-based calculation with AI analysis"}</span>{c.is_demo && <Demo />}</div>
    <h3 className="mb-3 mt-6 text-lg font-semibold">Executive summary</h3><div className="max-w-prose space-y-2 text-[1.08rem] leading-relaxed">{c.summary.map((s, i) => <p key={i}>{s}</p>)}</div>
    {c.documents?.map((d, i) => <div key={i} className="mt-6 max-w-3xl"><DocView doc={d} /></div>)}
    <H>Objective</H><p className="max-w-prose">{c.objective}</p><p className="mt-1 max-w-prose text-soft">Expected result: {c.outcome}</p>
    <H>Departments involved</H><ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">{c.departments.map((d) => <li key={d.id} className="flex justify-between gap-3 border-b border-line py-1"><span>{d.name}</span><span className="text-sm text-soft">{d.confidence}% confidence</span></li>)}</ul>
    <H>Findings by department</H><div className="space-y-6">{c.sections.map((s) => <section key={s.department}><h4 className="mb-2 font-semibold">{s.department}</h4><Findings items={s.findings} />{s.notes.map((n, i) => <p key={i} className="mt-2 max-w-prose text-sm text-soft">{n}</p>)}</section>)}</div>
    {!!c.conflicts.length && <><H>Contradictions between departments</H>{c.conflicts.map((x, i) => <p key={i} className="max-w-prose"><b className="font-semibold">{x.label}.</b> {x.positions}. {x.resolution || "Not resolved yet."}</p>)}</>}
    <H>Recommendations</H><ol className="space-y-2">{c.recommendations.map((r, i) => <li key={i} className="max-w-prose"><span className="mr-2">{r.text}</span><Severity level={r.priority} /><span className="ml-2 text-sm text-soft">{r.departments.join(", ")}</span></li>)}</ol>
    <H>Risks</H>{c.risks.length ? <ul className="space-y-2">{c.risks.map((r, i) => <li key={i} className="max-w-prose"><span className="mr-2">{r.text}</span><Severity level={r.severity} /><span className="ml-2 text-sm text-soft">{r.department}</span></li>)}</ul> : <p className="text-soft">The departments reported no risks.</p>}
    {!!c.steps.length && <><H>Implementation steps</H><ol className="max-w-prose list-decimal space-y-1.5 pl-6">{c.steps.map((s, i) => <li key={i}>{s.text} <span className="text-sm text-soft">({s.department})</span></li>)}</ol></>}
    {!!c.data.length && <><H>Supporting data</H><div className="space-y-8">{c.data.map((d) => <section key={d.department}><h4 className="mb-3 font-semibold">{d.department}</h4><Stats points={d.points} />{!!d.series.length && <div className="mt-5"><ChartGrid series={d.series} /></div>}</section>)}</div></>}
    <H>Unresolved issues</H>{c.unresolved.length ? <ul className="max-w-prose list-disc space-y-1.5 pl-5">{c.unresolved.map((u, i) => <li key={i}>{u.text} <span className="text-sm text-soft">({u.department})</span></li>)}</ul> : <p className="text-soft">Nothing is open.</p>}
    {!!c.quality.length && <><H>Quality check notes</H><ul className="max-w-prose list-disc space-y-1.5 pl-5">{c.quality.map((u, i) => <li key={i}>{u.text} <span className="text-sm text-soft">({u.department})</span></li>)}</ul></>}
  </article>;
}
