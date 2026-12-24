import { db, ok } from "../_shared/server.ts";
import { type Payment, readOrder, verify } from "../_shared/shopify.ts";
// Shopify reports paid orders and refunds. The signature is checked before anything else is read.
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  try {
    const raw = new Uint8Array(await req.arrayBuffer()), conf = ok(await db.rpc("shopify_secret")) as { secret?: string; test?: boolean };
    if (!(await verify(raw, req.headers.get("x-shopify-hmac-sha256") ?? "", conf.secret ?? ""))) return reply({ error: "signature" }, 401);
    const b = JSON.parse(new TextDecoder().decode(raw)), topic = req.headers.get("x-shopify-topic") ?? ""; await db.rpc("shopify_seen");
    if (topic === "refunds/create") { const amount = (b.transactions ?? []).filter((t: any) => t.kind === "refund" && t.status === "success").reduce((a: number, t: any) => a + Number(t.amount || 0), 0); if (amount > 0) { const { error } = await db.rpc("shopify_refund", { p_order: String(b.order_id), p_amount: amount }); if (error) throw error; } return reply({ received: true }); }
    if (topic !== "orders/paid") return reply({ ignored: "topic" });
    if (b.test === true && !conf.test) return reply({ ignored: "test order" });          // a test order must not open an account
    const pay = ok(await db.from("site_settings").select("value").eq("key", "payment").single()).value as Payment, order = readOrder(b, pay.products ?? {});
    if (!order) return reply({ ignored: "no plan in this order" });
    return reply({ received: true, result: ok(await db.rpc("shopify_record", { p: order })) });
  } catch (e) { console.error("shopify", e); return reply({ error: "server" }, 500); }     // Shopify tries again
});
