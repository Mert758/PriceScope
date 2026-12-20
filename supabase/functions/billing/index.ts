// billing: start a subscription (Stripe Checkout with the free trial), change plan, cancel, open the Stripe portal.
// Prices always come from the admin panel's settings, never from the browser.
// Without STRIPE_SECRET_KEY it runs in test mode: the trial starts without a card.
import { json, preflight } from "../_shared/http.ts";
import { accountPrice, admin, getAccount, getPricing, planOf, userFrom } from "../_shared/db.ts";
import { launchCoupon, priceObject, stripe, stripeCurrency } from "../_shared/stripe.ts";

const DAY = 864e5;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const user = await userFrom(req);
    if (!user) return json({ error: "unauthorized" }, 401);
    const body0 = await req.clone().json().catch(() => ({}));

    // admin: approve or reject a startup-discount application (moves a running Stripe subscription to the right price)
    if (body0.action === "startup_decision") {
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!isAdm) return json({ error: "not_admin" }, 403);
      const target = await getAccount(String(body0.account_id || ""));
      if (!target?.startup) return json({ error: "no_application" }, 404);
      const approve = body0.approve === true;
      const pr = await getPricing();
      const st = { ...target.startup, status: approve ? "approved" : "rejected", decided: new Date().toISOString() };
      const plan = planOf(pr, target.plan);
      const amount = accountPrice(pr, { ...target, startup: st }, plan, target.cycle);
      if (stripe && target.stripe_subscription) {
        const sub = await stripe.subscriptions.retrieve(target.stripe_subscription);
        await stripe.subscriptions.update(sub.id, {
          items: [{ id: sub.items.data[0].id, price: await priceObject(pr, plan, target.cycle, amount) }],
          proration_behavior: "none",
        });
      }
      await admin.from("accounts").update({ startup: st, amount }).eq("id", target.id);
      return json({ ok: true, amount });
    }

    // admin: suspend / re-activate / delete a customer, keeping Stripe in step
    // (a suspended customer is not charged; a deleted customer's subscription is cancelled at once)
    if (body0.action === "admin_account") {
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!isAdm) return json({ error: "not_admin" }, 403);
      const target = await getAccount(String(body0.account_id || ""));
      if (!target) return json({ error: "no_account" }, 404);
      const op = String(body0.op || "");
      // admin changes a customer's plan: the running subscription moves to the new price from the next invoice
      if (op === "plan") {
        const pr = await getPricing(), plan = planOf(pr, String(body0.plan || target.plan));
        const amount = accountPrice(pr, target, plan, target.cycle);
        if (stripe && target.stripe_subscription) {
          const sub = await stripe.subscriptions.retrieve(target.stripe_subscription);
          await stripe.subscriptions.update(sub.id, {
            items: [{ id: sub.items.data[0].id, price: await priceObject(pr, plan, target.cycle, amount) }],
            proration_behavior: "none", metadata: { account_id: target.id, plan: plan.id, cycle: target.cycle },
          });
        }
        await admin.from("accounts").update({ plan: plan.id, amount, currency: pr.currency }).eq("id", target.id);
        return json({ ok: true, amount });
      }
      if (op === "delete" && target.id === user.id) return json({ error: "self_delete" }, 400);
      if (stripe && target.stripe_subscription) {
        try {
          if (op === "suspend") await stripe.subscriptions.update(target.stripe_subscription, { pause_collection: { behavior: "void" } });
          else if (op === "activate") await stripe.subscriptions.update(target.stripe_subscription, { pause_collection: "" as unknown as null });
          else if (op === "delete") await stripe.subscriptions.cancel(target.stripe_subscription);
        } catch (e) {
          // an already cancelled subscription is fine for delete; anything else stops the change
          if (op !== "delete") return json({ error: "stripe", detail: String((e as Error).message || e) }, 502);
        }
      }
      if (op === "suspend") await admin.from("accounts").update({ status: "suspended" }).eq("id", target.id);
      else if (op === "activate") {
        const trial = target.trial_ends && new Date(target.trial_ends).getTime() > Date.now();
        await admin.from("accounts").update({ status: trial ? "trial" : "active" }).eq("id", target.id);
      } else if (op === "delete") {
        const { error } = await admin.auth.admin.deleteUser(target.id); // cascades to the account and its data
        if (error) return json({ error: "delete_failed", detail: error.message }, 500);
      } else return json({ error: "bad_op" }, 400);
      return json({ ok: true });
    }

    const acc = await getAccount(user.id);
    if (!acc) return json({ error: "no_account" }, 404);
    if (acc.status === "suspended") return json({ error: "suspended" }, 403);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const pr = await getPricing();
    // return address after Stripe: SITE_URL, or the page's own origin if it is a plain https (or localhost) address
    const origin = String(body.origin || "");
    const safeOrigin = /^(https:\/\/[a-z0-9.-]+(:\d+)?|http:\/\/localhost(:\d+)?)(\/[\w\-./~%]*)?$/i.test(origin) ? origin : "";
    const site = (Deno.env.get("SITE_URL") || safeOrigin).replace(/\/$/, "");
    if (!site && String(body.action) === "checkout") return json({ error: "site_url_missing" }, 400);
    const plan = planOf(pr, String(body.plan || acc.plan));
    const cycle: "monthly" | "yearly" = (body.cycle || acc.cycle) === "yearly" ? "yearly" : "monthly";
    let amount = accountPrice(pr, acc, plan, cycle);

    if (action === "checkout") {
      if (["trial", "active"].includes(acc.status) && acc.stripe_subscription) return json({ error: "already_subscribed" }, 409);
      // the admin can cap the number of customers (0 = no limit)
      const { data: lim } = await admin.from("admin_settings").select("value").eq("key", "limits").maybeSingle();
      const maxCustomers = Number(lim?.value?.maxCustomers || 0);
      if (maxCustomers > 0) {
        const { count } = await admin.from("accounts").select("id", { count: "exact", head: true }).in("status", ["trial", "active"]).eq("comp", false);
        if ((count || 0) >= maxCustomers) return json({ error: "capacity_full" }, 409);
      }
      // a startup application only counts for the discounted plan (monthly); choosing another plan withdraws it
      if (acc.startup && acc.startup.status === "pending" && !(plan.id === (pr.startup?.plan || "pro") && cycle === "monthly")) {
        await admin.from("accounts").update({ startup: null }).eq("id", acc.id);
        acc.startup = null;
      }
      // billing country (for the country discount); the customer picks it at checkout
      const country = /^[A-Z]{2}$/.test(String(body.country || "")) ? String(body.country) : "";
      if (country !== (acc.country || "")) { await admin.from("accounts").update({ country }).eq("id", acc.id); acc.country = country; }
      amount = accountPrice(pr, acc, plan, cycle); // after the startup / country updates above
      const hadTrial = !!acc.trial_ends;
      const trialDays = hadTrial ? 0 : pr.trialDays;
      await admin.from("accounts").update({ plan: plan.id, cycle, amount, currency: pr.currency }).eq("id", acc.id);

      // launch offer: the first customers pay less for their first monthly payments (monthly plans, not with the startup price)
      let launch = acc.launch && new Date(acc.launch.until).getTime() > Date.now() ? acc.launch : null;
      const L = pr.launch;
      if (!launch && L && L.enabled !== false && Number(L.pct) > 0 && Number(L.months) > 0 && cycle === "monthly"
          && !(acc.startup && acc.startup.status !== "rejected")) {
        const { count } = await admin.from("accounts").select("id", { count: "exact", head: true })
          .not("launch", "is", null).in("status", ["trial", "active", "past_due", "suspended", "cancelled"]);
        if ((count || 0) < Number(L.limit || 0)) {
          const start = Date.now() + trialDays * DAY;
          launch = { pct: Number(L.pct), months: Number(L.months), until: new Date(start + Number(L.months) * 30 * DAY - DAY).toISOString() };
          await admin.from("accounts").update({ launch }).eq("id", acc.id);
        }
      }
      if (cycle !== "monthly") launch = null;

      // bank transfer (if the admin turned it on): the trial starts, the admin confirms the money later
      if (body.method === "transfer") {
        const { data: pay } = await admin.from("settings").select("value").eq("key", "payment").maybeSingle();
        if (!pay?.value?.transfer || !pay.value.iban) return json({ error: "transfer_off" }, 400);
        const patch: Record<string, unknown> = { pay_method: "transfer" };
        if (trialDays) {
          const ends = new Date(Date.now() + trialDays * DAY).toISOString();
          Object.assign(patch, { status: "trial", trial_ends: ends, renews: ends });
          await admin.from("payments").insert({ account_id: acc.id, company: acc.company, plan: plan.id, cycle, amount: 0, currency: pr.currency, kind: "trial" });
        }
        await admin.from("accounts").update(patch).eq("id", acc.id);
        await admin.from("support_requests").insert({ account_id: acc.id, name: acc.name || acc.company, email: acc.email,
          subject: `Bank transfer / Havale: ${plan.id} ${cycle} ${amount} ${pr.currency}`,
          message: `Customer chose bank transfer. Reference: PS-${acc.id.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase()}. Activate the account in the admin panel when the money arrives.` });
        return json({ mode: "transfer", trial: !!trialDays });
      }

      if (!stripe) { // test mode: only the free trial can start, nothing is ever activated without a payment
        if (!trialDays) return json({ error: "payments_not_configured" }, 402);
        const ends = new Date(Date.now() + trialDays * DAY).toISOString();
        await admin.from("accounts").update({ status: trialDays ? "trial" : "active", trial_ends: trialDays ? ends : acc.trial_ends, renews: trialDays ? ends : new Date(Date.now() + (cycle === "yearly" ? 365 : 30) * DAY).toISOString() }).eq("id", acc.id);
        await admin.from("payments").insert({ account_id: acc.id, company: acc.company, plan: plan.id, cycle, amount: trialDays ? 0 : amount, currency: pr.currency, kind: trialDays ? "trial" : "new" });
        return json({ mode: "test" });
      }
      let customer = acc.stripe_customer;
      if (!customer) {
        const c = await stripe.customers.create({ email: acc.email, name: acc.company, metadata: { account_id: acc.id } });
        customer = c.id;
        await admin.from("accounts").update({ stripe_customer: customer }).eq("id", acc.id);
      }
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer,
        client_reference_id: acc.id,
        line_items: [{ price: await priceObject(pr, plan, cycle, amount), quantity: 1 }],
        ...(launch ? { discounts: [{ coupon: await launchCoupon(launch.pct, launch.months) }] } : { allow_promotion_codes: true }),
        subscription_data: { ...(trialDays ? { trial_period_days: trialDays } : {}), metadata: { account_id: acc.id, plan: plan.id, cycle } },
        payment_method_collection: "always", // the card is charged automatically when the free trial ends
        success_url: `${site}/#welcome`,
        cancel_url: `${site}/#checkout`,
      });
      return json({ url: session.url });
    }

    if (action === "change") {
      if (!["trial", "active"].includes(acc.status)) return json({ error: "subscription_required" }, 402);
      if (acc.comp) return json({ error: "comp_account" }, 400); // the owner's free Pro account has no plan to change
      if (stripe && acc.stripe_subscription) {
        const sub = await stripe.subscriptions.retrieve(acc.stripe_subscription);
        await stripe.subscriptions.update(sub.id, {
          items: [{ id: sub.items.data[0].id, price: await priceObject(pr, plan, cycle, amount) }],
          proration_behavior: "create_prorations",
          metadata: { account_id: acc.id, plan: plan.id, cycle },
        });
      }
      await admin.from("accounts").update({ plan: plan.id, cycle, amount, currency: pr.currency }).eq("id", acc.id);
      if (!stripe && acc.status === "active") {
        await admin.from("payments").insert({ account_id: acc.id, company: acc.company, plan: plan.id, cycle, amount, currency: pr.currency, kind: "change" });
      }
      return json({ ok: true });
    }

    if (action === "cancel") {
      if (stripe && acc.stripe_subscription) {
        await stripe.subscriptions.update(acc.stripe_subscription, { cancel_at_period_end: true });
        return json({ ok: true, at_period_end: true });
      }
      await admin.from("accounts").update({ status: "cancelled" }).eq("id", acc.id);
      return json({ ok: true });
    }

    if (action === "portal") {
      if (!stripe || !acc.stripe_customer) return json({ error: "no_portal" }, 400);
      const s = await stripe.billingPortal.sessions.create({ customer: acc.stripe_customer, return_url: `${site}/#app` });
      return json({ url: s.url });
    }

    if (action === "status") return json({ stripe: !!stripe, currency: stripeCurrency(pr.currency) });
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
