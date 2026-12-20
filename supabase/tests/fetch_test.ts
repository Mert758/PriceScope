import { assertRejects, assertEquals } from "jsr:@std/assert@1";
import { safeFetch } from "../functions/_shared/fetcher.ts";

Deno.test("safeFetch blocks a redirect to a private address", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }))) as typeof fetch;
  try {
    await assertRejects(() => safeFetch("https://93.184.216.34/x", 2000), Error, "private address");
  } finally { globalThis.fetch = real; }
});

Deno.test("safeFetch follows a public redirect", async () => {
  const real = globalThis.fetch; let n = 0;
  globalThis.fetch = ((u: string) => Promise.resolve(n++ === 0 ? new Response(null, { status: 301, headers: { location: "/p2" } }) : new Response("ok:" + u))) as typeof fetch;
  try {
    const r = await safeFetch("https://93.184.216.34/p1", 2000);
    assertEquals(await r.text(), "ok:https://93.184.216.34/p2");
  } finally { globalThis.fetch = real; }
});
