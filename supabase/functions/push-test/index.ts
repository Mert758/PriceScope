// push-test: sends a test alarm to the signed-in customer's phones/computers.
import { json, preflight } from "../_shared/http.ts";
import { getAccount, isActive, orgOf, userFrom } from "../_shared/db.ts";
import { pt, pushReady, sendPush } from "../_shared/push.ts";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const user = await userFrom(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  const acc = await getAccount((await orgOf(user.id)).id);
  if (!acc || !isActive(acc)) return json({ error: "subscription_required" }, 402);
  if (!pushReady()) return json({ error: "push_not_configured" }, 503);
  const body = await req.json().catch(() => ({}));
  const lang = String(body.lang || "tr");
  const r = await sendPush(acc.id, { title: "PriceScope", body: pt(lang, "test"), tag: "ps-test" });
  return json(r);
});
