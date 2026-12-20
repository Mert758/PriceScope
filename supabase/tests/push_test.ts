// Checks that Web Push encryption works in Deno: deno test -A supabase/tests/push_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import webpush from "npm:web-push@3.6.7";

Deno.test("VAPID keys + encrypted request", async () => {
  const keys = webpush.generateVAPIDKeys();
  // a fake browser subscription (P-256 key + 16-byte auth secret)
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: b64u(raw), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } };
  const req = webpush.generateRequestDetails(sub, JSON.stringify({ title: "t", body: "b" }), {
    vapidDetails: { subject: "mailto:a@b.co", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60,
  });
  assertEquals(req.method, "POST");
  assertEquals(req.headers["Content-Encoding"], "aes128gcm");
  assert(String(req.headers["Authorization"]).startsWith("vapid t="));
  assert((req.body as Uint8Array).length > 50);
});
