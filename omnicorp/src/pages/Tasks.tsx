import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { TaskPanel } from "../components/TaskPanel.tsx";
import { Empty, Load, Page, statusLabel } from "../components/ui.tsx";
import { supabase, useRows } from "../lib/app.tsx";
import type { Task } from "../lib/types.ts";
import { TaskTable } from "./Department.tsx";
const STATUSES = ["pending", "waiting", "analyzing", "in_progress", "under_review", "needs_approval", "completed", "failed", "cancelled"];
export default function Tasks() { const { id } = useParams(); return id ? <One id={id} /> : <All />; }
function One({ id }: { id: string }) {
  const q = useRows<Task | null>(["task", id], () => supabase.from("tasks").select("*").eq("id", id).maybeSingle(), { every: 3000 });
  return <div className="mx-auto max-w-4xl px-4 py-7 sm:px-8"><Link className="link mb-4 inline-block text-sm" to="/tasks">All tasks</Link><Load q={q} what="the task">{(t) => t ? <TaskPanel key={t.id} task={t} /> : <Empty title="Task not found">It may have been replaced when the command ran again.</Empty>}</Load></div>;
}
function All() {
  const [status, setStatus] = useState("open"), [dept, setDept] = useState(""), [search, setSearch] = useState(""), [page, setPage] = useState(0), size = 50;
  const q = useRows<Task[]>(["tasks", "list", status, dept, search, page], (c) => {
    let x = supabase.from("tasks").select("*").eq("company_id", c).order("created_at", { ascending: false }).range(page * size, page * size + size);
    if (status === "open") x = x.not("status", "in", "(completed,failed,cancelled)"); else if (status) x = x.eq("status", status);
    if (dept) x = x.eq("department_id", Number(dept));
    if (search.trim()) x = x.ilike("title", `%${search.trim().replace(/[%_\\]/g, "\\$&")}%`);
    return x;
  }, { every: 5000 });
  const change = (f: (v: string) => void) => (e: { target: { value: string } }) => { f(e.target.value); setPage(0); };
  return <Page title="Tasks" intro="Every piece of work the departments did, do or will do."><div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]"><input className="input" type="search" aria-label="Search tasks" placeholder="Search tasks" value={search} onChange={change(setSearch)} /><select className="input" aria-label="Status" value={status} onChange={change(setStatus)}><option value="open">Open tasks</option><option value="">All tasks</option>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select><select className="input" aria-label="Department" value={dept} onChange={change(setDept)}><option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
    <Load q={q} what="tasks">{(t) => <>{t.length ? <TaskTable tasks={t.slice(0, size)} department /> : <Empty title={status === "open" ? "No open tasks" : "No task matches"}>{status === "open" ? <>Send a command, or <button type="button" className="link" onClick={() => setStatus("")}>show finished tasks</button>.</> : "Change the filters to see more."}</Empty>}{(page > 0 || t.length > size) && <div className="mt-4 flex gap-4"><button type="button" className="link disabled:opacity-40" disabled={!page} onClick={() => setPage(page - 1)}>Newer</button><button type="button" className="link disabled:opacity-40" disabled={t.length <= size} onClick={() => setPage(page + 1)}>Older</button></div>}</>}</Load></Page>;
}
