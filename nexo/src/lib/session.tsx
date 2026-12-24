import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setLanguage, isLang } from "@/i18n";
import { CONNECTED, SUPABASE_KEY, SUPABASE_URL } from "./config";

/** "Remember me" off: the login lives in this tab only. The code of an e-mail link must survive in both cases. */
const REMEMBER = "nexo.remember";
export const setRemember = (yes: boolean) => { if (yes) localStorage.removeItem(REMEMBER); else localStorage.setItem(REMEMBER, "no"); };
const storage = {
  getItem: (k: string) => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem: (k: string, v: string) => { const tab = localStorage.getItem(REMEMBER) === "no" && !k.endsWith("code-verifier"); (tab ? sessionStorage : localStorage).setItem(k, v); (tab ? localStorage : sessionStorage).removeItem(k); },
  removeItem: (k: string) => { sessionStorage.removeItem(k); localStorage.removeItem(k); },
};
export const supabase: SupabaseClient | null = CONNECTED
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: "pkce", detectSessionInUrl: true, storageKey: "nexo.auth", storage } })
  : null;
/** For code that only runs when a session exists. */
export const db = () => { if (!supabase) throw new Error("not_connected"); return supabase; };

export interface Profile { id: string; email: string; full_name: string; locale: string; platform_role: "user" | "admin"; tutorial_done_at: string | null }
interface SessionState { ready: boolean; session: Session | null; profile: Profile | null; recovering: boolean; refreshProfile: () => Promise<void> }
const Ctx = createContext<SessionState>({ ready: true, session: null, profile: null, recovering: false, refreshProfile: async () => {} });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recovering, setRecovering] = useState(false);
  const userId = session?.user.id;

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "USER_UPDATED" || event === "SIGNED_OUT") setRecovering(false);
      setSession(s);
      if (!s) setReady(true);
    });
    void supabase.auth.getSession().then(({ data }) => { if (!data.session) setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!supabase || !userId) { setProfile(null); return; }
    const { data } = await supabase.from("users").select("id, email, full_name, locale, platform_role, tutorial_done_at").eq("id", userId).maybeSingle();
    setProfile(data);
    setReady(true);
    if (data && isLang(data.locale)) void setLanguage(data.locale);
  }, [userId]);
  useEffect(() => { void refreshProfile(); }, [refreshProfile]);

  const value = useMemo(() => ({ ready, session, profile, recovering, refreshProfile }), [ready, session, profile, recovering, refreshProfile]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
