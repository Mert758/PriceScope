// store-import: reads the public product catalogue of a customer's Shopify or WooCommerce store
// (Shopify /products.json, WooCommerce Store API) and returns name, SKU, price and link.
// Only signed-in customers whose plan includes store connections may use it; only public https hosts are fetched.
import { json, preflight } from "../_shared/http.ts";
import { getAccount, orgOf, getPricing, planOf, userFrom } from "../_shared/db.ts";
import { safeFetch } from "../_shared/fetcher.ts";

const PATH: Record<string, string> = {
  shopify: "/products.json?limit=250",
  woocommerce: "/wp-json/wc/store/v1/products?per_page=100",
};
const privateHost = (h: string) =>
  !h.includes(".") || /^(localhost|.*\.local|.*\.internal)$/i.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") ||
  /^(metadata|169\.254\.)/i.test(h);

type Item = { name: string; sku: string; price: number; url: string };
const parse = (platform: string, origin: string, j: any): Item[] => {
  const out: Item[] = [];
  if (platform === "shopify") for (const p of j?.products || []) {
    const v = (p.variants || [])[0] || {};
    out.push({ name: String(p.title || ""), sku: String(v.sku || ""), price: +v.price || 0, url: `${origin}/products/${p.handle}` });
  }
  if (platform === "woocommerce") for (const p of Array.isArray(j) ? j : []) {
    const m = +(p.prices?.currency_minor_unit ?? 2);
    out.push({ name: String(p.name || "").replace(/<[^>]*>/g, ""), sku: String(p.sku || ""), price: (+p.prices?.price || 0) / 10 ** m, url: String(p.permalink || "") });
  }
  return out.filter((x) => x.name && Number.isFinite(x.price) && x.price > 0).map((x) => ({ ...x, price: Math.round(x.price * 100) / 100, url: /^https?:\/\//i.test(x.url) ? x.url : "" })).slice(0, 1000);
};

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const user = await userFrom(req);
    if (!user) return json({ error: "unauthorized" }, 401);
    const org = await orgOf(user.id); // team members import into their organisation
    const acc = org.role === "viewer" ? null : await getAccount(org.id);
    if (!acc || !["trial", "active"].includes(acc.status)) return json({ error: "inactive" }, 403);
    const plan: any = planOf(await getPricing(), acc.plan);
    if (plan?.features?.stores === false) return json({ error: "plan" }, 403);
    const { platform, url } = await req.json().catch(() => ({}));
    if (!PATH[platform]) return json({ error: "platform" }, 400);
    let u: URL;
    try { u = new URL(String(url)); } catch { return json({ error: "url" }, 400); }
    if (u.protocol !== "https:" || privateHost(u.hostname)) return json({ error: "url" }, 400);
    const r = await safeFetch(u.origin + PATH[platform], 12000, { headers: { accept: "application/json" } });
    if (!r.ok) return json({ error: "store", status: r.status }, 502);
    const text = await r.text();
    if (text.length > 8_000_000) return json({ error: "too_large" }, 502);
    return json({ items: parse(platform, u.origin, JSON.parse(text)) });
  } catch (e) {
    console.error(e);
    return json({ error: "store" }, 502);
  }
});
