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
  for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) if (o[k]) walk(o[k], out);
}

export function fromJsonLd(html: string): Found | null {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  const nodes: J[] = [];
  for (const m of html.matchAll(re)) {
    try {
      walk(JSON.parse(m[1].trim()), nodes);
    } catch { /* broken JSON-LD blocks are common; skip them */ }
  }
  const products = nodes.filter((n) => isType(n, "product") || isType(n, "productgroup"));
  for (const p of products) {
    const r = offerPrice(p.offers);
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
  return fromJsonLd(html) ?? fromMeta(html) ?? fromMicrodata(html);
}
