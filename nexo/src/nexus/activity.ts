import type { Recommendation } from "@engine";
import { useSyncExternalStore } from "react";
import type { Task } from "@/data/store";
import { OWNER, type DeptId } from "./departments";

/** Something that really happened. Nothing is added for show: an idle system has a quiet stream. */
export interface Activity {
  id: string; at: string; kind: "read" | "question" | "finding" | "task" | "done" | "approved" | "rejected" | "import" | "failed"; dept: DeptId;
  /** Translation key and its values, already formatted. */
  key: string; params: Record<string, string | number>; to?: string;
}
let log: Activity[] = [], n = 0;
const listeners = new Set<() => void>();
export function record(a: Omit<Activity, "id" | "at">) {
  log = [{ ...a, id: `s${++n}`, at: new Date().toISOString() }, ...log].slice(0, 200);
  listeners.forEach((f) => f());
}
/** Switching the business must not show the other one's events. */
export function clearActivity() { log = []; listeners.forEach((f) => f()); }
export const useSessionActivity = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => log);

const isDept = (s: string) => s as DeptId;
/** Events that the stored records prove, for the time before this visit. */
export function storedActivity(tasks: Task[], imports: { id: string; kind: string; file_name: string; row_count: number; created_at: string }[]): Activity[] {
  return [
    ...tasks.map((t): Activity => ({ id: `t${t.id}`, at: t.created_at, kind: "task", dept: isDept(t.department), key: "nx.act.task", params: { title: t.title }, to: "projects" })),
    ...tasks.filter((t) => t.done_at).map((t): Activity => ({ id: `d${t.id}`, at: t.done_at!, kind: "done", dept: isDept(t.department), key: "nx.act.done", params: { title: t.title }, to: "projects" })),
    ...imports.map((i): Activity => ({ id: `i${i.id}`, at: i.created_at, kind: "import", dept: "data", key: "nx.act.import", params: { file: i.file_name, count: i.row_count }, to: "import" })),
  ];
}
export const findingOwner = (r: Recommendation): DeptId => OWNER[r.type];
