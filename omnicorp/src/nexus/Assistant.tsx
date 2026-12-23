import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bySlug } from "@engine/departments/index.ts";
import { useCommand } from "../components/CommandBox.tsx";
import { Load } from "../components/ui.tsx";
import { supabase, useApp, useRows } from "../lib/app.tsx";
import type { Command } from "../lib/types.ts";
import { CommandBar } from "./CommandBar.tsx";
import { Core, type Node } from "./Core.tsx";
import { Answer, nodesOf, Sequence, useExchange } from "./exchange.tsx";
import { greeting } from "./Home.tsx";

export function Turn({ id, onState }: { id: string; onState?: (nodes: Record<string, Node>, live: boolean) => void }) {
  const x = useExchange(id), { time } = useApp();
  useEffect(() => { if (x.c) onState?.(nodesOf(x.tasks), !!x.live); }, [x.c, x.tasks, x.live, onState]);
  if (!x.c) return <div className="working py-6 text-soft">Loading the conversation…</div>;
  return <article className="arrive py-6"><div className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-none bg-tint px-4 py-2.5"><p>{x.c.text}</p><p className="mt-0.5 text-xs text-soft">{time(x.c.created_at)}</p></div>
    <div className="mt-4 max-w-3xl border-l border-blue/40 pl-5"><details open={x.live || undefined} className="mb-3"><summary className="cursor-pointer text-sm text-soft hover:text-ink">{x.live ? "Working on it" : `${x.c.plan.label}: how it was done`}</summary><div className="mt-2.5"><Sequence x={x} /></div></details><Answer x={x} /></div></article>;
}
/** The same conversation view serves the whole company and single departments. */
export function Conversation({ department, onState, onMood }: { department?: string; onState?: (n: Record<string, Node>, live: boolean) => void; onMood?: (v: boolean) => void }) {
  const { company } = useApp(), [mine, setMine] = useState<string[]>([]), [shown, setShown] = useState(4), d = department ? bySlug[department] : null, c = useCommand("", { fixed: department ? [department] : undefined, sent: (id) => setMine((m) => [...m, id]) });
  // A department's conversation: commands that were given to it alone.
  const q = useRows<(Pick<Command, "id"> & { tasks: { department_id: number }[] })[]>(["conversation", department], (id) => supabase.from("commands").select("id, tasks(department_id)").eq("company_id", id).order("created_at", { ascending: false }).limit(d ? 200 : 40));
  const ids = useMemo(() => { const old = (q.data ?? []).filter((x) => !d || (x.tasks.length > 0 && x.tasks.every((t) => t.department_id === d.id))).map((x) => x.id).reverse(); return [...old, ...mine.filter((m) => !old.includes(m))]; }, [q.data, mine, d]);
  const last = ids[ids.length - 1], box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), stick = useRef(true);
  // Follows the newest answer while it grows, unless the person scrolled up to read.
  useEffect(() => { stick.current = true; }, [mine]);
  useEffect(() => { const o = new ResizeObserver(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }); o.observe(inner.current!); return () => o.disconnect(); }, []);
  return <div className="flex min-h-0 flex-1 flex-col"><div ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }} className="rail min-h-0 flex-1 overflow-y-auto pr-2"><div ref={inner} className="divide-y divide-line"><Load q={q} what="the conversation">{() => ids.length ? <>{ids.length > shown && <button type="button" className="link block py-3" onClick={() => { stick.current = false; setShown(shown + 6); }}>Show earlier messages</button>}{ids.slice(-shown).map((id) => <Turn key={id} id={id} onState={id === last ? onState : undefined} />)}</> : <p className="max-w-xl py-8 text-lg text-mist">{d ? `Ask ${d.name} something. Only this department answers.` : `${greeting(company.time_zone)}. Tell me what you want to achieve. I choose the departments, coordinate their work and bring you one result.`}</p>}</Load></div></div>
    <div className="pt-3"><p className="mb-2 min-h-6 text-sm text-soft" aria-live="polite">{c.text.trim().length > 3 && !d ? c.note : ""}</p><CommandBar c={c} onMood={onMood} placeholder={d ? d.defaultObjective : "Write or say what you need"} /></div></div>;
}
export default function Assistant() {
  const [nodes, setNodes] = useState<Record<string, Node>>({}), [live, setLive] = useState(false), [talk, setTalk] = useState(false), state = useCallback((n: Record<string, Node>, l: boolean) => { setNodes(n); setLive(l); }, []), mood = useCallback((v: boolean) => setTalk(v), []), working = Object.values(nodes).filter((n) => n === "working").length, { ai } = useApp();
  return <div className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-7xl gap-8 px-4 pb-4 md:h-[calc(100dvh-3.75rem)] sm:px-8"><div className="flex min-w-0 flex-1 flex-col"><h1 className="flex items-center gap-3 pt-5 text-xl font-semibold"><span className="size-14 lg:hidden"><Core quiet nodes={nodes} mood={live ? "work" : talk ? "listen" : "rest"} label="AI core" /></span>AI Assistant</h1><Conversation onState={state} onMood={mood} /></div>
    <aside className="hidden w-80 shrink-0 flex-col justify-center border-l border-line pl-8 lg:flex"><div className="aspect-square"><Core quiet nodes={nodes} mood={live ? "work" : talk ? "listen" : "rest"} pulse={live} label={`${working} departments are working`} /></div><p className="mt-4 text-center font-medium">{live ? `${working} ${working === 1 ? "department" : "departments"} working` : talk ? "Listening" : "Standing by"}</p><p className="mt-1 text-center text-sm text-soft">{ai.enabled ? `Rules calculate, ${ai.model} adds analysis.` : "Rule-based mode. No AI model is connected."}</p></aside></div>;
}
