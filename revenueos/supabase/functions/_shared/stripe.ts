import Stripe from "stripe";
import { service } from "./http.ts";

const KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const mock = Deno.env.get("STRIPE_MOCK_PORT");
/** Null until a key is set. Nothing pretends to charge anybody without one. */
export const stripe = KEY
  ? new Stripe(KEY, { httpClient: Stripe.createFetchHttpClient(), ...(mock ? { host: "127.0.0.1", port: Number(mock), protocol: "http" as const } : {}) })
  : null;
export const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
export const cryptoProvider = Stripe.createSubtleCryptoProvider();
export type { Stripe };

const productId = (plan: string) => `revenueos_${plan}`;

/** The Stripe price for a plan at the price set in the admin panel. Created on first use. */
export async function priceFor(plan: { id: string; price_cents: number; currency: string }): Promise<string> {
  const key = `revenueos_${plan.id}_${plan.currency.toLowerCase()}_${plan.price_cents}`;
  const found = await stripe!.prices.list({ lookup_keys: [key], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;
  try { await stripe!.products.retrieve(productId(plan.id)); }
  catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    await stripe!.products.create({ id: productId(plan.id), name: `RevenueOS ${plan.id[0].toUpperCase()}${plan.id.slice(1)}` });
  }
  return (await stripe!.prices.create({ product: productId(plan.id), currency: plan.currency.toLowerCase(), unit_amount: plan.price_cents, recurring: { interval: "month" }, lookup_key: key })).id;
}

/** Copies Stripe's current state of a subscription into the database. */
export async function syncSubscription(id: string): Promise<void> {
  const sub = await stripe!.subscriptions.retrieve(id);
  const business = sub.metadata.business_id;
  if (!business) return;
  const item = sub.items.data[0];
  const product = typeof item.price.product === "string" ? item.price.product : item.price.product.id;
  const plan = product.replace(/^revenueos_/, "");
  const status = sub.status === "active" || sub.status === "trialing" ? "active" : sub.status === "past_due" || sub.status === "unpaid" ? "past_due" : "canceled";
  // "incomplete" means the first payment has not gone through: leave a running trial alone.
  if (sub.status === "incomplete" || sub.status === "incomplete_expired") return;
  const { data: row, error: e1 } = await service.from("subscriptions").select("stripe_subscription_id, status").eq("business_id", business).maybeSingle();
  if (e1) throw e1;
  if (!row) return;
  // A late event about an old, ended subscription must not switch off its replacement.
  if (status === "canceled" && row.stripe_subscription_id && row.stripe_subscription_id !== sub.id) return;
  const { error } = await service.from("subscriptions").update({
    plan_id: plan, status, source: "stripe", stripe_subscription_id: sub.id, stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    trial_ends_at: null, current_period_end: new Date(item.current_period_end * 1000).toISOString(), cancel_at_period_end: sub.cancel_at_period_end || sub.cancel_at !== null, updated_at: new Date().toISOString(),
  }).eq("business_id", business);
  if (error) throw error;
}
