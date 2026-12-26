// Monthly payments through the admin's Shopify store. No Shopify app or API key is needed:
//  - public part -> settings 'payment'.shopify  (product links, variant ids, prices)
//  - secret part -> admin_settings 'shopify'    (the signing secret Shopify shows under Settings -> Notifications -> Webhooks)
import { admin } from "./db.ts";
import { safeFetch } from "./fetcher.ts";

export type ShopifyItem = { url: string; variant: string; plan?: string; price: number; cur: string; title: string };
export type ShopifyPublic = { enabled?: boolean; products: Record<string, ShopifyItem>; code?: string };   // key: plan_cycle
export type ShopifySecret = { secret?: string; test?: boolean; lastHook?: string };

export async function shopifySecret(): Promise<ShopifySecret> {
  const { data } = await admin.from("admin_settings").select("value").eq("key", "shopify").maybeSingle();
  return (data?.value || {}) as ShopifySecret;
}
export const shopifyOn = (pay: Record<string, any>) => !!(pay?.shopify?.enabled && Object.keys(pay.shopify.products || {}).length);

/** https://shop/products/name[?variant=…] ; null if it isn't a product page */
export function productLink(raw: string): { base: string; origin: string; variant: string } | null {
  let u: URL; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw); } catch { return null; }
  const m = u.pathname.match(/^((?:\/[a-z]{2}(?:-[a-z]{2})?)?)(?:\/collections\/[^/]+)?\/products\/([^/]+?)(?:\.js|\.json)?\/?$/i);
  return u.protocol === "https:" && m ? { base: `${u.origin}${m[1]}/products/${m[2]}`, origin: u.origin, variant: (u.searchParams.get("variant") || "").replace(/\D/g, "") } : null;
}

type PJson = { title?: string; variants?: { id: number; price: number; available?: boolean }[]; selling_plan_groups?: { selling_plans?: { id: number; name?: string; options?: { value?: string }[] }[] }[] };
/** the variant and the subscription plan to sell, from the store's public product data */
export function pickItem(p: PJson, wanted: string, cycle: string): { variant: string; price: number; plan?: string } | null {
  const v = (p.variants || []).find((x) => String(x.id) === wanted) || (wanted ? null : (p.variants || [])[0]);
  if (!v || !(v.price > 0)) return null;
  const plans = (p.selling_plan_groups || []).flatMap((g) => g.selling_plans || []);
  const txt = (x: typeof plans[number]) => [x.name, ...(x.options || []).map((o) => o.value)].join(" ").toLowerCase();
  const fit = plans.find((x) => (cycle === "yearly" ? /year|annual|yıl|jahr|año|\ban\b|anno|год|سن/ : /month|\bay(da|lık|\b)|monat|mois|mes|месяц|شهر/).test(txt(x))) || (plans.length === 1 ? plans[0] : undefined);
  return { variant: String(v.id), price: v.price / 100, ...(fit ? { plan: String(fit.id) } : {}) };
}

export async function shopifyProduct(raw: string, cycle: string): Promise<ShopifyItem> {
  const l = productLink(raw); if (!l) throw new Error("not a Shopify product link");
  const get = async (u: string) => { const r = await safeFetch(u, 10000, { headers: { Accept: "application/json" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json().catch(() => { throw new Error("not readable (is the store password-protected?)"); }); };
  const p = await get(l.base + ".js"), it = pickItem(p, l.variant, cycle);
  if (!it) throw new Error("no price found");
  const cart = await get(l.origin + "/cart.js").catch(() => ({}));
  return { url: l.base, title: String(p.title || "").slice(0, 120), cur: String(cart.currency || "").slice(0, 3) || "USD", ...it };
}

/** The product page with the right variant and subscription chosen. (Cart links can't carry a Shopify subscription plan.) */
export const codeOk = (c: unknown) => /^[A-Za-z0-9_-]{2,40}$/.test(String(c || ""));
/** With a discount code the link goes through /discount/CODE?redirect=…, where Shopify applies it by itself. */
export function buyUrl(i: ShopifyItem, code = ""): string {
  const u = new URL(i.url); u.searchParams.set("variant", i.variant); if (i.plan) u.searchParams.set("selling_plan", i.plan);
  return codeOk(code) ? `${u.origin}/discount/${code}?redirect=${encodeURIComponent(u.pathname + u.search)}` : u.href;
}

/** X-Shopify-Hmac-Sha256 = base64(HMAC-SHA256(secret, raw body)) */
export async function shopifyVerify(raw: Uint8Array<ArrayBuffer>, header: string, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, raw))));
  if (sig.length !== header.length) return false;
  let d = 0; for (let i = 0; i < sig.length; i++) d |= sig.charCodeAt(i) ^ header.charCodeAt(i);
  return d === 0;
}

/** What a paid order means for PriceScope; null when it contains none of our plans (an ordinary order of the shop). */
export function readOrder(o: any, products: ShopifyPublic["products"]) {
  const codes = [...new Set([...(o?.discount_codes || []), ...(o?.discount_applications || []).filter((d: any) => d.type === "discount_code")].map((d: any) => String(d.code || "").trim().toLowerCase()).filter(Boolean))].join(",").slice(0, 200);
  for (const li of o?.line_items || []) {
    const k = Object.keys(products).find((x) => products[x].variant === String(li.variant_id)); if (!k) continue;
    const i = k.lastIndexOf("_"), off = (li.discount_allocations || []).reduce((a: number, d: any) => a + Number(d.amount || 0), 0) || Number(li.total_discount || 0);
    return { id: String(o.id), name: String(o.name || o.order_number || ""), email: String(o.email || o.contact_email || o.customer?.email || ""), customer: o.customer?.id ? String(o.customer.id) : "",
      plan: k.slice(0, i), cycle: k.slice(i + 1), amount: Math.max(0, Math.round((Number(li.price || 0) - off) * 100) / 100), currency: String(o.currency || ""), codes, ts: o.processed_at || o.created_at || new Date().toISOString() };
  }
  return null;
}
