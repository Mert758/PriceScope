import { service } from "./http.ts";

/*
 * Monthly payment through the operator's own Shopify store. The customer buys a subscription product there; Shopify
 * reports every paid order, and each one opens the account for one more month. No Shopify app or API key is needed.
 */
export interface Item { url: string; variant: string; plan?: string; price: number; currency: string; title: string }
export interface Payment { shopify?: { enabled: boolean; products: Record<string, Item> } }
const mock = Deno.env.get("SHOPIFY_MOCK_URL");

export async function paymentSettings(): Promise<Payment> {
  const { data, error } = await service.from("site_settings").select("value").eq("key", "payment").maybeSingle();
  if (error) throw error;
  return (data?.value ?? {}) as Payment;
}
export const shopifyOn = (p: Payment) => !!p.shopify?.enabled && Object.keys(p.shopify.products).length > 0;
export async function shopifyConfig(): Promise<{ secret?: string | null; test?: boolean }> { const { data, error } = await service.rpc("shopify_config"); if (error) throw error; return data; }

/** https://shop/products/name, optionally with ?variant=. Null if it is not a product page of a public shop. */
export function productLink(raw: string): { base: string; origin: string; variant: string } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^((?:\/[a-z]{2}(?:-[a-z]{2})?)?)(?:\/collections\/[^/]+)?\/products\/([^/]+?)(?:\.js|\.json)?\/?$/i);
  return m && { base: `${u.origin}${m[1]}/products/${m[2]}`, origin: u.origin, variant: (u.searchParams.get("variant") ?? "").replace(/\D/g, "") };
}

interface Product { title?: string; variants?: { id: number; price: number }[]; selling_plan_groups?: { selling_plans?: { id: number; name?: string; options?: { value?: string }[] }[] }[] }
const MONTH = /month|\bay(da|lık|\b)|monat|mois|mes\b|mensual|месяц|شهر/;
/** The variant and its monthly subscription from the shop's public product data. */
export function pickItem(p: Product, wanted: string): { variant: string; price: number; plan?: string } | null {
  const v = wanted ? p.variants?.find((x) => String(x.id) === wanted) : p.variants?.[0];
  if (!v || !(v.price > 0)) return null;
  const plans = (p.selling_plan_groups ?? []).flatMap((g) => g.selling_plans ?? []);
  const fit = plans.find((x) => MONTH.test([x.name, ...(x.options ?? []).map((o) => o.value)].join(" ").toLowerCase())) ?? (plans.length === 1 ? plans[0] : undefined);
  return { variant: String(v.id), price: v.price / 100, ...(fit ? { plan: String(fit.id) } : {}) };
}
export async function readProduct(raw: string): Promise<Item> {
  const l = productLink(raw);
  if (!l) throw new Error("not a Shopify product link");
  const get = async (url: string) => {
    const r = await fetch(mock ? url.replace(l.origin, mock) : url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json().catch(() => { throw new Error("not readable, is the store password-protected?"); });
  };
  const p: Product = await get(`${l.base}.js`), it = pickItem(p, l.variant);
  if (!it) throw new Error("no price found");
  const cart = await get(`${l.origin}/cart.js`).catch(() => ({}));
  return { url: l.base, title: String(p.title ?? "").slice(0, 120), currency: /^[A-Z]{3}$/.test(cart.currency) ? cart.currency : "USD", ...it };
}
/** The product page with variant and subscription chosen. Cart links cannot carry a subscription. */
export function buyUrl(i: Item): string { const u = new URL(i.url); u.searchParams.set("variant", i.variant); if (i.plan) u.searchParams.set("selling_plan", i.plan); return u.href; }

/** X-Shopify-Hmac-Sha256 is base64(HMAC-SHA256(secret, raw body)). */
export async function verify(raw: Uint8Array<ArrayBuffer>, header: string, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  try { return await crypto.subtle.verify("HMAC", key, Uint8Array.from(atob(header), (c) => c.charCodeAt(0)), raw); } catch { return false; }
}

// deno-lint-ignore no-explicit-any
type Json = any;
/** What a paid order means for NEXO. Null when it holds none of our plans: an ordinary order of the shop. */
export function readOrder(o: Json, products: Record<string, Item>) {
  for (const line of o?.line_items ?? []) {
    const plan = Object.keys(products).find((x) => products[x].variant === String(line.variant_id));
    if (!plan) continue;
    const off = (line.discount_allocations ?? []).reduce((a: number, d: Json) => a + Number(d.amount || 0), 0) || Number(line.total_discount || 0);
    return { id: String(o.id), name: String(o.name || o.order_number || ""), email: String(o.email || o.contact_email || o.customer?.email || ""), customer: o.customer?.id ? String(o.customer.id) : "",
      plan, amount: Math.max(0, Math.round((Number(line.price || 0) - off) * 100) / 100), currency: String(o.currency || ""), ts: o.processed_at || o.created_at || new Date().toISOString() };
  }
  return null;
}
