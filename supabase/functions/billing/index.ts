// billing: start a subscription (Stripe Checkout with the free trial), change plan, cancel, open the Stripe portal.
// Prices always come from the admin panel's settings, never from the browser.
// Without STRIPE_SECRET_KEY it runs in test mode: the trial starts without a card.
import { json, preflight } from "../_shared/http.ts";
import { accountPrice, admin, getAccount, getPricing, orgOf, planOf, userFrom, launchPlans } from "../_shared/db.ts";
import { launchCoupon, priceObject, stripe, stripeCurrency } from "../_shared/stripe.ts";
import { buyUrl, codeOk, shopifyOn, shopifyProduct, shopifySecret, type ShopifyPublic } from "../_shared/shopify.ts";
import { paddleApi, paddleDiscount, paddleOn, paddleSecret, paddleSetup, paymentSettings, type PaddlePublic } from "../_shared/paddle.ts";

const DAY = 864e5;

/** only for "was there an account with this address before?" */
const emailHash = async (e: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pricescope:" + e.trim().toLowerCase())))].map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const user = await userFrom(req);
    if (!user) return json({ error: "unauthorized" }, 401);
    const body0 = await req.clone().json().catch(() => ({}));

    // admin: connect Paddle (keys from the admin panel) and create products, prices, discounts and the webhook there
    if (body0.action === "paddle_setup") {
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!isAdm) return json({ error: "not_admin" }, 403);
      const env: "production" | "sandbox" = body0.env === "production" ? "production" : "sandbox";
      const token = String(body0.token || "").trim();
      if (!/^(live|test)_[A-Za-z0-9]{10,}$/.test(token)) return json({ error: "paddle_token" }, 400);
      if ((env === "production") !== token.startsWith("live_")) return json({ error: "paddle_env_mismatch" }, 400);
      const old = await paddleSecret();
      const apiKey = String(body0.apiKey || "").trim() || old.apiKey || "";
      if (!apiKey) return json({ error: "paddle_api_missing" }, 400);
      const envChanged = old.env && old.env !== env;
      const sec = { ...(envChanged ? {} : old), apiKey, env };
      const pay = await paymentSettings();
      const pub: PaddlePublic = envChanged ? {} : (pay.paddle || {});
      try {
        const r = await paddleSetup(await getPricing(), sec, { ...pub, token }, Deno.env.get("SUPABASE_URL") + "/functions/v1/paddle-webhook");
        await admin.from("admin_settings").upsert({ key: "paddle", value: r.sec, updated_at: new Date().toISOString() });
        await admin.from("settings").upsert({ key: "payment", value: { ...pay, card: true, paddle: { ...r.pub, enabled: body0.enabled !== false, token, env } }, updated_at: new Date().toISOString() });
        return json({ ok: true, prices: Object.keys(r.pub.prices || {}).length, discounts: Object.keys(r.pub.discounts || {}).filter((k) => !k.endsWith("Key")).length, env });
      } catch (e) {
        return json({ error: "paddle_setup", detail: String((e as Error).message || e).slice(0, 300) }, 400);
      }
    }
    if (body0.action === "paddle_off") {
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!isAdm) return json({ error: "not_admin" }, 403);
      const pay = await paymentSettings();
      await admin.from("settings").upsert({ key: "payment", value: { ...pay, paddle: { ...(pay.paddle || {}), enabled: false } }, updated_at: new Date().toISOString() });
      return json({ ok: true });
    }

    // admin: connect the Shopify store. The product pages are read, so a wrong link or a missing price shows up here, not at a customer.
    if (body0.action === "shopify_setup" || body0.action === "shopify_off") {
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!isAdm) return json({ error: "not_admin" }, 403);
      const pay = await paymentSettings(), old = (pay.shopify || {}) as ShopifyPublic;
      const save = (v: ShopifyPublic) => admin.from("settings").upsert({ key: "payment", value: { ...pay, card: true, shopify: v }, updated_at: new Date().toISOString() });
      if (body0.action === "shopify_off") { await save({ ...old, enabled: false }); return json({ ok: true }); }
      const pr = await getPricing(), products: ShopifyPublic["products"] = {}, bad: string[] = [];
      for (const p of pr.plans) for (const cycle of ["monthly", "yearly"]) {
        const url = String(body0.products?.[`${p.id}_${cycle}`] || "").trim();
        if (!url) { if (cycle === "monthly") bad.push(`${p.id}: missing`); continue; }
        try { products[`${p.id}_${cycle}`] = await shopifyProduct(url, cycle); } catch (e) { bad.push(`${p.id}: ${(e as Error).message}`); }
      }
      if (bad.length) return json({ error: "shopify_product", detail: bad.join("; ") }, 400);
      const variants = Object.values(products).map((x) => x.variant);
      if (new Set(variants).size !== variants.length) return json({ error: "shopify_same" }, 400);
      const sec = await shopifySecret(), secret = String(body0.secret || "").trim() || sec.secret || "";
      if (secret.length < 16) return json({ error: "shopify_secret" }, 400);
      await admin.from("admin_settings").upsert({ key: "shopify", value: { ...sec, secret, test: body0.test === true }, updated_at: new Date().toISOString() });
      await save({ enabled: body0.enabled !== false, products, code: codeOk(body0.code) ? String(body0.code) : "" });
      return json({ ok: true, products });
    }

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
        const tps = (target as any).paddle_subscription as string | null;
        if (tps) {
          const pay = await paymentSettings(), price = pay.paddle?.prices?.[`${plan.id}_${target.cycle}`]?.id;
          if (!price) return json({ error: "paddle_price_missing" }, 400);
          try { await paddleApi(await paddleSecret(), "PATCH", `/subscriptions/${tps}`, { items: [{ price_id: price, quantity: 1 }], proration_billing_mode: "do_not_bill", custom_data: { account_id: target.id, plan: plan.id, cycle: target.cycle } }); }
          catch (e) { return json({ error: "paddle", detail: String((e as Error).message || e) }, 502); }
        }
        await admin.from("accounts").update({ plan: plan.id, amount, currency: pr.currency }).eq("id", target.id);
        return json({ ok: true, amount });
      }
      if (op === "delete" && target.id === user.id) return json({ error: "self_delete" }, 400);
      const tp = (target as any).paddle_subscription as string | null;
      if (tp) {
        const sec = await paddleSecret();
        try {
          if (op === "suspend") await paddleApi(sec, "POST", `/subscriptions/${tp}/pause`, {});
          else if (op === "activate") await paddleApi(sec, "POST", `/subscriptions/${tp}/resume`, { effective_from: "immediately" });
          else if (op === "delete") await paddleApi(sec, "POST", `/subscriptions/${tp}/cancel`, { effective_from: "immediately" });
        } catch (e) {
          if (op !== "delete") return json({ error: "paddle", detail: String((e as Error).message || e) }, 502);
        }
      }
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

    // the customer closes the account: running subscriptions are stopped first, then the login and all data are deleted.
    // (A Shopify subscription can only be cancelled by the customer in the store; the page says so and asks for it.)
    if (body0.action === "close_account") {
      if (String(body0.email || "").trim().toLowerCase() !== String(user.email || "").toLowerCase()) return json({ error: "email_mismatch" }, 400);
      const { data: isAdm } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      if (isAdm) return json({ error: "self_delete" }, 400);
      const own = await orgOf(user.id), target = own.role === "owner" ? await getAccount(own.id) : null;
      if (target) {
        if (target.status === "suspended") return json({ error: "suspended" }, 403);
        const tp = (target as any).paddle_subscription as string | null;
        try {
          if (tp) await paddleApi(await paddleSecret(), "POST", `/subscriptions/${tp}/cancel`, { effective_from: "immediately" });
          if (stripe && target.stripe_subscription) await stripe.subscriptions.cancel(target.stripe_subscription);
        } catch (e) { return json({ error: "subscription_running", detail: String((e as Error).message || e) }, 502); }   // never delete an account that is still charged
        const { error } = await admin.from("closed_accounts").upsert({ email_hash: await emailHash(user.email!) });
        if (error) return json({ error: "close_failed", detail: error.message }, 500);
      }
      const { error } = await admin.auth.admin.deleteUser(user.id); // cascades to the account and its data
      return error ? json({ error: "close_failed", detail: error.message }, 500) : json({ ok: true });
    }

    // the organisation's subscription: only its owner and its admins may change it
    const org = await orgOf(user.id);
    if (org.role !== "owner" && org.role !== "admin") return json({ error: "not_allowed" }, 403);
    const acc = await getAccount(org.id);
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

    // Shopify discount code of the launch offer, for the plans and the cycle it covers
    const shopCode = async (pay: Record<string, any>) => {
      if (!pay.shopify?.code || !pr.launch || pr.launch.enabled === false || cycle !== "monthly" || !launchPlans(pr.launch).includes(plan.id)) return "";
      const { data } = await admin.rpc("launch_spots_left"); return Number(data) > 0 ? String(pay.shopify.code) : "";   // all places taken: normal price
    };

    if (action === "checkout") {
      if (["trial", "active"].includes(acc.status) && (acc.stripe_subscription || (acc as any).paddle_subscription)) return json({ error: "already_subscribed" }, 409);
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
      const { data: closed } = await admin.from("closed_accounts").select("email_hash").eq("email_hash", await emailHash(acc.email)).maybeSingle();
      const hadTrial = !!acc.trial_ends || !!closed;   // closing and reopening an account doesn't give another free trial
      const trialDays = hadTrial ? 0 : pr.trialDays;
      await admin.from("accounts").update({ plan: plan.id, cycle, amount, currency: pr.currency }).eq("id", acc.id);

      // Shopify: the free trial starts here; the monthly subscription is bought in the admin's Shopify store.
      // The launch offer is given there by a discount code, which the link applies.
      const shopPay = await paymentSettings();
      if (shopifyOn(shopPay) && body.method !== "transfer") {
        const item = (shopPay.shopify as ShopifyPublic).products[`${plan.id}_${cycle}`];
        if (!item) return json({ error: "shopify_cycle" }, 400);
        const patch: Record<string, unknown> = { amount: item.price, currency: item.cur, pay_method: "shopify", launch: null };
        if (!trialDays) { await admin.from("accounts").update(patch).eq("id", acc.id); return json({ mode: "shopify", url: buyUrl(item, await shopCode(shopPay)) }); }
        const ends = new Date(Date.now() + trialDays * DAY).toISOString();
        await admin.from("accounts").update({ ...patch, status: "trial", trial_ends: ends, renews: ends }).eq("id", acc.id);
        await admin.from("payments").insert({ account_id: acc.id, company: acc.company, plan: plan.id, cycle, amount: 0, currency: item.cur, kind: "trial" });
        return json({ mode: "shopify", trial: true });
      }

      // launch offer: the first customers pay less for their first monthly payments (monthly plans, not with the startup price)
      let launch = acc.launch && new Date(acc.launch.until).getTime() > Date.now() ? acc.launch : null;
      const L = pr.launch;
      if (launch && !(launch as { code?: string }).code && !launchPlans(L).includes(plan.id)) { launch = null; await admin.from("accounts").update({ launch }).eq("id", acc.id); }
      if (!launch && L && L.enabled !== false && Number(L.pct) > 0 && Number(L.months) > 0 && cycle === "monthly" && launchPlans(L).includes(plan.id)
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
      // a discount code (made in the admin panel) replaces the launch offer; monthly plans only, not with the startup price
      let codeUsed = "";
      if (body.code) {
        if (cycle !== "monthly" || (acc.startup && acc.startup.status !== "rejected")) return json({ error: "code_monthly" }, 400);
        const { data: d } = await admin.rpc("redeem_code", { c: String(body.code).slice(0, 40), aid: acc.id });
        if (!d) return json({ error: "code_invalid" }, 400);
        const start = Date.now() + trialDays * DAY;
        codeUsed = d.code;
        launch = { pct: Number(d.pct), months: Number(d.months), until: new Date(start + Number(d.months) * 30 * DAY - DAY).toISOString() };
        await admin.from("accounts").update({ launch: { ...launch, code: codeUsed } }).eq("id", acc.id);
      }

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

      // Paddle (if the admin connected it): the card is entered in Paddle's own checkout window; Paddle allows one discount
      const pay = await paymentSettings();
      if (paddleOn(pay)) {
        const pub = pay.paddle as PaddlePublic;
        const stOk = !!(acc.startup && acc.startup.status !== "rejected" && plan.id === (pr.startup?.plan || "pro") && cycle === "monthly" && pr.startup?.enabled !== false);
        const C = pr.country;
        const ctOk = !!(C && C.enabled !== false && Number(C.pct) > 0 && acc.country && acc.country.toUpperCase() === String(C.code || "TR").toUpperCase());
        let codeDiscount = "";
        if (codeUsed && launch) {
          try { codeDiscount = (await paddleApi(await paddleSecret(), "POST", "/discounts", { amount: String(launch.pct), description: `Code ${codeUsed}`, type: "percentage", recur: true, maximum_recurring_intervals: launch.months, usage_limit: 1, enabled_for_checkout: false })).id; }
          catch (e) { return json({ error: "paddle", detail: String((e as Error).message || e) }, 502); }
        }
        const pick = codeDiscount ? { kind: "launch", id: codeDiscount } : paddleDiscount(pub, { startup: stOk, launch: !!launch, country: ctOk });
        const base = pick.kind === "startup" ? Number(pr.startup!.monthly) : (cycle === "yearly" ? (plan.yearly ?? plan.monthly * 12) : plan.monthly);
        const pAmount = pick.kind === "country" ? Math.round(base * (100 - Number(C!.pct))) / 100 : base;
        if (launch && pick.kind !== "launch") { launch = null; await admin.from("accounts").update({ launch: null }).eq("id", acc.id); }
        await admin.from("accounts").update({ amount: pAmount, pay_method: "card" }).eq("id", acc.id);
        const price = pub.prices?.[`${plan.id}_${cycle}${trialDays ? "_trial" : ""}`] || pub.prices?.[`${plan.id}_${cycle}`];
        if (!price) return json({ error: "payments_not_configured" }, 402);
        return json({ mode: "paddle", env: pub.env, token: pub.token, priceId: price.id, discountId: pick.id || null, email: acc.email,
          customData: { account_id: acc.id, plan: plan.id, cycle }, success: `${site}/#welcome` });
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

    // the page of the plan's subscription product (pay now, renew, or move to another plan)
    if (action === "shopify_buy") {
      const pay = await paymentSettings(), item = shopifyOn(pay) ? (pay.shopify as ShopifyPublic).products[`${plan.id}_${cycle}`] : null;
      return item ? json({ url: buyUrl(item, acc.status === "active" ? "" : await shopCode(pay)) }) : json({ error: "shopify_cycle" }, 400);
    }
    // paid with another e-mail address: order number + that address (at most 10 tries an hour)
    if (action === "shopify_claim") {
      const who = "claim:" + user.id;
      const { count } = await admin.from("signup_log").select("id", { count: "exact", head: true }).eq("ip", who).gt("ts", new Date(Date.now() - 3600e3).toISOString());
      if ((count || 0) >= 10) return json({ error: "too_many" }, 429);
      await admin.from("signup_log").insert({ ip: who });
      const { data, error } = await admin.rpc("shopify_claim", { aid: acc.id, em: String(body.email || "").slice(0, 200), num: String(body.order || "").slice(0, 40) });
      if (error) throw new Error(error.message);
      return data === true ? json({ ok: true }) : json({ error: "claim_none" }, 404);
    }
    // a subscription in Shopify can only be changed or stopped there
    if (acc.pay_method === "shopify" && acc.status === "active" && (action === "change" || action === "cancel")) return json({ error: "shopify_manage" }, 409);

    if (action === "change") {
      if (!["trial", "active"].includes(acc.status)) return json({ error: "subscription_required" }, 402);
      if (acc.comp) return json({ error: "comp_account" }, 400); // the owner's free Pro account has no plan to change
      const ps = (acc as any).paddle_subscription as string | null;
      if (ps) {
        const pay = await paymentSettings(), price = pay.paddle?.prices?.[`${plan.id}_${cycle}`]?.id;
        if (!price) return json({ error: "payments_not_configured" }, 402);
        try { await paddleApi(await paddleSecret(), "PATCH", `/subscriptions/${ps}`, { items: [{ price_id: price, quantity: 1 }], proration_billing_mode: "prorated_immediately", custom_data: { account_id: acc.id, plan: plan.id, cycle } }); }
        catch (e) { return json({ error: "paddle", detail: String((e as Error).message || e) }, 502); }
        await admin.from("accounts").update({ plan: plan.id, cycle, amount, currency: pr.currency }).eq("id", acc.id);
        return json({ ok: true });
      }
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
      const ps = (acc as any).paddle_subscription as string | null;
      if (ps) {
        try { await paddleApi(await paddleSecret(), "POST", `/subscriptions/${ps}/cancel`, { effective_from: "next_billing_period" }); return json({ ok: true, at_period_end: true }); }
        catch (e) { console.error("paddle cancel", e); } // falls back to cancelling here; the admin sees it in the panel
      }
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
