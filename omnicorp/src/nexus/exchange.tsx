import { Link } from "react-router-dom";
import { byId } from "@engine/departments/index.ts";
import { Severity } from "../components/Output.tsx";
import { Button, deptName, Mark } from "../components/ui.tsx";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { Command, Report, Task } from "../lib/types.ts";
import type { Node } from "./Core.tsx";
import { useEffect, useRef } from "react";

/** One command with everything that happened to it. Polls only while it runs. */
export function useExchange(id: string | null) {
  const { canWrite } = useApp(), on = { enabled: !!id };
  const command = useRows<Command | null>(["command", id], () => supabase.from("commands").select("*").eq("id", id!).maybeSingle(), { ...on, every: 1200 }), c = command.data ?? null, live = c?.status === "running";
  const tasks = useRows<Task[]>(["command-tasks", id, c?.completed_at], () => supabase.from("tasks").select("*").eq("command_id", id!).order("stage").order("number"), { ...on, every: live ? 500 : false });
  const shared = useRows<{ id: number }[]>(["command-shared-ids", id, c?.completed_at], () => supabase.from("shared_items").select("id").eq("command_id", id!).limit(500), { ...on, every: live ? 1500 : false });
  const report = useRows<Report[]>(["command-reports", id, c?.completed_at], () => supabase.from("company_reports").select("*").eq("command_id", id!).eq("type", "full").order("created_at", { ascending: false }).limit(1), { enabled: !!id && c?.status === "completed" });
  // Continues the work if a server worker stopped half-way.
  useEffect(() => { if (!live || !canWrite) return; const t = setInterval(() => void call("orchestrator", { action: "run", command_id: id }).catch(() => {}), 10000); return () => clearInterval(t); }, [live, id, canWrite]);
  return { c, live, tasks: tasks.data ?? [], shared: shared.data?.length ?? 0, report: report.data?.[0] ?? null, error: command.error, missing: command.data === null };
}
export type Exchange = ReturnType<typeof useExchange>;

const NODE: Record<string, Node> = { pending: "waiting", waiting: "waiting", analyzing: "working", in_progress: "working", under_review: "working", needs_approval: "alert", completed: "done", failed: "alert", cancelled: "idle" };
const RANK: Node[] = ["idle", "done", "waiting", "lit", "alert", "working"];
export function nodesOf(tasks: Pick<Task, "department_id" | "status">[]): Record<string, Node> {
  const out: Record<string, Node> = {};
  for (const t of tasks) { const s = byId[t.department_id].slug, n = NODE[t.status]; if (!out[s] || RANK.indexOf(n) > RANK.indexOf(out[s])) out[s] = n; }
  return out;
}

const took = (a?: string | null, b?: string | null) => { if (!a || !b) return ""; const s = Math.max(0, (Date.parse(b) - Date.parse(a)) / 1000); return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`; };
/** The six steps of a command. Every state and time comes from the database, never from a timer. */
export function Sequence({ x }: { x: Exchange }) {
  const { c, tasks } = x; if (!c) return null;
  const started = tasks.map((t) => t.started_at).filter(Boolean).sort()[0], ends = tasks.map((t) => t.completed_at).filter(Boolean).sort(), done = tasks.filter((t) => t.status === "completed").length, over = !!tasks.length && tasks.every((t) => ["completed", "failed", "cancelled"].includes(t.status)), ask = tasks.filter((t) => t.status === "needs_approval").length, now = tasks.filter((t) => ["analyzing", "in_progress", "under_review"].includes(t.status)), n = new Set(tasks.map((t) => t.department_id)).size, stopped = ["failed", "cancelled"].includes(c.status), broken = tasks.filter((t) => t.status === "failed").length;
  const steps: { t: string; d: string; s: string; at?: string }[] = [
    { t: "Command received", d: "", s: "completed" },
    { t: "Request analyzed", d: c.plan.label, s: "completed" },
    { t: "Departments activated", d: c.status === "planned" ? `${n} planned, waiting for your start` : `${n} ${n === 1 ? "department" : "departments"}`, s: started ? "completed" : c.status === "planned" ? "needs_approval" : stopped ? "cancelled" : "running", at: took(c.created_at, started) },
    { t: "Departments collaborate", d: over ? `${x.shared} exchanges, ${done} of ${tasks.length} tasks completed` : ask ? `${ask} ${ask === 1 ? "result needs" : "results need"} your approval` : now.length ? now.map((t) => deptName(t.department_id)).join(", ") : `${done} of ${tasks.length} tasks completed`, s: over ? (broken ? "failed" : "completed") : ask ? "needs_approval" : stopped ? "cancelled" : started ? "running" : "waiting", at: over ? took(started, ends[ends.length - 1]) : "" },
    { t: "Results collected", d: over && broken ? `${broken} without a result` : "", s: over ? (done ? "completed" : c.status === "failed" ? "failed" : "cancelled") : stopped ? "cancelled" : "waiting" },
    { t: "Final report presented", d: "", s: c.status === "completed" ? "completed" : c.status === "failed" ? "failed" : c.status === "cancelled" ? "cancelled" : over ? "running" : "waiting", at: c.status === "completed" ? took(c.created_at, c.completed_at) : "" },
  ];
  return <ol className="space-y-1.5" aria-live="polite">{steps.map((s) => <li key={s.t} className={`grid grid-cols-[auto_1fr_auto] items-baseline gap-x-2.5 text-sm ${s.s === "waiting" ? "opacity-45" : ""}`}><span className="translate-y-0.5"><Mark status={s.s} /></span><span><span className="font-medium">{s.t}</span>{s.d && <span className="text-soft">. {s.d}</span>}</span><span className="text-xs text-soft">{s.at}</span></li>)}</ol>;
}
export function Answer({ x, brief }: { x: Exchange; brief?: boolean }) {
  const { departments, canWrite } = useApp(), { c, report: r } = x, start = useAction(() => call("orchestrator", { action: "start", command_id: c!.id }));
  if (!c) return null;
  if (c.status === "planned") return <div className="flex flex-wrap items-center gap-3"><p>The plan is ready.</p>{canWrite && <Button kind="primary" busy={start.isPending} onClick={() => start.mutate()}>Start the work</Button>}<Link className="link" to={`/commands/${c.id}`}>Look at the plan</Link></div>;
  if (c.status === "failed") return <p className="text-red">{c.error ?? "This command failed."} <Link className="underline" to={`/commands/${c.id}`}>See what happened</Link></p>;
  if (c.status === "cancelled") return <p className="text-soft">This command was cancelled.</p>;
  if (c.status === "running") return x.tasks.some((t) => t.status === "needs_approval") ? <p>I need your decision to continue. <Link className="link" to="/approvals">Open the decision center</Link></p> : null;
  if (!r) return departments ? <p>The departments have finished. <Link className="link" to={`/commands/${c.id}`}>Open the results you may see</Link></p> : null;
  const k = r.content, open = k.unresolved.filter((u) => u.param).length;
  return <div className="unfold space-y-3"><div className="space-y-1.5 leading-relaxed">{k.summary.slice(0, brief ? 3 : 9).map((s, i) => <p key={i} className={i ? "text-ink/85" : "text-[1.08rem] font-medium"}>{s}</p>)}</div>
    {!brief && !!k.recommendations.length && <div><h3 className="mb-1.5 font-semibold">Recommended next</h3><ul className="space-y-1.5">{k.recommendations.slice(0, 4).map((a, i) => <li key={i}>{a.text} <Severity level={a.priority} /></li>)}</ul></div>}
    <p className="flex flex-wrap gap-x-5 gap-y-1"><Link className="link" to={`/reports/${r.id}`}>Open the full report</Link><Link className="link" to={`/commands/${c.id}`}>{open ? `Answer ${open} open ${open === 1 ? "question" : "questions"}` : "Inspect the departments"}</Link></p>
    <p className="text-xs text-soft">{r.engine === "rules" ? "Rule-based result. No AI model was used." : "Rule-based calculation with AI analysis."}</p></div>;
}

interface Speech { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: (e: { error: string }) => void; start(): void; stop(): void }
/** Dictation with the browser's own speech recognition. Not every browser has it. */
export function useVoice(onText: (t: string) => void, onProblem: (t: string) => void, on: boolean, setOn: (v: boolean) => void) {
  const rec = useRef<Speech | null>(null), w = window as unknown as Record<string, new () => Speech>, Kind = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  useEffect(() => () => rec.current?.stop(), []);
  return { available: !!Kind, toggle: () => {
    if (on) return rec.current?.stop();
    const r = (rec.current = new Kind()); r.lang = navigator.language; r.interimResults = true;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(""));
    r.onend = () => setOn(false); r.onerror = (e) => { setOn(false); if (!["aborted", "no-speech"].includes(e.error)) onProblem(e.error === "not-allowed" ? "The browser has no permission to use the microphone." : "Voice input is not available right now. Type your command instead."); };
    try { r.start(); setOn(true); } catch { onProblem("Voice input could not start."); }
  } };
}
