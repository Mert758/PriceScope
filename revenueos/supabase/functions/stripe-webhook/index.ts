import { json, logError, service } from "../_shared/http.ts";
import { WEBHOOK_SECRET, cryptoProvider, stripe, syncSubscription, type Stripe } from "../_shared/stripe.ts";

// The only place that turns a payment into access. Stripe signs each request; unsigned ones are refused.
Deno.serve(async (req) => {
  if (!stripe || !WEBHOOK_SECRET) return json({ error: "billing_not_configured" }, 503);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), req.headers.get("stripe-signature") ?? "", WEBHOOK_SECRET, undefined, cryptoProvider);
  } catch {
    return json({ error: "bad_signature" }, 400);
  }
  try {
    const { data: first, error } = await service.rpc("stripe_event_once", { p_id: event.id });
    if (error) throw error;
    if (!first) return json({ received: true });
    if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      await syncSubscription(event.data.object.id);
    } else if (event.type === "checkout.session.completed" && event.data.object.subscription) {
      const s = event.data.object.subscription;
      await syncSubscription(typeof s === "string" ? s : s.id);
    }
    return json({ received: true });
  } catch (e) {
    // Forget the event, so that Stripe's retry is processed.
    await service.rpc("stripe_event_forget", { p_id: event.id });
    await logError("stripe-webhook", e);
    return json({ error: "server_error" }, 500);
  }
});
