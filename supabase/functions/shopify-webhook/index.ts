// shopify-webhook: Shopify reports paid orders ("Order payment") and refunds ("Refund create"); the signature is checked first.
// Orders without a PriceScope product are ignored and never stored.
import { admin } from "../_shared/db.ts";
import { paymentSettings } from "../_shared/paddle.ts";
import { readOrder, shopifySecret, shopifyVerify, type ShopifyPublic } from "../_shared/shopify.ts";

const ok = (x: unknown) => new Response(JSON.stringify(x), { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const raw = new Uint8Array(await req.arrayBuffer()), sec = await shopifySecret();
  if (!(await shopifyVerify(raw, req.headers.get("x-shopify-hmac-sha256") || "", sec.secret || ""))) return new Response("bad signature", { status: 401 });
  let b: any; try { b = JSON.parse(new TextDecoder().decode(raw)); } catch { return new Response("bad body", { status: 400 }); }
  const topic = req.headers.get("x-shopify-topic") || "";
  try {
    await admin.from("admin_settings").update({ value: { ...sec, lastHook: new Date().toISOString() } }).eq("key", "shopify");
    if (topic === "refunds/create") {
      const amt = (b.transactions || []).filter((t: any) => t.kind === "refund" && t.status === "success").reduce((a: number, t: any) => a + Number(t.amount || 0), 0);
      if (amt > 0) { const { error } = await admin.rpc("shopify_refund", { oid: String(b.order_id), amt, rid: String(b.id) }); if (error) throw new Error(error.message); }
      return ok({ received: true });
    }
    if (topic !== "orders/paid") return ok({ ignored: topic });
    if (b.test === true && !sec.test) return ok({ ignored: "test order" });   // a test order must not open an account
    const pay = await paymentSettings(), o = readOrder(b, ((pay.shopify || {}) as ShopifyPublic).products || {});
    if (!o) return ok({ ignored: "no plan in this order" });
    const { data, error } = await admin.rpc("shopify_record", { o });
    if (error) throw new Error(error.message);
    if (data === "unmatched") {
      await admin.from("support_requests").insert({ name: "Shopify", email: o.email.includes("@") ? o.email.slice(0, 200) : "unknown@shopify", subject: `Shopify: unmatched payment ${o.name}`.slice(0, 200),
        message: `Order ${o.name} (${o.plan}, ${o.amount} ${o.currency}) was paid with an e-mail that has no PriceScope account. The customer can connect it under "Plan and billing" with the order number and this e-mail.` });
    }
    return ok({ received: true, result: data });
  } catch (e) {
    console.error(topic, e);
    return new Response("handler error", { status: 500 });   // Shopify tries again
  }
});
