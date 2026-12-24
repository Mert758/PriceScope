import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { DEMO_COMMAND } from "@engine/demo.ts";
import { useCommand } from "../components/CommandBox.tsx";
import { deptName } from "../components/ui.tsx";
import { supabase, useAction, useApp, useRefresh, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import type { Command, Log, Task } from "../lib/types.ts";
import { CommandBar } from "./CommandBar.tsx";
import { Core, type Node } from "./Core.tsx";
import { Answer, nodesOf, Sequence, useExchange } from "./exchange.tsx";

export const hourIn = (tz: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date()));
export const greeting = (tz: string) => { const h = hourIn(tz); return `Good ${h < 5 || h >= 18 ? "evening" : h < 12 ? "morning" : "afternoon"}`; };

export function NexusHome() {
  const { company, user, canWrite } = useApp(), nav = useNavigate(), [focus, setFocus] = useState<string | null>(null), [listening, setListening] = useState(false), [feed, setFeed] = useState(false);
  const mood = useCallback((v: boolean) => setListening(v), []), c = useCommand("", { sent: setFocus });
  // Work started anywhere, also by a colleague, shows up in the core.
  const running = useRows<Pick<Command, "id">[]>(["commands", "running"], (id) => supabase.from("commands").select("id").eq("company_id", id).eq("status", "running").order("created_at", { ascending: false }).limit(1), { every: 5000 });
  useEffect(() => { if (!focus && running.data?.[0]) setFocus(running.data[0].id); }, [running.data, focus]);
  const x = useExchange(focus), demo = useAction(() => call<{ command_id: string }>("orchestrator", { action: "demo_command", company_id: company.id }), { then: (r) => setFocus(r.command_id) });
  const refresh = useRefresh(); useEffect(() => { if (x.c?.completed_at) void refresh(); }, [x.c?.completed_at, refresh]);
  const typing = c.text.trim().length > 3, nodes: Record<string, Node> = useMemo(() => typing ? Object.fromEntries([...c.lit].map((s) => [s, "lit" as const])) : nodesOf(x.tasks), [typing, c.lit, x.tasks]);
  const working = x.tasks.filter((t) => ["analyzing", "in_progress", "under_review"].includes(t.status)), state = x.live || c.send.isPending ? "work" : listening ? "listen" : "rest";
  const line = typing ? c.note : x.live ? (working.length ? `${working.map((t) => deptName(t.department_id)).join(", ")} ${working.length === 1 ? "is" : "are"} working.` : "Handing over to the next departments.") : x.c ? "" : `${greeting(company.time_zone)}${user.name ? `, ${user.name.split(" ")[0]}` : ""}. All departments are standing by.`;
  return <div className="relative grid min-h-[calc(100dvh-7.5rem)] grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto] md:h-[calc(100dvh-3.75rem)] md:min-h-[34rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
    <h1 className="sr-only">Command Center</h1>
    <section aria-label="AI core" className="relative flex min-h-0 flex-col">
      <div className="relative min-h-[17rem] flex-1 sm:min-h-[20rem]"><div className="absolute inset-0"><Core nodes={nodes} mood={state} pulse={`${c.text}|${x.c?.status}|${x.tasks.filter((t) => t.status === "completed").length}`} onPick={(s) => typing ? c.toggle(s) : nav(`/departments/${s}`)} label={typing ? c.note : `${working.length} of ${DEPARTMENTS.length} departments are working`} /></div>
        <button type="button" onClick={() => setFeed(!feed)} aria-expanded={feed} className="absolute right-4 top-3 hidden rounded border border-navy-3 bg-navy/80 px-3 py-1.5 text-sm text-mist hover:text-ink sm:block xl:hidden">{feed ? "Hide live activity" : "Live activity"}</button></div>
      <p className="mx-auto min-h-7 max-w-3xl px-5 pb-2 text-center text-[1.05rem] text-mist" aria-live="polite">{line}</p>
      {x.c && !typing && <div key={x.c.id} className="arrive mx-auto mb-3 w-full max-w-4xl px-4"><div className="holo rail max-h-[42vh] overflow-y-auto p-4"><div className="mb-3 flex items-start justify-between gap-4"><p className="font-semibold">{x.c.text}</p><button type="button" aria-label="Clear from the command center" className="px-1 text-lg leading-none text-soft hover:text-ink" onClick={() => setFocus(null)} hidden={x.live}>×</button></div><div className="grid gap-x-8 gap-y-4 md:grid-cols-[19rem_1fr]"><Sequence x={x} /><div><Answer x={x} brief /></div></div></div></div>}
    </section>
    <aside aria-label="Live activity" className={`${feed ? "arrive absolute inset-y-0 right-0 z-20 w-80 bg-[#05080df2]" : "hidden"} min-h-0 border-l border-line xl:static xl:row-span-2 xl:block xl:w-auto xl:bg-transparent`}><LiveFeed /></aside>
    <div className="sticky bottom-14 z-10 bg-gradient-to-t from-[#05080d] from-60% to-transparent px-4 pb-3 pt-2 md:static md:pb-5"><div className="mx-auto max-w-4xl"><CommandBar c={c} templates onMood={mood} placeholder={`${greeting(company.time_zone)}. What would you like me to do?`} />{company.is_demo && canWrite && !x.c && !typing && <p className="mt-2 text-center text-sm text-soft">Fictional company. <button type="button" className="link" disabled={demo.isPending} onClick={() => demo.mutate()}>Run the demonstration: “{DEMO_COMMAND}”</button></p>}</div></div>
  </div>;
}

/** Events as they are written to the activity log, plus the tasks being worked on right now. */
export function LiveFeed() {
  const { time, departments } = useApp(), [dept, setDept] = useState("");
  const now = useRows<Pick<Task, "id" | "title" | "department_id" | "status">[]>(["tasks", "now"], (c) => supabase.from("tasks").select("id, title, department_id, status").eq("company_id", c).in("status", ["analyzing", "in_progress", "under_review", "needs_approval"]).limit(20), { every: 2000 });
  const log = useRows<Log[]>(["log", "live", dept], (c) => { const q = supabase.from("activity_logs").select("*").eq("company_id", c).order("id", { ascending: false }).limit(30); return dept ? q.eq("department_id", Number(dept)) : q; }, { every: 2500 });
  const active = (now.data ?? []).filter((t) => !dept || t.department_id === Number(dept));
  const color = (l: Log) => /fail|contradiction|reject|cancel|delet/.test(l.action) ? "bg-amber" : l.entity === "report" ? "bg-violet" : l.action === "completed" ? "bg-green" : "bg-blue";
  return <div className="flex h-full min-h-0 flex-col"><div className="flex items-center justify-between gap-3 px-4 py-3"><h2 className="font-semibold">Live activity</h2><select aria-label="Department" className="max-w-36 rounded border border-navy-3 bg-navy px-2 py-1 text-sm" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{DEPARTMENTS.filter((d) => !departments || departments.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
    <div className="rail min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {active.map((t) => <Link key={t.id} to={t.status === "needs_approval" ? "/approvals" : `/tasks/${t.id}`} className="arrive mb-2 block border-l-2 border-blue bg-tint/60 px-3 py-2 text-sm hover:bg-tint"><span className="font-medium text-blue">{deptName(t.department_id)}{t.status === "needs_approval" ? " needs your approval" : ""}</span><span className="block text-ink/80">{t.title}</span></Link>)}
      {log.error ? <p className="text-sm text-red">The activity cannot be loaded.</p> : log.data?.length ? <ul>{log.data.map((l) => <li key={l.id} className="news grid grid-cols-[auto_1fr] gap-x-3 border-b border-line py-2.5 text-sm"><span className={`mt-1.5 size-1.5 rotate-45 ${color(l)}`} /><span><span className="line-clamp-3">{l.message}</span><span className="text-xs text-soft">{time(l.created_at)}, {l.action}</span></span></li>)}</ul> : <p className="text-sm text-soft">{log.data ? "Events appear here as they happen." : "Loading…"}</p>}
    </div><Link to="/activity" className="link border-t border-line px-4 py-2.5 text-sm">Open the full activity log</Link></div>;
}
