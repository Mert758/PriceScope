// deno test -A supabase/tests/unit_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { extractAvailability, extractIdent, extractPrice, isListPage, normalizeNumber } from "../functions/_shared/parse.ts";
import { robotsAllows, robotsRules } from "../functions/_shared/fetcher.ts";
import { evaluate } from "../functions/check-prices/evaluate.ts";
import { suggest } from "../functions/_shared/workspace.ts";

Deno.test("numbers in many formats", () => {
  assertEquals(normalizeNumber("1.299,90 TL"), 1299.9);
  assertEquals(normalizeNumber("$1,299.90"), 1299.9);
  assertEquals(normalizeNumber("₺15.250"), 15250);
  assertEquals(normalizeNumber("1 299,00 €"), 1299);
  assertEquals(normalizeNumber("12,5"), 12.5);
  assertEquals(normalizeNumber("1.234.567,8"), 1234567.8);
  assertEquals(normalizeNumber("1299.90", true), 1299.9);
  assertEquals(normalizeNumber(999), 999);
  assertEquals(normalizeNumber("free"), null);
});

Deno.test("JSON-LD product with offers", () => {
  const html = `<html><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"X200","offers":{"@type":"Offer","price":"1049.90","priceCurrency":"TRY"}}</script></html>`;
  assertEquals(extractPrice(html), { price: 1049.9, currency: "TRY", source: "jsonld" });
});

Deno.test("JSON-LD @graph, array type, several offers -> lowest", () => {
  const html = `<script type=application/ld+json>{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"offers":[{"price":1200},{"price":"1150","priceCurrency":"TRY"}]}]}</script>`;
  assertEquals(extractPrice(html)?.price, 1150);
});

Deno.test("broken JSON-LD falls back to meta tags", () => {
  const html = `<script type="application/ld+json">{oops</script><meta property="product:price:amount" content="14750.00"><meta property="product:price:currency" content="TRY">`;
  assertEquals(extractPrice(html), { price: 14750, currency: "TRY", source: "meta" });
});

Deno.test("microdata with visible text", () => {
  const html = `<div itemscope><span itemprop="price">15.499,00 TL</span></div>`;
  assertEquals(extractPrice(html)?.price, 15499);
});

Deno.test("no price", () => assertEquals(extractPrice("<html><body>hello</body></html>"), null));

Deno.test("robots.txt rules", () => {
  const r = robotsRules(`User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart\nDisallow: /*?sort=\nAllow: /cart/public\n`);
  assertEquals(robotsAllows(r, "/urun/x200"), true);
  assertEquals(robotsAllows(r, "/cart/123"), false);
  assertEquals(robotsAllows(r, "/cart/public/1"), true);
  assertEquals(robotsAllows(r, "/list?sort=price"), false);
  const own = robotsRules(`User-agent: *\nAllow: /\n\nUser-agent: PriceScopeBot\nDisallow: /\n`);
  assertEquals(robotsAllows(own, "/urun/x200"), false);
  assertEquals(robotsAllows(robotsRules(""), "/a"), true);
});

Deno.test("alarms and rules", () => {
  const p = { id: "p1", name: "X200", cost: 800, margin: 25, me: 1100, links: [], alarm: { type: "below" as const, value: 1000 } };
  const name = (c: string) => c.toUpperCase();
  // drop to 990: below-1000 alarm with push
  let a = evaluate(p, name, { c1: 1050 }, { c1: 990 }, { anyChange: false, dropPct: 3 });
  assertEquals(a.map((x) => [x.kind, x.reason, x.push]), [["alarm", "below", true]]);
  // already below: no repeated alarm; 2% drop is under the 3% rule
  a = evaluate(p, name, { c1: 990 }, { c1: 970 }, { anyChange: false, dropPct: 3 });
  assertEquals(a.length, 0);
  // undercut alarm
  const q = { ...p, alarm: { type: "undercut" as const } };
  a = evaluate(q, name, { c1: 1150 }, { c1: 1090 }, { anyChange: false });
  assertEquals(a.map((x) => x.reason), ["undercut"]);
  // rule: any change, push off
  a = evaluate({ ...p, alarm: null }, name, { c1: 1150 }, { c1: 1160 }, { anyChange: true, push: false });
  assertEquals(a.map((x) => [x.kind, x.push]), [["change", false]]);
  // unchanged -> nothing
  assertEquals(evaluate(p, name, { c1: 1150 }, { c1: 1150 }, { anyChange: true }).length, 0);
});

Deno.test("smart pricing example from the brief", () => {
  assertEquals(suggest(800, 25, [1000, 1050, 1100, 1150])?.price, 1100);
});

Deno.test("startup discount price only for pending/approved Pro monthly", async () => {
  Deno.env.set("SUPABASE_URL", Deno.env.get("SUPABASE_URL") || "http://localhost:54321");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "test-only");
  const { accountPrice } = await import("../functions/_shared/db.ts");
  const pro = { id: "pro", monthly: 30, yearly: 299.99 } as any, basic = { id: "basic", monthly: 10, yearly: 99.99 } as any;
  const pr = { startup: { enabled: true, plan: "pro", monthly: 22.99, maxMonths: 24 } } as any;
  const st = (status: string) => ({ startup: { status } }) as any;
  assertEquals(accountPrice(pr, st("pending"), pro, "monthly"), 22.99);
  assertEquals(accountPrice(pr, st("approved"), pro, "monthly"), 22.99);
  assertEquals(accountPrice(pr, st("rejected"), pro, "monthly"), 30);
  assertEquals(accountPrice(pr, st("approved"), pro, "yearly"), 299.99);
  assertEquals(accountPrice(pr, st("approved"), basic, "monthly"), 10);
  assertEquals(accountPrice(pr, { startup: null } as any, pro, "monthly"), 30);
  assertEquals(accountPrice({ startup: { ...pr.startup, enabled: false } } as any, st("approved"), pro, "monthly"), 30);
});

Deno.test("ProductGroup: price and stock of the variants (Shopify sizes / colours)", () => {
  const page = (av: string[]) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ProductGroup", name: "T-Shirt",
    hasVariant: av.map((a, i) => ({ "@type": "Product", sku: "s" + i, gtin13: "400638133393" + i, offers: { "@type": "Offer", price: 22.8 + i, priceCurrency: "USD", availability: "https://schema.org/" + a } })) })}</script>`;
  const r = extractPrice(page(["OutOfStock", "InStock"]));
  if (r?.price !== 22.8 || r.currency !== "USD" || r.source !== "jsonld") throw new Error(JSON.stringify(r));
  if (extractAvailability(page(["OutOfStock", "InStock"])) !== "in") throw new Error("one size left = in stock");
  if (extractAvailability(page(["OutOfStock", "OutOfStock"])) !== "out") throw new Error("no size left = out of stock");
  if (extractIdent(page(["InStock"])).gtin) throw new Error("one size's barcode is not the product's barcode");
});

Deno.test("a removed product that leads to a category page has no price", () => {
  const P = (n: string, p: number) => ({ "@type": "ListItem", item: { "@type": "Product", name: n, offers: { "@type": "Offer", price: p, priceCurrency: "TRY" } } });
  const cat = `<script type="application/ld+json">${JSON.stringify({ "@type": ["WebPage", "CollectionPage"], mainEntity: { "@type": "ItemList", itemListElement: [P("A", 899), P("B", 799)] } })}</script><span itemprop="price">899</span>`;
  assertEquals([extractPrice(cat), isListPage(cat), extractAvailability(cat), extractIdent(cat)], [null, true, null, {}]);
  // a product page with a "similar products" list keeps its own price
  const own = cat + `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "X", offers: { price: 5000, priceCurrency: "TRY" } })}</script>`;
  assertEquals([extractPrice(own)?.price, isListPage(own)], [5000, false]);
});

Deno.test("Shopify: the currency the shop shows wins over a wrong one in the structured data", () => {
  const ld = `<script type="application/ld+json">{"@type":"Product","offers":{"price":104,"priceCurrency":"USD"}}</script>`;
  const eur = `<script>Shopify.currency = {"active":"EUR","rate":"0.94"};</script>`, og = `<meta property='og:price:amount' content='104,95'><meta property='og:price:currency' content='EUR'>`;
  assertEquals(extractPrice(ld + eur + og), { price: 104.95, currency: "EUR", source: "meta" });
  assertEquals(extractPrice(ld + eur), { price: 104, currency: "EUR", source: "jsonld" });
  assertEquals(extractPrice(ld + eur.replace("EUR", "USD") + og.replace("EUR", "USD")), { price: 104, currency: "USD", source: "jsonld" });
});
