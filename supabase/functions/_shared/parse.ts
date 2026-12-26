// Finds the selling price on a product page.
// Order: schema.org JSON-LD Product/Offer -> product meta tags -> itemprop="price".
// These are the structured fields stores publish for search engines and shopping feeds.

export type Found = { price: number; currency?: string; source: "jsonld" | "meta" | "microdata" };

/** "1.299,90" | "1,299.90" | "₺1.299" | "1 299,00 €" -> 1299.9 / 1299 ; returns null if no number */
export function normalizeNumber(raw: unknown, structured = false): number | null {
  if (typeof raw === "number") return isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.replace(/[\s\u00a0\u202f']/g, "");
  // structured data (JSON-LD, meta content) normally uses a plain dot decimal
  if (structured && /^\d+(\.\d+)?$/.test(s)) {
    const v = parseFloat(s);
    return v > 0 ? v : null;
  }
  s = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    s = s.split(thou).join("").replace(dec, ".");
  } else {
    const sep = lastDot >= 0 ? "." : lastComma >= 0 ? "," : "";
    if (sep) {
      const parts = s.split(sep);
      const tail = parts[parts.length - 1];
      if (parts.length > 2 || tail.length === 3) s = parts.join(""); // thousands separators
      else s = parts.join(".");
    }
  }
  const v = parseFloat(s);
  return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
};

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

type J = Record<string, unknown>;
const isType = (o: J, t: string) => {
  const ty = o["@type"];
  return Array.isArray(ty) ? ty.some((x) => String(x).toLowerCase() === t) : String(ty ?? "").toLowerCase() === t;
};

function offerPrice(o: unknown): { price: number; currency?: string } | null {
  if (!o) return null;
  if (Array.isArray(o)) {
    const all = o.map(offerPrice).filter(Boolean) as { price: number; currency?: string }[];
    if (!all.length) return null;
    return all.reduce((a, b) => (b.price < a.price ? b : a));
  }
  if (typeof o !== "object") return null;
  const r = o as J;
  const cur = (r.priceCurrency as string) || undefined;
  for (const k of ["price", "lowPrice"]) {
    const v = normalizeNumber(r[k] as unknown, true);
    if (v) return { price: v, currency: cur };
  }
  const spec = r.priceSpecification;
  if (spec) {
    const s = offerPrice(spec);
    if (s) return { price: s.price, currency: s.currency || cur };
  }
  if (r.offers) return offerPrice(r.offers);
  return null;
}

function walk(node: unknown, out: J[]) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, out));
  if (!node || typeof node !== "object") return;
  const o = node as J;
  out.push(o);
  // products inside a list belong to a category / "similar products" list, not to the page itself
  const list = isType(o, "itemlist");
  for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) if (o[k]) { const from = out.length; walk(o[k], out); if (list) for (let i = from; i < out.length; i++) listed.add(out[i]); }
}
const listed = new WeakSet<J>();
/** a category / search page: its structured data only describes a list of products (e.g. a removed product that redirects there) */
export function isListPage(html: string): boolean {
  const nodes = ldNodes(html), products = nodes.filter((n) => isType(n, "product") || isType(n, "productgroup"));
  return products.length > 1 && products.every((n) => listed.has(n));
}
function ldNodes(html: string): J[] {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi, nodes: J[] = [];
  for (const m of html.matchAll(re)) { try { walk(JSON.parse(m[1].trim()), nodes); } catch { /* broken JSON-LD blocks are common; skip them */ } }
  return nodes;
}

export function fromJsonLd(html: string): Found | null {
  const nodes = ldNodes(html).filter((n) => !listed.has(n));
  const products = nodes.filter((n) => isType(n, "product") || isType(n, "productgroup"));
  for (const p of products) {
    // sizes / colours (Shopify and others): the prices are in ProductGroup.hasVariant[].offers; the lowest one is used
    const r = offerPrice(p.offers) ?? offerPrice(p.hasVariant);
    if (r) return { ...r, source: "jsonld" };
  }
  for (const n of nodes.filter((n) => isType(n, "offer") || isType(n, "aggregateoffer"))) {
    const r = offerPrice(n);
    if (r) return { ...r, source: "jsonld" };
  }
  return null;
}

export function fromMeta(html: string): Found | null {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  let price: number | null = null, currency: string | undefined;
  for (const tag of metas) {
    const key = (attr(tag, "property") || attr(tag, "name") || attr(tag, "itemprop") || "").toLowerCase();
    const content = attr(tag, "content");
    if (content == null) continue;
    if (!price && ["product:price:amount", "og:price:amount", "price"].includes(key)) price = normalizeNumber(decode(content), true);
    if (!currency && ["product:price:currency", "og:price:currency", "pricecurrency"].includes(key)) currency = decode(content);
  }
  return price ? { price, currency, source: "meta" } : null;
}

export function fromMicrodata(html: string): Found | null {
  const m = html.match(/<([a-z0-9]+)\b[^>]*itemprop\s*=\s*["']?price["']?[^>]*>([\s\S]{0,200}?)<\/\1>/i);
  if (!m) return null;
  const tag = m[0].slice(0, m[0].indexOf(">") + 1);
  const content = attr(tag, "content");
  const v = content != null ? normalizeNumber(decode(content), true) : normalizeNumber(decode(m[2].replace(/<[^>]+>/g, "")));
  if (!v) return null;
  const cm = html.match(/itemprop\s*=\s*["']?priceCurrency["']?[^>]*content\s*=\s*["']([^"']+)/i);
  return { price: v, currency: cm?.[1], source: "microdata" };
}

export function extractPrice(html: string): Found | null {
  const r = fromJsonLd(html);
  // Shopify shows other countries their own currency, but some themes keep the home currency in the structured data
  // ("104.95 USD" for a price of 104.95 EUR). The currency the shop really uses on this page wins.
  const active = html.match(/Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/)?.[1];
  if (r && active && r.currency && r.currency.toUpperCase() !== active) {
    const m = fromMeta(html);
    return m && m.currency?.toUpperCase() === active ? m : { ...r, currency: active };
  }
  if (r) return r;
  if (isListPage(html)) return fromMeta(html);   // never a price of some other product in the list
  return fromMeta(html) ?? fromMicrodata(html);
}

/** Rating, number of reviews and units sold, when the page publishes them.
 *  Rating / reviews: schema.org AggregateRating (JSON-LD or microdata), the field stores publish for Google.
 *  Units sold: no standard field exists, so the visible "1.234 satıldı / 5K+ sold / 500+ adet satıldı" text is read when present. */
export type Social = { rating?: number; reviews?: number; sold?: number };
const num = (v: unknown): number | undefined => {
  const n = normalizeNumber(typeof v === "number" ? v : String(v ?? ""), true) ?? normalizeNumber(String(v ?? ""));
  return n == null ? undefined : n;
};
/** whole counts: "1.240" / "1,240" / "1 240" are all 1240 */
const count = (v: unknown): number | undefined => { const d = String(v ?? "").replace(/[^\d]/g, ""); return d ? Number(d) : undefined; };
const kNum = (raw: string): number | undefined => {
  const m = raw.trim().match(/^([\d.,]+)\s*(b|bin|k|m|mn|milyon)?\+?$/i);
  if (!m) return undefined;
  let v = normalizeNumber(m[1]); if (v == null) return undefined;
  const u = (m[2] || "").toLowerCase();
  if (u === "k" || u === "b" || u === "bin") v *= 1000; else if (u === "m" || u === "mn" || u === "milyon") v *= 1e6;
  return Math.round(v);
};
export function extractSocial(html: string): Social {
  const out: Social = {};
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  const nodes: J[] = [];
  for (const m of html.matchAll(re)) { try { walk(JSON.parse(m[1].trim()), nodes); } catch { /* skip */ } }
  for (const n of nodes) {
    const ar = (n.aggregateRating || (isType(n, "aggregaterating") ? n : null)) as J | null;
    if (ar && typeof ar === "object") {
      const r = num(ar.ratingValue), best = num(ar.bestRating) || 5;
      if (r && r > 0) out.rating = Math.round((r / best) * 5 * 10) / 10;
      const c = count(ar.reviewCount) ?? count(ar.ratingCount);
      if (c != null) out.reviews = Math.round(c);
      if (out.rating) break;
    }
  }
  if (!out.rating) {
    const m = html.match(/itemprop\s*=\s*["']?ratingValue["']?[^>]*content\s*=\s*["']([\d.,]+)/i) || html.match(/content\s*=\s*["']([\d.,]+)["'][^>]*itemprop\s*=\s*["']?ratingValue/i);
    if (m) { const r = normalizeNumber(m[1], true); if (r && r <= 5) out.rating = r; else if (r && r <= 10) out.rating = Math.round(r * 5) / 10; }
    const c = html.match(/itemprop\s*=\s*["']?(?:reviewCount|ratingCount)["']?[^>]*content\s*=\s*["']([\d.,]+)/i);
    if (c) { const n = count(c[1]); if (n != null) out.reviews = n; }
  }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const sm = text.match(/([\d.,]+\s*(?:b|bin|k|m)?\+?)\s*(?:adet\s*)?(?:ürün\s*)?(?:satıldı|satılmış|sold|verkauft|vendus?|vendidos?|venduti|продано)/i)
    || text.match(/(?:satış|sold|sales)\s*[:(]?\s*([\d.,]+\s*(?:b|bin|k|m)?\+?)/i);
  if (sm) { const v = kNum(sm[1]); if (v != null && v > 0 && v < 1e9) out.sold = v; }
  return out;
}

const productNodes = (html: string): J[] => ldNodes(html).filter((n) => !listed.has(n) && (isType(n, "product") || isType(n, "productgroup")));

/** Can the product be bought? Only what the page itself states; null when it doesn't say. */
export function extractAvailability(html: string): "in" | "out" | null {
  const vals: string[] = [];
  const offers = (o: unknown): void => {
    if (Array.isArray(o)) return o.forEach(offers);
    if (!o || typeof o !== "object") return;
    const r = o as J;
    if (typeof r.availability === "string") vals.push(r.availability);
    if (r.offers) offers(r.offers);
  };
  const p = productNodes(html)[0];
  if (p) { offers(p.offers); if (!vals.length) offers(p.hasVariant); }
  if (!vals.length) {
    const meta = (html.match(/<(?:meta|link)\b[^>]*>/gi) || []).find((x) => /product:availability|og:availability|itemprop\s*=\s*["']?availability/i.test(x));
    const v = meta && (attr(meta, "content") || attr(meta, "href"));
    if (v) vals.push(v);
  }
  if (!vals.length) return null;
  const out = (v: string) => /out.?of.?stock|sold.?out|discontinued|\boos\b/i.test(v);
  return vals.every(out) ? "out" : "in";
}

/** What identifies the product on the page: used to refuse comparing two different products. */
export type Ident = { gtin?: string; mpn?: string; brand?: string; name?: string };
export const cleanGtin = (v: unknown): string => {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return d.length >= 7 && d.length <= 14 ? d : "";
};
export function extractIdent(html: string): Ident {
  const p = productNodes(html)[0], out: Ident = {};
  if (!p) return out;
  const offer = (Array.isArray(p.offers) ? p.offers[0] : p.offers) as J | undefined;
  for (const o of [p, offer]) for (const k of ["gtin13", "gtin", "gtin14", "gtin12", "gtin8", "ean", "barcode"]) if (!out.gtin && o && cleanGtin(o[k])) out.gtin = cleanGtin(o[k]);
  const b = p.brand as J | string | undefined;
  const brand = typeof b === "string" ? b : b && typeof b === "object" ? String(b.name || "") : "";
  if (brand) out.brand = brand.slice(0, 80);
  if (p.mpn) out.mpn = String(p.mpn).slice(0, 60);
  if (p.name) out.name = decode(String(p.name)).slice(0, 160);
  return out;
}
