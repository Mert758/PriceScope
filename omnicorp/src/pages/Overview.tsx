import { Link, useNavigate } from "react-router-dom";
import { byId } from "@engine/departments/index.ts";
import { DEMO_COMMAND } from "@engine/demo.ts";
import { runDepartment } from "@engine/run.ts";
import type { Rec } from "@engine/types.ts";
import { ChartGrid, Stats } from "../components/Charts.tsx";
import { CommandBox } from "../components/CommandBox.tsx";
import { Button, deptName, Empty, Load, Progress, Section, Status } from "../components/ui.tsx";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { Approval, Command, DeptReport, Project, Report, Task } from "../lib/types.ts";

type Slim = Pick<Task, "id" | "status" | "department_id" | "command_id" | "project_id" | "deadline" | "title" | "completed_at">;
export function Overview() {
  const { user, company, ai, time, canWrite } = useApp(), nav = useNavigate(), today = new Date().toISOString().slice(0, 10);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: company.time_zone }).format(new Date()));
  const tasks = useRows<Slim[]>(["tasks", "slim"], (c) => supabase.from("tasks").select("id, status, department_id, command_id, project_id, deadline, title, completed_at").eq("company_id", c).order("created_at", { ascending: false }).limit(1000), { every: 10000 });
  const commands = useRows<Command[]>(["commands", "recent"], (c) => supabase.from("commands").select("*").eq("company_id", c).order("created_at", { ascending: false }).limit(5), { every: 10000 });
  const projects = useRows<Project[]>(["projects"], (c) => supabase.from("projects").select("*").eq("company_id", c).order("created_at", { ascending: false }).limit(500));
  const reports = useRows<Report[]>(["reports", "latest"], (c) => supabase.from("company_reports").select("*").eq("company_id", c).order("created_at", { ascending: false }).limit(1));
  const approvals = useRows<Approval[]>(["approvals", "all"], (c) => supabase.from("approvals").select("*").eq("company_id", c).order("created_at", { ascending: false }).limit(50));
  const records = useRows<{ department_id: number; data: Rec }[]>(["records", "ceo"], (c) => supabase.from("business_records").select("department_id, data").eq("company_id", c).in("department_id", [1, 2]).order("created_at").limit(1000));
  const risky = useRows<DeptReport[]>(["reports", "risks"], (c) => supabase.from("department_reports").select("*").eq("company_id", c).eq("superseded", false).order("created_at", { ascending: false }).limit(60));
  const demo = useAction(() => call<{ command_id: string }>("orchestrator", { action: "demo_command", company_id: company.id }), { then: (r) => nav(`/commands/${r.command_id}`) });

  const rec = (id: number) => (records.data ?? []).filter((r) => r.department_id === id).map((r) => r.data);
  // Business figures come from the Finance register with the same formulas the department uses.
  const fin = rec(2).length ? runDepartment("finance", { company, params: {}, intent: "overview", kind: "work", command: "", objective: "", records: rec(2), reports: {}, missing: [], excerpts: [], today }) : null;
  const t = tasks.data ?? [], open = t.filter((x) => !["completed", "failed", "cancelled"].includes(x.status)), waiting = (approvals.data ?? []).filter((a) => a.status === "pending"), late = open.filter((x) => x.deadline && x.deadline < today), failed = t.filter((x) => x.status === "failed");
  const seen = new Set<number>(), newest = (risky.data ?? []).filter((r) => !seen.has(r.department_id) && seen.add(r.department_id));
  const warnings = [...newest.flatMap((r) => r.output.risks.filter((x) => x.severity === "high").map((x) => ({ text: x.text, to: `/tasks/${r.task_id}`, who: deptName(r.department_id) }))), ...(late.length ? [{ text: `${late.length} ${late.length === 1 ? "task is" : "tasks are"} past the deadline.`, to: "/tasks", who: "Tasks" }] : []), ...(failed.length ? [{ text: `${failed.length} ${failed.length === 1 ? "task" : "tasks"} failed.`, to: "/tasks", who: "Tasks" }] : [])];
  const decisions = [...rec(1).map((r) => ({ text: String(r.decision ?? ""), date: String(r.date ?? ""), state: String(r.status ?? "") })), ...(approvals.data ?? []).filter((a) => a.decided_at).map((a) => ({ text: a.title, date: a.decided_at!.slice(0, 10), state: a.status === "approved" ? "Approved" : "Rejected" }))].filter((d) => d.text).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const activity = Object.values(byId).map((d) => ({ d, open: open.filter((x) => x.department_id === d.id).length, done: t.filter((x) => x.department_id === d.id && x.status === "completed").length })).filter((x) => x.open || x.done).sort((a, b) => b.open - a.open || b.done - a.done);
  const online = !tasks.error && tasks.isSuccess;
  return <>
    <div className="bg-navy pb-9 pt-8 text-white"><div className="mx-auto max-w-6xl px-4 sm:px-8">
      <p className="text-sm text-mist" role="status">{online ? <><span className="mr-2 inline-block size-2 rounded-full bg-[#46c98b]" />System online. {ai.enabled ? ai.status === "offline" ? "The AI model is offline, so departments work rule-based." : `AI model ${ai.model} is on.` : "Departments work rule-based; no AI model is on."}</> : tasks.error ? "The database cannot be reached." : "Connecting…"}</p>
      <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}{user.name ? `, ${user.name.split(" ")[0]}` : ""}.<br /><span className="font-normal text-mist">What should your company work on today?</span></h1>
      <div className="mt-6"><CommandBox /></div>
      {company.is_demo && canWrite && <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-navy-3 p-4"><p className="max-w-xl">See the whole process with sample numbers: <span className="text-mist">“{DEMO_COMMAND}”</span></p><Button kind="light" busy={demo.isPending} onClick={() => demo.mutate()}>Run the demonstration</Button></div>}
    </div></div>
    <div className="mx-auto max-w-6xl px-4 py-9 sm:px-8">
      <dl className="mb-9 grid grid-cols-2 gap-6 sm:grid-cols-4">{([["Active projects", projects.data?.filter((p) => p.status === "active").length, "/projects"], ["Completed projects", projects.data?.filter((p) => p.status === "completed").length, "/projects"], ["Open tasks", tasks.data && open.length, "/tasks"], ["Waiting for approval", approvals.data && waiting.length, "/approvals"]] as const).map(([l, v, to]) => <div key={l}><dt className="text-soft">{l}</dt><dd className="text-3xl font-semibold"><Link to={to} className="hover:text-blue">{v ?? "…"}</Link></dd></div>)}</dl>
      <Section title="Executive summary" aside={reports.data?.[0] && <Link className="link" to={`/reports/${reports.data[0].id}`}>Open the full report</Link>}><Load q={reports}>{(r) => r[0] ? <div className="max-w-prose space-y-2 text-[1.05rem] leading-relaxed"><p className="text-sm text-soft">From “{r[0].title}”, {time(r[0].created_at)}</p>{r[0].content.summary.map((s, i) => <p key={i}>{s}</p>)}</div> : <Empty title="No report yet">The summary of your newest report appears here after the first command.</Empty>}</Load></Section>
      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Warnings">{warnings.length ? <ul className="divide-y divide-line">{warnings.slice(0, 6).map((w, i) => <li key={i} className="py-2.5 first:pt-0"><Link to={w.to} className="hover:text-blue">{w.text}</Link> <span className="text-sm text-soft">{w.who}</span></li>)}</ul> : <p className="text-soft">No department reports a high risk.</p>}</Section>
        <Section title="Approval requests" aside={<Link className="link" to="/approvals">All approvals</Link>}>{waiting.length ? <ul className="divide-y divide-line">{waiting.slice(0, 5).map((a) => <li key={a.id} className="py-2.5 first:pt-0"><Link to="/approvals" className="hover:text-blue">{a.title}</Link> <span className="text-sm text-soft">{deptName(a.department_id)}</span></li>)}</ul> : <p className="text-soft">Nothing waits for your decision.</p>}</Section>
        <Section title="Recent commands" aside={<Link className="link" to="/command">All commands</Link>}><Load q={commands}>{(c) => c.length ? <ul className="divide-y divide-line">{c.map((x) => { const mine = t.filter((y) => y.command_id === x.id); return <li key={x.id} className="py-2.5 first:pt-0"><div className="flex justify-between gap-4"><Link to={`/commands/${x.id}`} className="line-clamp-2 hover:text-blue">{x.text}</Link><Status value={x.status} /></div>{x.status === "running" && <Progress done={mine.filter((y) => y.status === "completed").length} total={mine.length} />}</li>; })}</ul> : <p className="text-soft">No commands yet.</p>}</Load></Section>
        <Section title="Recent decisions" aside={<Link className="link" to="/departments/ceo">Decision log</Link>}>{decisions.length ? <ul className="divide-y divide-line">{decisions.map((d, i) => <li key={i} className="flex justify-between gap-4 py-2.5 first:pt-0"><span>{d.text}</span><span className="whitespace-nowrap text-sm text-soft">{d.state}</span></li>)}</ul> : <p className="text-soft">Record decisions in the CEO Office.</p>}</Section>
      </div>
      <Section title="Business performance" aside={<Link className="link" to="/departments/finance">Finance</Link>}>{fin ? <><Stats points={fin.supporting_data} /><div className="mt-7"><ChartGrid series={fin.series} /></div></> : <Empty title="No figures yet">Add months to the <Link className="link" to="/departments/finance">monthly ledger in Finance</Link> to see margins, cash and a forecast.</Empty>}</Section>
      <Section title="Department activity">{activity.length ? <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">{activity.map(({ d, open, done }) => <li key={d.id} className="flex justify-between gap-3 border-b border-line py-2"><Link className="hover:text-blue" to={`/departments/${d.slug}`}>{d.name}</Link><span className="text-sm text-soft">{open ? `${open} open, ` : ""}{done} done</span></li>)}</ul> : <p className="text-soft">Departments appear here once they have worked on a command.</p>}</Section>
    </div></>;
}
