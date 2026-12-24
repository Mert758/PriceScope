import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { byId, bySlug, DEPARTMENTS } from "@engine/departments/index.ts";
import { JOBS } from "@engine/jobs.ts";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { DeptReport, Task } from "../lib/types.ts";
import { useConnections } from "../components/Connections.tsx";
import { Voice } from "../components/Voice.tsx";
import { type Assignment, Desk, type DeskTask } from "../office/Desk.tsx";
import { Floor } from "../office/Floor.tsx";
import { NAMES, startLang } from "../office/text.ts";
/** The office driven by the company's real tasks. Work given here is stored like any other command. */
export default function OfficePage() {
  const own = useConnections(), { company, canWrite, ai, time, config, departments } = useApp(), [lang] = useState(startLang), [slug, pick] = useState<string | null>(null), close = useCallback(() => pick(null), []), id = slug ? bySlug[slug].id : 0;
  const no = (d: number) => (departments && !departments.includes(d)) || config[d]?.enabled === false || !canWrite;
  const q = useRows<Pick<Task, "department_id">[]>(["tasks", "office"], (c) => supabase.from("tasks").select("department_id").eq("company_id", c).in("status", ["analyzing", "in_progress", "under_review"]), { every: 1500 });
  const mine = useRows<(Task & { department_reports: Pick<DeptReport, "output">[] })[]>(["tasks", "desk", id], (c) => supabase.from("tasks").select("*, department_reports(output)").eq("company_id", c).eq("department_id", id).eq("kind", "work").eq("department_reports.superseded", false).order("created_at", { ascending: false }).limit(12), { enabled: !!slug, every: 1200 });
  const entries = useRows<{ id: string }[]>(["records", "count", id], (c) => supabase.from("business_records").select("id").eq("company_id", c).eq("department_id", id).limit(1000), { enabled: !!slug });
  // Quick work is over before anyone reaches the desk; keep the light on for a moment.
  const [recent, setRecent] = useState<string[]>([]), assign = useAction((a: Assignment) => call("orchestrator", { action: "submit", company_id: company.id, text: a.text, job: a.job, departments: [slug] }), { then: () => { const s = slug!; setRecent((r) => [...r, s]); setTimeout(() => setRecent((r) => r.filter((_, i) => i !== r.indexOf(s))), 4500); } });
  const on = [...new Set([...(q.data ?? []).map((t) => byId[t.department_id].slug), ...recent])], tasks: DeskTask[] = (mine.data ?? []).map((t) => { const o = t.department_reports[0]?.output, s = t.status; return { id: t.id, title: t.title, when: time(t.created_at), state: s === "completed" ? (o && !o.document && jobOf(t) ? "failed" : "done") : ["failed", "cancelled"].includes(s) ? "failed" : ["pending", "waiting", "needs_approval"].includes(s) ? "waiting" : "working", doc: o?.document, output: o, error: t.error ?? undefined, link: <Link className="link" to={`/tasks/${t.id}`}>{lang === "tr" ? "Tüm raporu aç" : "Open the full report"}</Link> }; });
  return <div className="px-2 py-5 sm:px-6"><div className="flex flex-wrap items-end justify-between gap-3 px-2"><div><h1 className="text-2xl font-semibold">Office floor</h1><p className="mt-1 text-soft" aria-live="polite">{q.error ? "The current work cannot be loaded." : on.length ? `${on.length} ${on.length === 1 ? "department is" : "departments are"} working.` : "Click someone to give them a task."}</p></div><label className="text-sm text-soft">Give a task to <select className="ml-2 border border-navy-3 bg-navy px-2 py-1.5 text-ink" value={slug ?? ""} onChange={(e) => pick(e.target.value || null)}><option value="">Choose…</option>{DEPARTMENTS.map((d) => <option key={d.id} value={d.slug} disabled={!!no(d.id)}>{d.name}</option>)}</select></label></div>
    <Floor working={on} lang={lang} selected={slug} onPick={(s) => { if (!no(bySlug[s].id)) pick(s); }} />
    {slug && <Desk key={slug} slug={slug} lang={lang} tasks={tasks} busy={assign.isPending} ai={ai.enabled || !!own.data?.some((c) => c.kind === "text" && (c.department_id === id || c.department_id === null))} error={assign.error?.message ?? mine.error?.message} extra={(d) => <Voice doc={d} department={id} />} onAssign={(a) => assign.mutate(a)} onClose={close} data={<p className="text-soft">{lang === "tr" ? `${NAMES.tr[slug]} ${entries.data?.length ?? 0} kaydınızla çalışıyor.` : `Works with ${entries.data?.length ?? 0} entries in “${bySlug[slug].register.title}”.`} <Link className="link" to={`/departments/${slug}`}>{lang === "tr" ? "Kayıtları düzenle" : "Edit the entries"}</Link></p>} />}</div>;
}
/** A concrete job that produced no document lacked data; its report says what is missing. */
const jobOf = (t: Task) => JOB_TITLES.has(t.description) || JOB_TITLES.has(t.title);
const JOB_TITLES = new Set(JOBS.flatMap((j) => j.label));
