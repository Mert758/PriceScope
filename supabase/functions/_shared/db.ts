// Service-role database client + helpers. Runs only inside Edge Functions.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const admin: SupabaseClient = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

export type Plan = {
  id: string; monthly: number; yearly?: number; products: number; competitors: number;
  freq: "daily" | "hourly" | "15min"; features: Record<string, boolean>; recommended?: boolean;
};
export type Startup = { enabled?: boolean; plan?: string; monthly?: number; maxMonths?: number };
export type Launch = { enabled?: boolean; pct: number; months: number; limit: number; plans?: string[] };
/** the launch offer only counts for these plans */
export const launchPlans = (l?: Launch) => l?.plans || ["growth", "pro"];
export type CountryDiscount = { enabled?: boolean; code?: string; pct?: number };
export type Pricing = { v: number; currency: string; trialDays: number; plans: Plan[]; startup?: Startup; launch?: Launch; country?: CountryDiscount };

export type Account = {
  id: string; email: string; company: string; name: string; plan: string; cycle: "monthly" | "yearly";
  status: string; amount: number; currency: string; trial_ends: string | null; renews: string | null;
  stripe_customer: string | null; stripe_subscription: string | null;
  startup?: { founded?: string; status?: string } | null; comp?: boolean; pay_method?: string; country?: string | null; launch?: { pct: number; months: number; until: string } | null;
};

export async function getPricing(): Promise<Pricing> {
  const { data, error } = await admin.from("settings").select("value").eq("key", "pricing").single();
  if (error || !data) throw new Error("pricing settings missing");
  return data.value as Pricing;
}

export const planOf = (pr: Pricing, id: string) => pr.plans.find((p) => p.id === id) ?? pr.plans[pr.plans.length - 1];
export const yearPrice = (p: Plan) => p.yearly ?? p.monthly * 12;
export const priceFor = (p: Plan, cycle: string) => (cycle === "yearly" ? yearPrice(p) : p.monthly);

/** Price for this account: the startup discount applies to the startup plan, monthly, while the application is pending or approved. */
export function accountPrice(pr: Pricing, acc: Pick<Account, "startup"> & { country?: string | null }, p: Plan, cycle: string): number {
  const st = pr.startup;
  const base = (st && st.enabled !== false && p.id === (st.plan || "pro") && cycle === "monthly"
      && acc.startup && ["pending", "approved"].includes(String(acc.startup.status)) && Number(st.monthly) > 0) ? Number(st.monthly) : priceFor(p, cycle);
  // country discount (Türkiye 2% by default), on every payment
  const c = pr.country ?? { enabled: true, code: "TR", pct: 2 };
  if (c.enabled !== false && Number(c.pct) > 0 && acc.country && acc.country.toUpperCase() === String(c.code || "TR").toUpperCase()) {
    return Math.round(base * (100 - Number(c.pct))) / 100;
  }
  return base;
}

export function isActive(a: Pick<Account, "status" | "trial_ends">): boolean {
  if (a.status === "active") return true;
  return a.status === "trial" && (!a.trial_ends || new Date(a.trial_ends).getTime() > Date.now());
}

/** The signed-in customer behind the request's Authorization header, or null. */
export async function userFrom(req: Request): Promise<{ id: string; email?: string } | null> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email };
}

export async function getAccount(id: string): Promise<Account | null> {
  const { data } = await admin.from("accounts").select("*").eq("id", id).maybeSingle();
  return (data as Account) ?? null;
}

/** The account a signed-in user works in: their own, or the organisation they were invited to. */
export async function orgOf(userId: string): Promise<{ id: string; role: "owner" | "admin" | "analyst" | "viewer" }> {
  const { data } = await admin.from("org_members").select("account_id,role").eq("user_id", userId).maybeSingle();
  return data ? { id: data.account_id as string, role: data.role as "admin" | "analyst" | "viewer" } : { id: userId, role: "owner" };
}
