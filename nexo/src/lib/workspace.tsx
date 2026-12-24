import { Ledger, localToday, type Dataset, type ISODate } from "@engine";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DemoStore } from "@/data/demo-store";
import type { Decision, Features, Role, Store, Table, Task } from "@/data/store";
import { useFormat, type Format } from "./format";

export type PlanId = "starter" | "growth" | "professional" | "enterprise";
export interface Subscription { plan_id: PlanId; status: "trialing" | "active" | "past_due" | "canceled"; source: "trial" | "stripe" | "manual" | "shopify"; trial_ends_at: string | null; current_period_end: string | null; cancel_at_period_end: boolean; parent_business_id: string | null; suspended: boolean }
export interface Access { role: Role; features: Features; subscription: Subscription | null; active: boolean }

interface Workspace extends Access {
  store: Store; base: string; ds: Dataset; ledger: Ledger; today: ISODate; fmt: Format; canEdit: boolean;
  decisions: Record<string, Decision>; tasks: Task[];
  saveTask: Store["saveTask"]; removeTask: Store["removeTask"];
  save: Store["save"]; remove: (t: Table | "sales", id: string) => Promise<void>;
  reload: () => Promise<void>; decide: Store["decide"]; resetDemo: (() => Promise<void>) | null;
}
const Ctx = createContext<Workspace | null>(null);
export const useWorkspace = () => { const w = useContext(Ctx); if (!w) throw new Error("no workspace"); return w; };

/** Loads one business and keeps it in memory. Pages read from here and never talk to storage directly. */
export function WorkspaceProvider({ store, base, access, children, loading, failed }: { store: Store; base: string; access: Access; children: ReactNode; loading: ReactNode; failed: (retry: () => void) => ReactNode }) {
  const [ds, setDs] = useState<Dataset | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState(false);
  const fmt = useFormat(ds?.business.currency);

  const reload = useCallback(async () => {
    try {
      const [d, x, k] = await Promise.all([store.load(), store.decisions(), store.tasks()]);
      setDs(d); setDecisions(x); setTasks(k); setError(false);
    } catch (e) { setError(true); throw e; }
  }, [store]);
  useEffect(() => { setDs(null); reload().catch(() => undefined); }, [reload]);

  const save = useCallback<Store["save"]>(async (table, row) => {
    const saved = await store.save(table, row);
    setDs((d) => {
      if (!d) return d;
      const list = d[table] as unknown as { id: string }[];
      return { ...d, [table]: row.id ? list.map((x) => (x.id === row.id ? saved : x)) : list.some((x) => x.id === saved.id) ? list : [saved, ...list] };
    });
    return saved;
  }, [store]);
  const remove = useCallback(async (table: Table | "sales", id: string) => {
    await store.remove(table, id);
    // Products and customers are referenced by sales, so those are read again.
    if (table === "products" || table === "customers") await reload();
    else setDs((d) => (d ? { ...d, [table]: (d[table] as { id: string }[]).filter((x) => x.id !== id) } : d));
  }, [store, reload]);
  const decide = useCallback<Store["decide"]>(async (rec, status) => {
    await store.decide(rec, status);
    setDecisions(({ [rec.id]: _, ...rest }) => (status ? { ...rest, [rec.id]: status } : rest));
  }, [store]);

  const saveTask = useCallback<Store["saveTask"]>(async (t) => {
    const saved = await store.saveTask(t);
    setTasks((x) => (x.some((y) => y.id === saved.id) ? x.map((y) => (y.id === saved.id ? saved : y)) : [saved, ...x]));
    // A finished task closes the recommendation it came from; reopening it puts the recommendation back to approved.
    if (saved.source_key) await decide({ id: saved.source_key, type: saved.source_key.split(":")[0] }, saved.status === "done" ? "done" : "approved");
    return saved;
  }, [store, decide]);
  const removeTask = useCallback<Store["removeTask"]>(async (id) => { 
    await store.removeTask(id);
    // Without its task, an approved recommendation is an open question again.
    const source = tasks.find((t) => t.id === id)?.source_key;
    setTasks((x) => x.filter((t) => t.id !== id));
    if (source) await decide({ id: source, type: source.split(":")[0] }, null);
  }, [store, tasks, decide]);

  const ledger = useMemo(() => (ds ? new Ledger(ds) : null), [ds]);
  const value = useMemo<Workspace | null>(() => ds && ledger && {
    ...access, store, base, ds, ledger, fmt, decisions, tasks, saveTask, removeTask, save, remove, reload, decide,
    today: store.mode === "demo" ? (store as DemoStore).today : localToday(),
    canEdit: access.active && access.role !== "viewer",
    resetDemo: store.mode === "demo" ? async () => { await (store as DemoStore).reset(); await reload(); } : null,
  }, [access, store, base, ds, ledger, fmt, decisions, tasks, saveTask, removeTask, save, remove, reload, decide]);

  if (error && !ds) return <>{failed(() => void reload().catch(() => undefined))}</>;
  if (!value) return <>{loading}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
