// stripe-setup: one-time Stripe wiring, run by the operator with the scheduler secret.
// Creates (or reuses) the webhook endpoint that points at stripe-webhook and stores its signing secret
// in the private schema, so nobody has to copy it by hand. Needs STRIPE_SECRET_KEY.
import { json } from "../_shared/http.ts";
import { admin } from "../_shared/db.ts";
import { stripe } from "../_shared/stripe.ts";

const EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated",
  "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed"] as const;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { data: ok } = await admin.rpc("cron_secret_ok", { s: req.headers.get("x-cron-secret") || "" });
  if (ok !== true) return json({ error: "unauthorized" }, 401);
  if (!stripe) return json({ error: "stripe_key_missing" }, 400);
  const url = Deno.env.get("SUPABASE_URL") + "/functions/v1/stripe-webhook";
  const list = await stripe.webhookEndpoints.list({ limit: 100 });
  for (const e of list.data) if (e.url === url) await stripe.webhookEndpoints.del(e.id); // recreate to get a fresh secret
  const ep = await stripe.webhookEndpoints.create({ url, enabled_events: [...EVENTS], description: "PriceScope" });
  const { error } = await admin.rpc("stripe_secret_set", { s: ep.secret });
  if (error) return json({ error: "store_failed", detail: error.message }, 500);
  const acct = await stripe.accounts.retrieve();
  return json({ ok: true, endpoint: ep.id, livemode: ep.livemode, account: acct.id, country: acct.country, charges_enabled: acct.charges_enabled });
});
