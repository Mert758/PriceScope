import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { byId, bySlug } from "@engine/departments/index.ts";
import { checkField, runDepartment } from "@engine/run.ts";
import type { Rec } from "@engine/types.ts";
import { ChartGrid, Stats, useFormat } from "../components/Charts.tsx";
import { Findings, Severity } from "../components/Output.tsx";
import { DepartmentSettings } from "../components/DepartmentSettings.tsx";
import { Button, Confirm, deptName, Empty, Field, Form, Load, Modal, Page, Section, Status, Table } from "../components/ui.tsx";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { DeptReport, Log, Shared, Task } from "../lib/types.ts";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../lib/theme.tsx";
import { Conversation } from "../nexus/Assistant.tsx";

interface Row { id: string; data: Rec; is_demo: boolean }
const TABS = ["Overview", "Conversation", "Register", "Tasks", "Reports", "Communication", "Settings"] as const;
export default function Department() {
  const { slug = "" } = useParams(), d = bySlug[slug], { config, departments } = useApp();
  if (!d) return <Navigate to="/departments" replace />;
  if (departments && !departments.includes(d.id)) return <Page title={d.name}><Empty title="You have no access to this department">Ask an owner or admin to change your access in Company settings.</Empty></Page>;
  return <Inner key={slug} slug={slug} enabled={config[d.id]?.enabled !== false} />;
}
function Inner({ slug, enabled }: { slug: string; enabled: boolean }) {
  const { dark } = useTheme(), d = bySlug[slug], { company, canWrite, time } = useApp(), nav = useNavigate(), [tab, setTab] = useState<typeof TABS[number]>("Overview"), [ask, setAsk] = useState(false), [text, setText] = useState("");
  const records = useRows<Row[]>(["records", d.id], (c) => supabase.from("business_records").select("id, data, is_demo").eq("company_id", c).eq("department_id", d.id).order("created_at").limit(1000));
  const tasks = useRows<Task[]>(["tasks", "dept", d.id], (c) => supabase.from("tasks").select("*").eq("company_id", c).eq("department_id", d.id).order("created_at", { ascending: false }).limit(200), { every: 5000 });
  const reports = useRows<DeptReport[]>(["dept-reports", d.id], (c) => supabase.from("department_reports").select("*").eq("company_id", c).eq("department_id", d.id).eq("superseded", false).order("created_at", { ascending: false }).limit(100));
  const send = useAction(() => call<{ command_id: string }>("orchestrator", { action: "submit", company_id: company.id, text, departments: [slug] }), { then: (r) => nav(`/commands/${r.command_id}`) });
  const now = runDepartment(slug, { company, params: {}, intent: "overview", kind: "work", command: "", objective: "", records: records.data?.map((r) => r.data) ?? [], reports: {}, missing: [], excerpts: [], today: new Date().toISOString().slice(0, 10) });
  const t = tasks.data ?? [], done = t.filter((x) => x.status === "completed"), open = t.filter((x) => !["completed", "failed", "cancelled"].includes(x.status)), conf = reports.data?.length ? Math.round(reports.data.reduce((s, r) => s + r.confidence, 0) / reports.data.length) : null, ok = done.filter((x) => ["passed", "approved"].includes(x.review_status)).length;
  return <Page title={d.name} intro={d.mission} actions={canWrite && <Button kind="primary" disabled={!enabled} onClick={() => setAsk(true)}>Give a task</Button>}>
    {!enabled && <p className="mb-5 rounded-md bg-amber-tint px-4 py-3 text-amber">This department is switched off. Commands skip it until you switch it on in its settings.</p>}
    <div role="tablist" aria-label="Department pages" className="mb-7 flex gap-1 overflow-x-auto border-b border-line">{TABS.filter((x) => dark || x !== "Conversation").map((x) => <button key={x} role="tab" type="button" aria-selected={tab === x} onClick={() => setTab(x)} className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 ${tab === x ? "border-blue font-semibold text-blue" : "border-transparent text-soft hover:text-ink"}`}>{x === "Register" ? d.register.title : x}</button>)}</div>
    {tab === "Overview" && <>
      {dark && <Pending id={d.id} />}
      <Load q={records}>{(r) => r.length ? <><Section title={`From the ${d.register.title.toLowerCase()}`}><Stats points={now.supporting_data} /><div className="mt-7"><ChartGrid series={now.series} /></div></Section>{!!now.findings.filter((f) => f.basis !== "template").length && <Section title="What the numbers say"><Findings items={now.findings.filter((f) => f.basis !== "template")} />{now.risks.map((x, i) => <p key={i} className="mt-2.5 max-w-prose"><span className="mr-2">{x.text}</span><Severity level={x.severity} /></p>)}</Section>}</> : <Section title={d.register.title}><Empty title={`${d.register.title} is empty`}><p>{d.register.help}</p>{canWrite && <Button className="mt-3" onClick={() => setTab("Register")}>Add the first {d.register.entry}</Button>}</Empty></Section>}</Load>
      <Section title="Work for commands"><Stats points={[{ label: "Tasks completed", value: done.length }, { label: "Open tasks", value: open.length }, { label: "Failed", value: t.filter((x) => x.status === "failed").length }, { label: "Average confidence", value: conf === null ? "No reports yet" : `${conf}%` }, { label: "Passed the quality check", value: done.length ? `${ok} of ${done.length}` : "No tasks yet" }]} />{!!open.length && <div className="mt-5"><TaskTable tasks={open} /></div>}</Section>
      <div className="grid gap-x-12 md:grid-cols-2"><Section title="Responsibilities"><p className="mb-2 text-soft">{d.role}</p><ul className="list-disc space-y-1 pl-5">{d.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul></Section><Section title="Works with"><p className="mb-2 text-soft">Uses findings from</p><p>{d.needs.length ? d.needs.map((n) => bySlug[n].name).join(", ") : "No other department. It works from its own register and documents."}</p><p className="mb-2 mt-4 text-soft">Passes findings to</p><p>{Object.values(byId).filter((x) => x.needs.includes(slug)).map((x) => x.name).join(", ") || "You. It has the last word."}</p></Section></div>
    </>}
    {tab === "Conversation" && dark && <div className="flex h-[calc(100dvh-19rem)] min-h-96 flex-col"><Conversation department={slug} /></div>}
    {tab === "Register" && <Register slug={slug} q={records} />}
    {tab === "Tasks" && <Load q={tasks} what="tasks">{(x) => x.length ? <TaskTable tasks={x} /> : <Empty title="No tasks yet">Give this department a task, or send a command that needs it.</Empty>}</Load>}
    {tab === "Reports" && <Load q={reports} what="reports">{(x) => x.length ? <Table head={["Date", "Report", "Confidence", "Method"]}>{x.map((r) => <tr key={r.id}><td className="whitespace-nowrap">{time(r.created_at)}</td><td><Link className="hover:text-blue" to={`/tasks/${r.task_id}`}>{r.output.objective}</Link></td><td>{r.confidence}%</td><td className="whitespace-nowrap">{r.engine === "rules" ? "Rule-based" : "Rules and AI"}</td></tr>)}</Table> : <Empty title="No reports yet">Every finished task leaves a report here.</Empty>}</Load>}
    {tab === "Communication" && <Communication id={d.id} />}
    {tab === "Settings" && <DepartmentSettings id={d.id} />}
    {ask && <Modal title={`Give ${d.name} a task`} onClose={() => setAsk(false)}><Form onSubmit={() => send.mutate()}><Field label="What should it do?" hint="Only this department works on it."><textarea className="input" rows={3} maxLength={4000} placeholder={d.defaultObjective} value={text} onChange={(e) => setText(e.target.value)} /></Field><div className="mt-4 flex justify-end"><Button kind="primary" type="submit" busy={send.isPending} disabled={text.trim().length < 3}>Send task</Button></div></Form></Modal>}
  </Page>;
}
function Pending({ id }: { id: number }) {
  const q = useRows<{ id: string; title: string }[]>(["approvals", "dept", id], (c) => supabase.from("approvals").select("id, title").eq("company_id", c).eq("department_id", id).eq("status", "pending"), { every: 8000 });
  return q.data?.length ? <Section title="Waiting for your approval"><ul className="space-y-1.5">{q.data.map((a) => <li key={a.id}><Link className="link" to="/approvals">{a.title}</Link></li>)}</ul></Section> : null;
}
export function TaskTable({ tasks, department }: { tasks: Task[]; department?: boolean }) {
  const { day } = useApp();
  return <Table head={["ID", "Task", ...(department ? ["Department"] : []), "Priority", "Deadline", "Status"]}>{tasks.map((t) => <tr key={t.id}><td className="whitespace-nowrap text-soft">T-{t.number}</td><td className="min-w-56"><Link to={`/tasks/${t.id}`} className="hover:text-blue">{t.title}</Link></td>{department && <td>{deptName(t.department_id)}</td>}<td className="capitalize">{t.priority}</td><td className="whitespace-nowrap">{t.deadline ? day(t.deadline) : "None"}</td><td><Status value={t.status} /></td></tr>)}</Table>;
}
function Register({ slug, q }: { slug: string; q: ReturnType<typeof useRows<Row[]>> }) {
  const d = bySlug[slug], { company, canWrite } = useApp(), f = useFormat(), [edit, setEdit] = useState<Row | "new" | null>(null), [del, setDel] = useState<Row | null>(null), [v, setV] = useState<Rec>({}), [errors, setErrors] = useState<Record<string, string | null>>({});
  const save = useAction(async () => {
    const clean = Object.fromEntries(d.register.fields.map((x) => [x.key, v[x.key] === "" ? undefined : ["number", "money", "percent"].includes(x.type) && v[x.key] !== undefined ? Number(v[x.key]) : v[x.key]]).filter(([, x]) => x !== undefined)), data = d.register.auto ? d.register.auto(clean) : clean;
    const { error } = edit === "new" ? await supabase.from("business_records").insert({ company_id: company.id, department_id: d.id, data }) : await supabase.from("business_records").update({ data }).eq("id", (edit as Row).id);
    if (error) throw new Error("The entry could not be saved. Try again.");
  }, { done: "Entry saved", then: () => setEdit(null) });
  const remove = useAction(async () => { const { error } = await supabase.from("business_records").delete().eq("id", del!.id); if (error) throw new Error("The entry could not be deleted."); }, { done: "Entry deleted", then: () => setDel(null) });
  const open = (r: Row | "new") => { setV(r === "new" ? {} : r.data); setErrors({}); setEdit(r); };
  const submit = () => { const e = Object.fromEntries(d.register.fields.map((x) => [x.key, checkField(x, v[x.key])])); setErrors(e); if (!Object.values(e).some(Boolean)) save.mutate(); };
  return <><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="max-w-prose text-soft">{d.register.help}</p>{canWrite && <Button kind="primary" onClick={() => open("new")}>Add {d.register.entry}</Button>}</div>
    <Load q={q} what="the register">{(rows) => rows.length ? <Table head={[...d.register.fields.map((x) => x.label), ""]}>{rows.map((r) => <tr key={r.id}>{d.register.fields.map((x) => <td key={x.key} className={x.type === "text" ? "min-w-40 max-w-72" : "whitespace-nowrap"}>{r.data[x.key] === undefined || r.data[x.key] === null ? <span className="text-soft">–</span> : ["number", "money", "percent"].includes(x.type) ? f(Number(r.data[x.key]), x.type === "money" ? "money" : x.type === "percent" ? "percent" : undefined) : String(r.data[x.key])}</td>)}<td className="whitespace-nowrap text-right">{canWrite && <><button type="button" className="link" onClick={() => open(r)}>Edit</button><button type="button" className="ml-3 text-red hover:underline" onClick={() => setDel(r)}>Delete</button></>}</td></tr>)}</Table> : <Empty title="No entries yet">Entries you add here feed this department's calculations and reports.</Empty>}</Load>
    {edit && <Modal title={`${edit === "new" ? "Add" : "Edit"} ${d.register.entry}`} onClose={() => setEdit(null)}><Form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>{d.register.fields.map((x) => { const p = { className: "input", value: String(v[x.key] ?? ""), onChange: (e: { target: { value: string } }) => setV({ ...v, [x.key]: e.target.value }) }; return <Field key={x.key} label={`${x.label}${x.type === "money" ? ` (${company.currency})` : ""}`} hint={x.hint ?? (x.required ? undefined : "Optional")} error={errors[x.key]}>{x.type === "select" ? <select {...p}><option value="">Choose…</option>{x.options!.map((o) => <option key={o}>{o}</option>)}</select> : <input {...p} type={x.type === "date" ? "date" : x.type === "month" ? "month" : x.type === "text" ? "text" : "number"} step="any" maxLength={300} />}</Field>; })}<div className="flex justify-end sm:col-span-2"><Button kind="primary" type="submit" busy={save.isPending}>Save entry</Button></div></Form></Modal>}
    {del && <Confirm title={`Delete this ${d.register.entry}?`} text="The entry is removed for good and no longer counts in the calculations." action="Delete entry" busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setDel(null)} />}
  </>;
}
function Communication({ id }: { id: number }) {
  const { time } = useApp(), q = useRows<Shared[]>(["shared", id], (c) => supabase.from("shared_items").select("*").eq("company_id", c).or(`from_department.eq.${id},to_department.eq.${id}`).order("id", { ascending: false }).limit(100));
  const log = useRows<Log[]>(["log", "dept", id], (c) => supabase.from("activity_logs").select("*").eq("company_id", c).eq("department_id", id).order("id", { ascending: false }).limit(30));
  return <><Section title="With other departments"><Load q={q}>{(x) => x.length ? <ul className="divide-y divide-line">{x.map((s) => <li key={s.id} className="grid gap-x-5 py-2.5 sm:grid-cols-[15rem_1fr_auto]"><span className="text-sm font-medium">{s.from_department === id ? `To ${deptName(s.to_department)}` : `From ${deptName(s.from_department)}`}<span className="block font-normal text-soft">{{ request: "Request", finding: "Finding", correction: "Correction" }[s.kind]}</span></span><span>{s.content}</span><Link className="link text-sm" to={`/tasks/${s.source_task_id}`}>{time(s.created_at)}</Link></li>)}</ul> : <p className="text-soft">Nothing was exchanged yet.</p>}</Load></Section>
    <Section title="With the central orchestrator"><Load q={log}>{(x) => x.length ? <ul className="divide-y divide-line">{x.map((l) => <li key={l.id} className="flex justify-between gap-5 py-2.5"><span>{l.message} <span className="text-soft">({l.action})</span></span><span className="whitespace-nowrap text-sm text-soft">{time(l.created_at)}</span></li>)}</ul> : <p className="text-soft">No messages yet.</p>}</Load></Section></>;
}
