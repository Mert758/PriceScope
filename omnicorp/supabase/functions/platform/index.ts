import { db, ok, serve, UserError } from "../_shared/server.ts";
import { buyUrl, type Item, type Payment, readProduct } from "../_shared/shopify.ts";
const PLANS = ["starter", "pro", "business"], payment = async () => ok(await db.from("site_settings").select("value").eq("key", "payment").single()).value as Payment;
const actions: Record<string, (b: any, user: string) => Promise<unknown>> = {
  async buy(b) { const p = await payment(), item = p.products[String(b.plan)]; if (!p.enabled || !item) throw new UserError("This plan cannot be bought at the moment.", 409); return { url: buyUrl(item) }; },
  /** Administrator: product links and the signing secret. Every link is opened and checked before it is saved. */
  async shop(b, user) {
    const { data } = await db.from("platform_admins").select("user_id").eq("user_id", user).maybeSingle(); if (!data) throw new UserError("Only the administrator can do this.", 403);
    const old = await payment(), conf = ok(await db.rpc("shopify_secret")) as { secret?: string }, secret = String(b.secret ?? "").trim();
    if (b.off === true) { ok(await db.from("site_settings").update({ value: { ...old, enabled: false } }).eq("key", "payment").select("key")); return { enabled: false }; }
    if (secret.length > 300 || (!secret && !conf.secret)) throw new UserError("Paste the signing secret from Shopify, Settings, Notifications, Webhooks.");
    const links = PLANS.map((p) => [p, String(b.products?.[p] ?? "").trim()] as const).filter(([, l]) => l); if (!links.length) throw new UserError("Paste at least one product link.");
    const products: Record<string, Item> = {};
    for (const [p, l] of links) try { products[p] = await readProduct(l); } catch (e) { throw new UserError(`Plan ${p}: ${e instanceof Error ? e.message : "the link cannot be read"}.`); }
    if (new Set(Object.values(products).map((i) => i.variant)).size < links.length) throw new UserError("Each plan needs its own product or variant.");
    const { error } = await db.rpc("shopify_save", { p_payment: { enabled: b.enabled !== false, products }, p_secret: secret, p_test: b.test === true }); if (error) throw error;
    return { enabled: b.enabled !== false, products };
  },
};
serve(async (b, c) => { const f = !c.internal && Object.hasOwn(actions, b.action) ? actions[b.action] : null; if (!f) throw new UserError("Unknown action."); return await f(b, c.id); });
