// deno test -A supabase/tests/shopify_test.ts
import { assertEquals } from "jsr:@std/assert@1";
Deno.env.set("SUPABASE_URL", "http://localhost:1"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test");
const { buyUrl, pickItem, productLink, readOrder, shopifyVerify } = await import("../functions/_shared/shopify.ts");

Deno.test("product links", () => {
  assertEquals(productLink("shop.com/products/pro?variant=42&x=1"), { base: "https://shop.com/products/pro", origin: "https://shop.com", variant: "42" });
  assertEquals(productLink("https://shop.com/tr/collections/all/products/pro/")?.base, "https://shop.com/tr/products/pro");
  assertEquals([productLink("https://shop.com/pages/pro"), productLink("http://shop.com/products/pro"), productLink("x")], [null, null, null]);
});
Deno.test("variant and subscription plan", () => {
  const p = { variants: [{ id: 1, price: 35000 }, { id: 2, price: 9900 }], selling_plan_groups: [{ selling_plans: [{ id: 7, name: "Deliver every year" }, { id: 8, name: "Deliver every month" }] }] };
  assertEquals(pickItem(p, "", "monthly"), { variant: "1", price: 350, plan: "8" }); assertEquals(pickItem(p, "2", "yearly"), { variant: "2", price: 99, plan: "7" });
  assertEquals(pickItem(p, "99", "monthly"), null); assertEquals(pickItem({ variants: [{ id: 1, price: 100 }] }, "", "monthly"), { variant: "1", price: 1 });
  assertEquals(buyUrl({ url: "https://s.com/products/a", variant: "1", plan: "8", price: 1, cur: "TRY", title: "" }), "https://s.com/products/a?variant=1&selling_plan=8");
  // discount code of the launch offer: Shopify applies it, then opens the product with the same subscription
  assertEquals(buyUrl({ url: "https://s.com/products/a", variant: "1", plan: "8", price: 1, cur: "TRY", title: "" }, "PS10"), "https://s.com/discount/PS10?redirect=" + encodeURIComponent("/products/a?variant=1&selling_plan=8"));
  assertEquals(buyUrl({ url: "https://s.com/products/a", variant: "1", price: 1, cur: "TRY", title: "" }, "a/../b"), "https://s.com/products/a?variant=1");
});
Deno.test("signature: right, tampered, missing", async () => {
  const b = new TextEncoder().encode('{"id":1}'), k = await crypto.subtle.importKey("raw", new TextEncoder().encode("s3cret"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const h = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, b))));
  assertEquals([await shopifyVerify(b, h, "s3cret"), await shopifyVerify(new TextEncoder().encode('{"id":2}'), h, "s3cret"), await shopifyVerify(b, "", "s3cret"), await shopifyVerify(b, h, "")], [true, false, false, false]);
});
Deno.test("orders: only our products count", () => {
  const P = { pro_monthly: { url: "", variant: "11", price: 1, cur: "", title: "" } };
  assertEquals(readOrder({ id: 5, line_items: [{ variant_id: 3 }] }, P), null);
  const o = readOrder({ id: 5, name: "#1001", email: "A@b.co", currency: "TRY", customer: { id: 9 }, processed_at: "2026-12-24T00:00:00Z", discount_codes: [{ code: "PS10" }], discount_applications: [{ type: "discount_code", code: "ps10" }, { type: "automatic", title: "x" }], line_items: [{ variant_id: 3 }, { variant_id: 11, price: "350.00", discount_allocations: [{ amount: "50.00" }] }] }, P);
  assertEquals(o, { id: "5", name: "#1001", email: "A@b.co", customer: "9", plan: "pro", cycle: "monthly", amount: 300, currency: "TRY", codes: "ps10", ts: "2026-12-24T00:00:00Z" });
});
