// stripe-webhook: keeps accounts and payments in sync with Stripe. Deploy with --no-verify-jwt.
import { admin } from "../_shared/db.ts";
import { cryptoProvider, stripe, subFields, type Stripe } from "../_shared/stripe.ts";

const SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";

async function accountFor(sub: Stripe.Subscription): Promise<string | null> {
  if (sub.metadata?.account_id) return sub.metadata.account_id;
  const { data } = await admin.from("accounts").select("id").eq("stripe_subscription", sub.id).maybeSingle();
  return data?.id ?? null;
}

async function syncSub(sub: Stripe.Subscription) {
  const id = await accountFor(sub);
  if (!id) return;
  const f = subFields(sub);
  const patch: Record<string, unknown> = { status: f.status, stripe_subscription: f.stripe_subscription, trial_ends: f.trial_ends, renews: f.renews };
  if (f.amount != null) patch.amount = f.amount;
  if (f.plan) patch.plan = f.plan;
  if (f.cycle) patch.cycle = f.cycle;
  // never lift an admin suspension automatically
  const { data: cur } = await admin.from("accounts").select("status").eq("id", id).maybeSingle();
  if (cur?.status === "suspended") delete patch.status;
  await admin.from("accounts").update(patch).eq("id", id);
}

// the signing secret: STRIPE_WEBHOOK_SECRET if set, otherwise the one stripe-setup stored in the database
let dbSecret: string | null = null;
async function signingSecret(): Promise<string> {
  if (SECRET) return SECRET;
  if (dbSecret == null) { const { data } = await admin.rpc("stripe_secret_get"); dbSecret = typeof data === "string" ? data : ""; }
  return dbSecret;
}

Deno.serve(async (req) => {
  const secret = await signingSecret();
  if (!stripe || !secret) return new Response("stripe not configured", { status: 400 });
  const sig = req.headers.get("stripe-signature") || "";
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(raw, sig, secret, undefined, cryptoProvider);
  } catch (e) {
    return new Response("bad signature: " + (e as Error).message, { status: 400 });
  }
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.subscription) {
          const sub = await stripe.subscriptions.retrieve(String(s.subscription));
          if (!sub.metadata?.account_id && s.client_reference_id) sub.metadata = { ...sub.metadata, account_id: s.client_reference_id };
          await syncSub(sub);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSub(event.data.object as Stripe.Subscription);
        break;
      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice & { subscription?: string };
        const subId = inv.subscription || (inv as unknown as { parent?: { subscription_details?: { subscription?: string } } }).parent?.subscription_details?.subscription;
        if (!subId) break;
        const sub = await stripe.subscriptions.retrieve(String(subId));
        const id = await accountFor(sub);
        if (!id) break;
        const { data: acc } = await admin.from("accounts").select("company,currency").eq("id", id).maybeSingle();
        const paid = (inv.amount_paid || 0) / 100;
        const kind = inv.billing_reason === "subscription_create" ? (paid ? "new" : "trial")
          : inv.billing_reason === "subscription_cycle" ? "renewal" : "change";
        await admin.from("payments").upsert({
          account_id: id, company: acc?.company || "", plan: sub.metadata?.plan || "", cycle: sub.metadata?.cycle || "monthly",
          amount: paid, currency: acc?.currency || inv.currency.toUpperCase(), kind, ref: inv.id, ts: new Date((inv.created || 0) * 1000).toISOString(),
        }, { onConflict: "ref" });
        break;
      }
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice & { subscription?: string };
        // newer Stripe API versions put the subscription under parent.subscription_details
        const subId = inv.subscription || (inv as unknown as { parent?: { subscription_details?: { subscription?: string } } }).parent?.subscription_details?.subscription;
        if (subId) await syncSub(await stripe.subscriptions.retrieve(String(subId)));
        break;
      }
    }
  } catch (e) {
    console.error(event.type, e);
    return new Response("handler error", { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
