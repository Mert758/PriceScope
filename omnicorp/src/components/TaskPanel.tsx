import { useState } from "react";
import { Link } from "react-router-dom";
import { byId, DEPARTMENTS } from "@engine/departments/index.ts";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { Approval, Dep, DeptReport, Priority, Step, Task } from "../lib/types.ts";
import { Output } from "./Output.tsx";
import { Button, Confirm, deptName, Field, Form, isLive, Load, Mark, Modal, Problem, Status } from "./ui.tsx";

const EDITABLE = ["pending", "waiting", "needs_approval", "failed"];
export function TaskPanel({ task: t, tasks, inCommand }: { task: Task; tasks?: Task[]; inCommand?: boolean }) {
  const { canWrite, canManage, config, departments, day, time } = useApp(), live = isLive(t.status), [open, setOpen] = useState<"edit" | "retry" | "move" | "cancel" | null>(null);
  const every = live || ["pending", "waiting"].includes(t.status) ? 1500 : false;
  const steps = useRows<Step[]>(["steps", t.id, t.status], () => supabase.from("subtasks").select("*").eq("task_id", t.id).order("position"), { every });
  const report = useRows<DeptReport[]>(["output", t.id, t.status, t.completed_at], () => supabase.from("department_reports").select("*").eq("task_id", t.id).eq("superseded", false).order("created_at", { ascending: false }).limit(1), { every });
  const deps = useRows<Dep[]>(["deps", t.id], () => supabase.from("task_dependencies").select("task_id, depends_on").eq("task_id", t.id));
  const needed = useRows<Pick<Task, "id" | "number" | "department_id" | "status">[]>(["needed", t.id, deps.data?.length ?? 0], () => supabase.from("tasks").select("id, number, department_id, status").in("id", deps.data?.map((d) => d.depends_on) ?? []), { enabled: !!deps.data?.length && !tasks });
  const before = (tasks ?? needed.data ?? []).filter((x) => deps.data?.some((d) => d.depends_on === x.id));
  const approval = useRows<Approval[]>(["task-approval", t.id, t.status], () => supabase.from("approvals").select("*").eq("task_id", t.id).eq("status", "pending"), { enabled: t.status === "needs_approval" });
  const [title, setTitle] = useState(t.title), [description, setDescription] = useState(t.description), [priority, setPriority] = useState<Priority>(t.priority), [deadline, setDeadline] = useState(t.deadline ?? ""), [note, setNote] = useState(""), [dept, setDept] = useState("");
  const close = () => setOpen(null), act = (done: string) => ({ done, then: close });
  const edit = useAction(() => call("orchestrator", { action: "task_update", task_id: t.id, title, description, priority, deadline: deadline || null }), act("Changes saved"));
  const cancel = useAction(() => call("orchestrator", { action: "task_cancel", task_id: t.id }), act("Task cancelled"));
  const retry = useAction(() => call("orchestrator", { action: "task_retry", task_id: t.id, note }), act("The department is working on it again"));
  const move = useAction(() => call("orchestrator", { action: "task_reassign", task_id: t.id, department_id: Number(dept) }), act("Task moved"));
  const decide = useAction((approve: boolean) => call("orchestrator", { action: "decide_approval", approval_id: approval.data![0].id, approve }), { done: "Decision saved" });
  const ended = ["completed", "failed", "cancelled"].includes(t.status), d = byId[t.department_id], out = report.data?.[0];
  return <div>
    <p className="text-sm text-soft"><Link className="link" to={`/departments/${d.slug}`}>{d.name}</Link>, T-{t.number}</p>
    <h3 className="mt-0.5 text-lg font-semibold leading-snug">{t.title}</h3>
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm"><Status value={t.status} /><span className="text-soft">{t.priority[0].toUpperCase() + t.priority.slice(1)} priority</span>{t.deadline && <span className="text-soft">Due {day(t.deadline)}</span>}{t.review_status !== "not_reviewed" && <span className={t.review_status === "flagged" ? "font-medium text-amber" : "text-soft"}>Quality check: {t.review_status}</span>}</div>
    {canWrite && <div className="mt-3 flex flex-wrap gap-2">
      {t.status === "needs_approval" && canManage && !!approval.data?.length && <><Button kind="primary" busy={decide.isPending} onClick={() => decide.mutate(true)}>Approve result</Button><Button kind="danger" disabled={decide.isPending} onClick={() => decide.mutate(false)}>Reject</Button></>}
      {(ended || t.status === "needs_approval") && t.kind === "work" && <Button onClick={() => setOpen("retry")}>Request changes</Button>}
      {EDITABLE.includes(t.status) && <Button onClick={() => setOpen("edit")}>Edit</Button>}
      {EDITABLE.includes(t.status) && t.kind === "work" && <Button onClick={() => setOpen("move")}>Reassign</Button>}
      {!ended && <Button kind="danger" onClick={() => setOpen("cancel")}>Cancel task</Button>}
    </div>}
    {t.error && <div className="mt-3"><Problem error={t.status === "failed" ? `This task failed: ${t.error}` : `The first attempt failed and will be repeated: ${t.error}`} /></div>}
    {t.description && t.description.replace(/\.$/, "") !== t.title && <p className="mt-3 max-w-prose">{t.description}</p>}
    {t.revision_note && <p className="mt-3 max-w-prose rounded-md bg-amber-tint px-3 py-2">Requested change: {t.revision_note}</p>}
    <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]"><dt className="text-soft">Created</dt><dd>{time(t.created_at)}</dd>{t.completed_at && <><dt className="text-soft">Finished</dt><dd>{time(t.completed_at)}</dd></>}{!!before.length && <><dt className="text-soft">Builds on</dt><dd>{before.map((x) => deptName(x.department_id)).join(", ")}</dd></>}{!inCommand && <><dt className="text-soft">Command</dt><dd><Link className="link" to={`/commands/${t.command_id}`}>Open the command</Link></dd></>}</dl>
    {!!steps.data?.length && <><h4 className="mb-2 mt-6 font-semibold">Work steps</h4><ul className="space-y-1.5 text-sm">{steps.data.map((s, i) => { const now = live && s.status === "pending" && !steps.data!.slice(0, i).some((x) => x.status === "pending"); return <li key={s.id} className="flex gap-2.5"><span className="mt-1"><Mark status={now ? "in_progress" : s.status === "done" ? "completed" : s.status === "skipped" ? "cancelled" : s.status} /></span><span><span className="font-medium">{s.title}</span>{s.detail && <span className="text-soft">. {s.detail}</span>}</span></li>; })}</ul></>}
    {!!t.review_notes.filter((n) => n.type !== "missing").length && <><h4 className="mb-2 mt-6 font-semibold">Quality check notes</h4><ul className="max-w-prose list-disc space-y-1 pl-5">{t.review_notes.filter((n) => n.type !== "missing").map((n, i) => <li key={i}>{n.text}</li>)}</ul></>}
    <div className="mt-6 border-t border-line pt-5">{out ? <Output o={out.output} engine={out.engine} /> : <Load q={report} what="the report">{() => <p className="text-soft">{t.status === "waiting" ? "Waits until the departments it builds on have finished." : ended ? "This task has no report." : "The report appears here when the department has finished."}</p>}</Load>}</div>
    {open === "edit" && <Modal title={`Edit T-${t.number}`} onClose={close}><Form className="space-y-3" onSubmit={() => edit.mutate()}><Field label="Title"><input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Description"><textarea className="input" rows={4} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field><div className="grid gap-3 sm:grid-cols-2"><Field label="Priority"><select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select></Field><Field label="Deadline"><input type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field></div><div className="flex justify-end"><Button kind="primary" type="submit" busy={edit.isPending} disabled={!title.trim()}>Save changes</Button></div></Form></Modal>}
    {open === "retry" && <Modal title="Request changes" onClose={close}><Form onSubmit={() => retry.mutate()}><p className="mb-3">{d.name} works on this again, and so do the departments that build on it.</p><Field label="What should change?" hint="Numbers such as “budget 80,000 EUR” are used in the calculation. Other wishes are passed to the AI model when one is connected."><textarea className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field><div className="mt-4 flex justify-end"><Button kind="primary" type="submit" busy={retry.isPending}>Request changes</Button></div></Form></Modal>}
    {open === "move" && <Modal title="Reassign task" onClose={close}><Form onSubmit={() => move.mutate()}><Field label="Department"><select className="input" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">Choose…</option>{DEPARTMENTS.filter((x) => x.id !== t.department_id && config[x.id]?.enabled && (!departments || departments.includes(x.id))).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field><div className="mt-4 flex justify-end"><Button kind="primary" type="submit" busy={move.isPending} disabled={!dept}>Reassign task</Button></div></Form></Modal>}
    {open === "cancel" && <Confirm title="Cancel this task?" text="Departments that build on it continue without this result and say so in their reports." action="Cancel task" busy={cancel.isPending} onYes={() => cancel.mutate()} onClose={close} />}
  </div>;
}
