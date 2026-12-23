import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { money } from "@engine/util.ts";
import { get, supabase } from "./supabase.ts";
import type { AiConfigRow, CompanyRow, Config, Role } from "./types.ts";

interface App {
  user: { id: string; email: string; name: string }; company: CompanyRow; companies: CompanyRow[]; role: Role; departments: number[] | null;
  canWrite: boolean; canManage: boolean; isAdmin: boolean; switchCompany: (id: string) => void; config: Record<number, Config>; ai: AiConfigRow;
  money: (n: number) => string; time: (iso: string) => string; day: (iso: string) => string;
}
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ value, children }: { value: Pick<App, "user" | "company" | "companies" | "role" | "departments" | "switchCompany"> & { configs: Config[]; ai: AiConfigRow }; children: ReactNode }) {
  const v = useMemo<App>(() => {
    const { configs, company, role } = value, timeZone = company.time_zone;
    const f = (o: Intl.DateTimeFormatOptions) => { try { return new Intl.DateTimeFormat("en-GB", { ...o, timeZone }); } catch { return new Intl.DateTimeFormat("en-GB", o); } };
    const t = f({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), d = f({ day: "numeric", month: "short", year: "numeric" });
    return {
      ...value, config: Object.fromEntries(configs.map((c) => [c.department_id, c])), canWrite: role !== "viewer", canManage: ["owner", "admin", "manager"].includes(role), isAdmin: ["owner", "admin"].includes(role),
      money: (n) => money(n, company.currency), time: (iso) => t.format(new Date(iso)), day: (iso) => (iso.length === 10 ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) : d.format(new Date(iso))),
    };
  }, [value]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** A query that always belongs to the open company. */
export function useRows<T>(key: QueryKey, load: (company: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>, o: { every?: number | false; enabled?: boolean } = {}) {
  const { company } = useApp();
  return useQuery<T>({ queryKey: [company.id, ...key], queryFn: () => get<T>(load(company.id)), refetchInterval: o.every ?? false, enabled: o.enabled ?? true });
}
export const useRefresh = () => { const q = useQueryClient(), { company } = useApp(); return useCallback(() => q.invalidateQueries({ queryKey: [company.id] }), [q, company.id]); };

const Toasts = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Toasts);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const add = useCallback((text: string, bad?: boolean) => { const id = Date.now() + Math.random(); set((s) => [...s.slice(-2), { id, text, bad }]); setTimeout(() => set((s) => s.filter((x) => x.id !== id)), bad ? 8000 : 4000); }, []);
  return <Toasts.Provider value={add}>{children}
    <div className="fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2" role="status" aria-live="polite">
      {items.map((t) => <div key={t.id} className={`max-w-lg rounded-md px-4 py-3 text-white shadow-lg ${t.bad ? "bg-[#a3221b]" : "bg-navy ring-1 ring-navy-3"}`}>{t.text}</div>)}
    </div></Toasts.Provider>;
}
/** Runs a change, refreshes the data, and reports what happened. */
export function useAction<A = void, R = unknown>(run: (a: A) => Promise<R>, o: { done?: string | ((r: R) => string | undefined); then?: (r: R, a: A) => void } = {}) {
  const refresh = useRefresh(), toast = useToast();
  return useMutation({
    mutationFn: run,
    onSuccess: async (r, a) => { await refresh(); const t = typeof o.done === "function" ? o.done(r) : o.done; if (t) toast(t); o.then?.(r, a); },
    onError: (e: Error) => { toast(e.message, true); void refresh(); },
  });
}
export { supabase };
