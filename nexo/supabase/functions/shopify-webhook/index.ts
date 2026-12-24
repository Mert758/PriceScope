import { json, logError, service } from "../_shared/http.ts";
import { paymentSettings, readOrder, shopifyConfig, verify } from "../_shared/shopify.ts";

// Shopify reports paid orders and refunds. The signature is checked first; orders without a NEXO plan are not stored.
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const raw = new Uint8Array(await req.arrayBuffer()), config = await shopifyConfig();
    if (!(await verify(raw, req.headers.get("x-shopify-hmac-sha256") ?? "", config.secret ?? ""))) return json({ error: "bad_signature" }, 401);
    const b = JSON.parse(new TextDecoder().decode(raw)), topic = req.headers.get("x-shopify-topic") ?? "";
    await service.rpc("shopify_seen");
    if (topic === "refunds/create") {
      const amount = (b.transactions ?? []).filter((t: { kind: string; status: string }) => t.kind === "refund" && t.status === "success").reduce((a: number, t: { amount: string }) => a + Number(t.amount || 0), 0);
      if (amount > 0) { const { error } = await service.rpc("shopify_refund", { p_order: String(b.order_id), p_amount: amount }); if (error) throw error; }
      return json({ received: true });
    }
    if (topic !== "orders/paid") return json({ ignored: "topic" });
    // A test order must not open an account.
    if (b.test === true && !config.test) return json({ ignored: "test order" });
    const order = readOrder(b, (await paymentSettings()).shopify?.products ?? {});
    if (!order) return json({ ignored: "no plan in this order" });
    const { data, error } = await service.rpc("shopify_record", { p: order });
    if (error) throw error;
    return json({ received: true, result: data });
  } catch (e) {
    await logError("shopify-webhook", e);
    return json({ error: "server_error" }, 500); // Shopify tries again
  }
});
