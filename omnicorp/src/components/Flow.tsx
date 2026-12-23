import { useMemo } from "react";
import type { Dep, Task } from "../lib/types.ts";
import { deptName, Mark, statusLabel } from "./ui.tsx";

const W = 166, H = 52, GX = 12, GY = 34;
/** The real dependency graph of a command, top to bottom. A line turns green when the result was handed over. */
export function Flow({ tasks, deps, selected, onSelect }: { tasks: Task[]; deps: Dep[]; selected?: string; onSelect: (id: string) => void }) {
  const g = useMemo(() => {
    const ids = new Set(tasks.map((t) => t.id)), up: Record<string, string[]> = {};
    for (const d of deps) if (ids.has(d.task_id) && ids.has(d.depends_on)) (up[d.task_id] ??= []).push(d.depends_on);
    const level: Record<string, number> = {}, all: Record<string, Set<string>> = {};
    const visit = (id: string): number => level[id] ??= (up[id]?.length ? 1 + Math.max(...up[id].map(visit)) : 0);
    const above = (id: string): Set<string> => all[id] ??= new Set((up[id] ?? []).flatMap((x) => [x, ...above(x)]));
    tasks.forEach((t) => { visit(t.id); above(t.id); });
    const rows: Task[][] = []; for (const t of tasks) (rows[level[t.id]] ??= []).push(t);
    const most = Math.max(...rows.map((r) => r.length)), width = most * W + (most - 1) * GX, pos: Record<string, { x: number; y: number }> = {};
    rows.forEach((r, y) => { const w = r.length * W + (r.length - 1) * GX; r.sort((a, b) => a.department_id - b.department_id).forEach((t, i) => { pos[t.id] = { x: (width - w) / 2 + i * (W + GX), y: y * (H + GY) }; }); });
    // Draw only direct hand-overs; the rest follows from them.
    const lines = Object.entries(up).flatMap(([to, from]) => from.filter((f) => !from.some((o) => o !== f && all[o].has(f))).map((f) => ({ f, to })));
    return { pos, lines, width, height: rows.length * (H + GY) - GY };
  }, [tasks, deps]);
  const state = Object.fromEntries(tasks.map((t) => [t.id, t]));
  return <div className="overflow-x-auto pb-2"><div className="relative mx-auto" style={{ width: g.width, height: g.height }}>
    <svg aria-hidden className="absolute inset-0" width={g.width} height={g.height} fill="none">{g.lines.map(({ f, to }) => {
      const a = g.pos[f], b = g.pos[to], x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y, m = (y2 - y1) / 2, on = selected === f || selected === to, done = state[f].status === "completed";
      return <path key={f + to} d={`M${x1} ${y1}C${x1} ${y1 + m} ${x2} ${y2 - m} ${x2} ${y2}`} stroke={on ? "var(--color-blue)" : done ? "var(--color-line-done)" : "var(--color-line-idle)"} strokeWidth={on ? 2.5 : 1.5} />;
    })}</svg>
    {tasks.map((t) => <button key={t.id} type="button" onClick={() => onSelect(t.id)} aria-pressed={selected === t.id} style={{ left: g.pos[t.id].x, top: g.pos[t.id].y, width: W, height: H }} title={t.title}
      className={`absolute rounded-md border bg-surface px-3 text-left leading-tight transition-colors ${selected === t.id ? "border-blue ring-2 ring-blue/25" : t.status === "needs_approval" ? "border-amber" : t.status === "failed" ? "border-red" : "border-line hover:border-blue"} ${["waiting", "pending", "cancelled"].includes(t.status) ? "text-soft" : ""}`}>
      <span className="block truncate text-sm font-semibold">{t.kind === "clarification" ? "Marketing, reworked" : deptName(t.department_id)}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs"><Mark status={t.status} />{statusLabel(t.status)}</span></button>)}
  </div></div>;
}
