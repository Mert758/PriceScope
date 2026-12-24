import { Refusal, SITE_URL, serveUser, service } from "../_shared/http.ts";
import { buyUrl, paymentSettings, shopifyOn } from "../_shared/shopify.ts";
import { priceFor, stripe, syncSubscription } from "../_shared/stripe.ts";

const ready = !!stripe && !!SITE_URL;

serveUser("billing", async (body, user) => {
  // The operator's Shopify store comes first; Stripe is used when no store is connected.
  const settings = await paymentSettings(), shop = shopifyOn(settings);
  if (body.action === "status") return { configured: shop || ready, method: shop ? "shopify" : ready ? "stripe" : null };
  if (!shop && !ready) throw new Refusal("billing_not_configured", 503);

  const business = String(body.business_id ?? "");
  const { data: member } = await user.db.from("memberships").select("role").eq("business_id", business).eq("user_id", user.id).maybeSingle();
  if (member?.role !== "owner") throw new Refusal("owner_only", 403);
  const { data: sub, error } = await service.from("subscriptions").select("*").eq("business_id", business).single();
  if (error) throw error;
  if (sub.parent_business_id) throw new Refusal("managed_by_parent", 409);
  const back = `${SITE_URL}/app/settings/billing`;

  const onStripe = !!sub.stripe_subscription_id && (sub.status === "active" || sub.status === "past_due");
  if (shop && body.action === "checkout" && !onStripe) {
    const item = settings.shopify!.products[String(body.plan ?? "")];
    if (!item) throw new Refusal("unknown_plan");
    return { url: buyUrl(item) };
  }
  if (!ready) throw new Refusal("billing_not_configured", 503);

  if (body.action === "portal") {
    if (!sub.stripe_customer_id) throw new Refusal("no_payments_yet", 409);
    return { url: (await stripe!.billingPortal.sessions.create({ customer: sub.stripe_customer_id, return_url: back })).url };
  }

  if (body.action === "checkout") {
    const { data: plan } = await service.from("plans").select("id, price_cents, currency").eq("id", String(body.plan ?? "")).eq("active", true).maybeSingle();
    if (!plan?.price_cents) throw new Refusal("unknown_plan");
    const price = await priceFor(plan);

    // Already paying: switch the plan on the same subscription, so nobody is charged twice.
    if (onStripe) {
      const current = await stripe!.subscriptions.retrieve(sub.stripe_subscription_id);
      await stripe!.subscriptions.update(current.id, { items: [{ id: current.items.data[0].id, price }], proration_behavior: "create_prorations", payment_behavior: "error_if_incomplete" });
      await syncSubscription(current.id);
      return { changed: true };
    }

    let customer = sub.stripe_customer_id;
    if (!customer) {
      customer = (await stripe!.customers.create({ email: user.email, metadata: { business_id: business } }, { idempotencyKey: `customer-${business}` })).id;
      const { error: e } = await service.from("subscriptions").update({ stripe_customer_id: customer }).eq("business_id", business);
      if (e) throw e;
    }
    const session = await stripe!.checkout.sessions.create({
      mode: "subscription", customer, line_items: [{ price, quantity: 1 }], client_reference_id: business,
      subscription_data: { metadata: { business_id: business } }, success_url: `${back}?checkout=done`, cancel_url: `${back}?checkout=canceled`,
    });
    return { url: session.url };
  }
  throw new Refusal("bad_request");
});
