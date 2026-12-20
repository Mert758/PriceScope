// Paddle Billing (merchant of record). Keys are entered by the admin in the admin panel:
//  - public part  -> settings 'payment'.paddle  (client token, price / discount ids; safe to publish)
//  - secret part  -> admin_settings 'paddle'    (API key, webhook secret; only the admin and the server read it)
import { admin, type Plan, type Pricing } from "./db.ts";

export type PaddleSecret = { apiKey?: string; env?: "sandbox" | "production"; webhookSecret?: string; notificationId?: string };
export type PaddlePublic = {
  enabled?: boolean; env?: "sandbox" | "production"; token?: string; productId?: string;
  prices?: Record<string, { id: string; amount: number }>;   // key: plan_cycle or plan_cycle_trial
  discounts?: { launch?: string; country?: string; startup?: string; launchKey?: string; countryKey?: string; startupKey?: string };
};

export async function paddleSecret(): Promise<PaddleSecret> {
  const { data } = await admin.from("admin_settings").select("value").eq("key", "paddle").maybeSingle();
  return (data?.value || {}) as PaddleSecret;
}
export async function paymentSettings(): Promise<Record<string, any>> {
  const { data } = await admin.from("settings").select("value").eq("key", "payment").maybeSingle();
  return (data?.value || {}) as Record<string, any>;
}
export const paddleOn = (pay: Record<string, any>) => !!(pay?.paddle?.enabled && pay.paddle.token && pay.paddle.prices);

export async function paddleApi(sec: PaddleSecret, method: string, path: string, body?: unknown): Promise<any> {
  if (!sec.apiKey) throw new Error("paddle_api_missing");
  const base = sec.env === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  const r = await fetch(base + path, {
    method, headers: { Authorization: `Bearer ${sec.apiKey}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("paddle " + r.status + ": " + (j?.error?.detail || j?.error?.code || "error"));
  return j.data;
}

const cents = (n: number) => String(Math.round(n * 100));
const priceOf = (p: Plan, cycle: string) => (cycle === "yearly" ? (p.yearly ?? p.monthly * 12) : p.monthly);

/** Creates (or keeps) the product, the prices of every plan (with and without the free trial), the discounts and the
 *  webhook in the admin's Paddle account. Safe to run again after the admin changes prices: only what changed is created. */
export async function paddleSetup(pr: Pricing, sec: PaddleSecret, pub: PaddlePublic, webhookUrl: string) {
  const out: PaddlePublic = { ...pub, env: sec.env || "sandbox", prices: { ...(pub.prices || {}) }, discounts: { ...(pub.discounts || {}) } };
  const cur = (pr.currency === "$" || /usd/i.test(pr.currency)) ? "USD" : pr.currency === "€" ? "EUR" : pr.currency === "£" ? "GBP" : "USD";
  if (!out.productId) out.productId = (await paddleApi(sec, "POST", "/products", { name: "PriceScope", tax_category: "standard", description: "Competitor price tracking" })).id;
  for (const p of pr.plans) for (const cycle of ["monthly", "yearly"]) for (const trial of [false, true]) {
    if (trial && !(pr.trialDays > 0)) continue;
    const key = `${p.id}_${cycle}${trial ? "_trial" : ""}`, amount = priceOf(p, cycle);
    if (out.prices![key]?.amount === amount) continue;
    const price = await paddleApi(sec, "POST", "/prices", {
      product_id: out.productId, description: `${p.id} ${cycle}${trial ? " (trial)" : ""}`, name: `PriceScope ${p.id} ${cycle}`,
      unit_price: { amount: cents(amount), currency_code: cur },
      billing_cycle: { interval: cycle === "yearly" ? "year" : "month", frequency: 1 },
      ...(trial ? { trial_period: { interval: "day", frequency: pr.trialDays } } : {}),
    });
    out.prices![key] = { id: price.id, amount };
  }
  const d = out.discounts!;
  const L = pr.launch, C = pr.country, S = pr.startup;
  const lk = L && L.enabled !== false ? `${L.pct}-${L.months}` : "";
  if (lk && d.launchKey !== lk) {
    d.launch = (await paddleApi(sec, "POST", "/discounts", { amount: String(L!.pct), description: `Launch offer ${L!.pct}% x${L!.months}`, type: "percentage", recur: true, maximum_recurring_intervals: L!.months, enabled_for_checkout: false })).id;
    d.launchKey = lk;
  }
  const ck = C && C.enabled !== false && Number(C.pct) > 0 ? `${C.code}-${C.pct}` : "";
  if (ck && d.countryKey !== ck) {
    d.country = (await paddleApi(sec, "POST", "/discounts", { amount: String(C!.pct), description: `Country discount ${C!.code} ${C!.pct}%`, type: "percentage", recur: true, enabled_for_checkout: false })).id;
    d.countryKey = ck;
  }
  const sp = S && S.enabled !== false ? pr.plans.find((p) => p.id === (S.plan || "pro")) : null;
  const off = sp ? Math.round((sp.monthly - Number(S!.monthly)) * 100) / 100 : 0;
  const sk = sp && off > 0 ? `${sp.id}-${off}` : "";
  if (sk && d.startupKey !== sk) {
    d.startup = (await paddleApi(sec, "POST", "/discounts", { amount: cents(off), currency_code: cur, description: `Startup price ${S!.monthly}`, type: "flat", recur: true, enabled_for_checkout: false, restrict_to: [out.prices![`${sp!.id}_monthly`].id, ...(out.prices![`${sp!.id}_monthly_trial`] ? [out.prices![`${sp!.id}_monthly_trial`].id] : [])] })).id;
    d.startupKey = sk;
  }
  let secret = sec;
  if (!sec.webhookSecret) {
    const ns = await paddleApi(sec, "POST", "/notification-settings", {
      description: "PriceScope", destination: webhookUrl, type: "url", api_version: 1, include_sensitive_fields: false,
      subscribed_events: ["subscription.created", "subscription.updated", "subscription.activated", "subscription.trialing",
        "subscription.past_due", "subscription.paused", "subscription.resumed", "subscription.canceled", "transaction.completed"],
    });
    secret = { ...sec, webhookSecret: ns.endpoint_secret_key, notificationId: ns.id };
  }
  return { pub: out, sec: secret };
}

/** Which single discount a Paddle checkout gets (Paddle allows one): startup > launch > country. */
export function paddleDiscount(pub: PaddlePublic, o: { startup: boolean; launch: boolean; country: boolean }) {
  const d = pub.discounts || {};
  if (o.startup && d.startup) return { kind: "startup", id: d.startup };
  if (o.launch && d.launch) return { kind: "launch", id: d.launch };
  if (o.country && d.country) return { kind: "country", id: d.country };
  return { kind: "", id: "" };
}

/** Paddle-Signature: "ts=...;h1=..." = HMAC-SHA256(secret, ts + ":" + raw body) */
export async function paddleVerify(raw: string, header: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(header.split(";").map((x) => x.split("=") as [string, string]));
  const ts = Number(parts.ts), h1 = parts.h1 || "";
  if (!ts || !h1 || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}:${raw}`)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== h1.length) return false;
  let diff = 0; for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ h1.charCodeAt(i);
  return diff === 0;
}
