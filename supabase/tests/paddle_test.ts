import { assertEquals } from "jsr:@std/assert@1";
Deno.env.set("SUPABASE_URL", "http://x.invalid"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x");
const { paddleVerify, paddleDiscount } = await import("../functions/_shared/paddle.ts");

async function sign(secret: string, ts: number, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${ts}:${body}`)));
  return `ts=${ts};h1=` + [...s].map((b) => b.toString(16).padStart(2, "0")).join("");
}
Deno.test("paddle signature: good, tampered, old, wrong secret", async () => {
  const ts = Math.floor(Date.now() / 1000), body = '{"event_type":"x"}';
  assertEquals(await paddleVerify(body, await sign("sek", ts, body), "sek"), true);
  assertEquals(await paddleVerify(body + " ", await sign("sek", ts, body), "sek"), false);
  assertEquals(await paddleVerify(body, await sign("sek", ts - 3600, body), "sek"), false);
  assertEquals(await paddleVerify(body, await sign("other", ts, body), "sek"), false);
  assertEquals(await paddleVerify(body, "", "sek"), false);
});
Deno.test("paddle discount priority", () => {
  const pub = { discounts: { launch: "L", country: "C", startup: "S" } };
  assertEquals(paddleDiscount(pub, { startup: true, launch: true, country: true }).id, "S");
  assertEquals(paddleDiscount(pub, { startup: false, launch: true, country: true }).id, "L");
  assertEquals(paddleDiscount(pub, { startup: false, launch: false, country: true }).id, "C");
  assertEquals(paddleDiscount({}, { startup: true, launch: true, country: true }).id, "");
});
