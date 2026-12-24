import { useEffect, useMemo, useState } from "react";
import type { Features } from "@/data/store";
import { supabase } from "./session";
import { useSite } from "./site";
import type { PlanId } from "./workspace";

export interface Plan { id: PlanId; price_cents: number | null; currency: string; features: Features }
const f = (ai: number, more: boolean, days: number, pro: boolean, history: number, multi: boolean): Features =>
  ({ ai_questions: ai, products: more, customers: more, cashflow: more, forecast_days: days, pdf: pro, reports: pro, history_months: history, multi_business: multi });

/** Price list for installations without a database. With one, the administrator's prices apply. */
export const DEFAULT_PLANS: Plan[] = [
  { id: "starter", price_cents: 1900, currency: "USD", features: f(20, false, 0, false, 12, false) },
  { id: "growth", price_cents: 4900, currency: "USD", features: f(200, true, 30, false, 24, false) },
  { id: "professional", price_cents: 9900, currency: "USD", features: f(600, true, 90, true, 120, false) },
  { id: "enterprise", price_cents: null, currency: "USD", features: f(3000, true, 90, true, 120, true) },
];
export function usePlans(): Plan[] {
  const [plans, set] = useState(DEFAULT_PLANS), { shop } = useSite();
  useEffect(() => {
    void supabase?.from("plans").select("id, price_cents, currency, features").eq("active", true).order("sort").then(({ data }) => { if (data?.length) set(data as Plan[]); });
  }, []);
  // While customers pay in the Shopify store, its price is the one that counts.
  return useMemo(() => (shop?.enabled ? plans.map((p) => { const i = shop.products[p.id]; return i ? { ...p, price_cents: Math.round(i.price * 100), currency: i.currency } : p; }) : plans), [plans, shop]);
}
