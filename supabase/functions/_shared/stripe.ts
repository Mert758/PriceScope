// Stripe client (optional). Without STRIPE_SECRET_KEY the site runs in "test payments" mode.
import Stripe from "npm:stripe@17";
import type { Plan, Pricing } from "./db.ts";
import { priceFor } from "./db.ts";

const KEY = Deno.env.get("STRIPE_SECRET_KEY") || "";
export const stripe = KEY ? new Stripe(KEY, { httpClient: Stripe.createFetchHttpClient() }) : null;
export const cryptoProvider = Stripe.createSubtleCryptoProvider();
export type { Stripe };

const CUR: Record<string, string> = { "$": "usd", "€": "eur", "£": "gbp", "TL": "try", "₺": "try", "TRY": "try", "USD": "usd", "EUR": "eur", "GBP": "gbp" };
export const stripeCurrency = (c: string) => CUR[c.trim()] || c.trim().toLowerCase().slice(0, 3);

/** A Stripe Price for this plan and cycle, created from the admin panel's current prices. */
export async function priceObject(pr: Pricing, plan: Plan, cycle: "monthly" | "yearly", override?: number): Promise<string> {
  const amount = override ?? priceFor(plan, cycle);
  const unit = Math.round(amount * 100);
  const currency = stripeCurrency(pr.currency);
  const lookup = `ps_${plan.id}_${cycle}_${currency}_${unit}`;
  const found = await stripe!.prices.list({ lookup_keys: [lookup], limit: 1 });
  if (found.data[0]) return found.data[0].id;
  const p = await stripe!.prices.create({
    currency, unit_amount: unit, lookup_key: lookup,
    recurring: { interval: cycle === "yearly" ? "year" : "month" },
    product_data: { name: `PriceScope ${plan.id[0].toUpperCase() + plan.id.slice(1)}` },
  });
  return p.id;
}

/** Map a Stripe subscription to our account columns. */
export function subFields(sub: Stripe.Subscription) {
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end ?? item?.current_period_end;
  const status = sub.status === "trialing" ? "trial"
    : sub.status === "active" ? "active"
    : sub.status === "past_due" || sub.status === "unpaid" || sub.status === "incomplete" ? "past_due"
    : "cancelled";
  return {
    status,
    stripe_subscription: sub.id,
    trial_ends: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    renews: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    amount: item?.price?.unit_amount != null ? item.price.unit_amount / 100 : undefined,
    plan: sub.metadata?.plan || undefined,
    cycle: (sub.metadata?.cycle as "monthly" | "yearly") || undefined,
  };
}

/** Repeating coupon for the launch offer (e.g. 15% off the first 3 monthly payments), created once. */
export async function launchCoupon(pct: number, months: number): Promise<string> {
  const id = `ps-launch-${pct}-${months}`;
  try { await stripe!.coupons.retrieve(id); }
  catch { await stripe!.coupons.create({ id, percent_off: pct, duration: "repeating", duration_in_months: months, name: `PriceScope launch ${pct}%` }); }
  return id;
}
