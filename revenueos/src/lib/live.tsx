import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Features, Role } from "@/data/store";
import { db, useSession } from "./session";
import type { Subscription } from "./workspace";

export interface MyBusiness { id: string; name: string; role: Role; subscription: Subscription; features: Features; active: boolean }
type Row = Omit<MyBusiness, "subscription"> & Subscription;
interface Live { businesses: MyBusiness[]; current: MyBusiness | null; choose: (id: string) => void; refresh: () => Promise<void> }
const Ctx = createContext<Live | null>(null);
/** Null in the demo. */
export const useLive = () => useContext(Ctx);
const KEY = "revenueos.business";
export function LiveProvider({ children, loading, failed }: { children: ReactNode; loading: ReactNode; failed: (retry: () => void) => ReactNode }) {
  const { session } = useSession(), uid = session?.user.id;
  const [list, setList] = useState<MyBusiness[] | null>(null), [error, setError] = useState(false), [id, setId] = useState(() => localStorage.getItem(KEY));
  const refresh = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await db().rpc("my_workspaces");
    setError(!!error);
    if (!error) setList((data as Row[]).map(({ id, name, role, active, features, ...subscription }) => ({ id, name, role, active, features, subscription })));
  }, [uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  const choose = useCallback((x: string) => { localStorage.setItem(KEY, x); setId(x); }, []);
  const value = useMemo(() => list && { businesses: list, current: list.find((b) => b.id === id) ?? list[0] ?? null, choose, refresh }, [list, id, choose, refresh]);
  if (error && !list) return <>{failed(() => void refresh())}</>;
  if (!value) return <>{loading}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
