// deno test -A supabase/tests/monitor_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { cleanGtin, extractAvailability, extractIdent } from "../functions/_shared/parse.ts";
import { crossedAverage, evaluate } from "../functions/check-prices/evaluate.ts";
import { route } from "../functions/api/route.ts";

// the shared database client needs an address before it is loaded; nothing is contacted
Deno.env.set("SUPABASE_URL", "http://localhost:1"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test");
const { curCode, parseEcb, rate } = await import("../functions/_shared/fx.ts");

const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

Deno.test("availability: only what the page states", () => {
  assertEquals(extractAvailability(ld({ "@type": "Product", offers: { price: 5, availability: "https://schema.org/OutOfStock" } })), "out");
  assertEquals(extractAvailability(ld({ "@type": "Product", offers: [{ availability: "OutOfStock" }, { availability: "InStock" }] })), "in");
  assertEquals(extractAvailability('<meta property="product:availability" content="out of stock">'), "out");
  assertEquals(extractAvailability("<p>hello</p>"), null);
});

Deno.test("product identity", () => {
  assertEquals(extractIdent(ld({ "@type": "Product", name: "A &amp; B", gtin13: "0012345678905", brand: { name: "Acme" } })), { gtin: "12345678905", brand: "Acme", name: "A & B" });
  assertEquals(cleanGtin("00012345678905"), cleanGtin("012345678905"));   // the same barcode with and without leading zeros
  assertEquals(cleanGtin("12"), "");
});

Deno.test("exchange rates", () => {
  const fx = parseEcb(`<Cube time='2026-12-22'><Cube currency='USD' rate='1.2'/><Cube currency='TRY' rate='48'/><Cube currency='GBP' rate='0.8'/><Cube currency='CHF' rate='0.9'/><Cube currency='JPY' rate='180'/></Cube>`)!;
  assertEquals(fx.asOf, "2026-12-22");
  assertEquals(Math.round(rate(fx, "USD", "TRY")! * 100) / 100, 40);
  assertEquals(rate(fx, "EUR", "EUR"), 1);
  assertEquals(rate(fx, "XYZ", "EUR"), null);
  assertEquals(rate(null, "USD", "EUR"), null);
  assertEquals(rate(null, "USD", "USD"), 1);
  assertEquals(parseEcb("<html>error</html>"), null);
  assertEquals([curCode("TL"), curCode("$"), curCode("eur"), curCode("??")], ["TRY", "USD", "EUR", ""]);
});

Deno.test("rise rule and market average", () => {
  const p = { id: "p", name: "P", cost: 1, margin: 1, me: 100, links: [] };
  const hits = (to: number, rules: object) => evaluate(p, () => "A", { a: 100 }, { a: to }, rules).length;
  assertEquals([hits(106, { risePct: 5 }), hits(104, { risePct: 5 }), hits(150, {}), hits(96, { dropPct: 3 })], [1, 0, 0, 1]);
  assertEquals(crossedAverage(100, { a: 110, b: 100 }, { a: 90, b: 100 }), 95);
  assertEquals(crossedAverage(100, { a: 90 }, { a: 80 }), null);   // was already above: no second alert
});

Deno.test("api addresses", () => {
  const r = (p: string) => route(new URL("https://x.supabase.co" + p));
  assertEquals(r("/functions/v1/api/products"), { kind: "products" });
  assertEquals(r("/api/products/p1/history?days=9999"), { kind: "history", id: "p1", days: 1830 });
  assertEquals(r("/api/products/p1/history?days=abc"), { kind: "history", id: "p1", days: 30 });
  assertEquals(r("/api/other"), null);
});

Deno.test("shops take turns", async () => {
  const src = await Deno.readTextFile(new URL("../functions/check-prices/index.ts", import.meta.url));
  const f = src.slice(src.indexOf("export function takeTurns"), src.indexOf("const hostOf"));
  const mod = await import("data:application/typescript;base64," + btoa(f));
  assertEquals(mod.takeTurns(["a1", "a2", "a3", "b1", "c1", "c2"], (x: string) => x[0]), ["a1", "b1", "c1", "a2", "c2", "a3"]);
  assertEquals(mod.takeTurns([], () => ""), []);
});
