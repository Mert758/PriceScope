// paddle-webhook: keeps accounts and payments in sync with Paddle (signature checked with the stored webhook secret).
import { admin } from "../_shared/db.ts";
import { paddleSecret, paddleVerify } from "../_shared/paddle.ts";

const STATUS: Record<string, string> = { trialing: "trial", active: "active", past_due: "past_due", paused: "past_due", canceled: "cancelled" };

async function accountId(d: any): Promise<string | null> {
  const id = d?.custom_data?.account_id;
  if (id) return String(id);
  if (d?.subscription_id || d?.id) {
    const { data } = await admin.from("accounts").select("id").eq("paddle_subscription", d.subscription_id || d.id).maybeSingle();
    if (data) return data.id;
  }
  return null;
}

Deno.serve(async (req) => {
  const raw = await req.text();
  const sec = await paddleSecret();
  if (!sec.webhookSecret || !(await paddleVerify(raw, req.headers.get("paddle-signature") || "", sec.webhookSecret))) {
    return new Response("bad signature", { status: 401 });
  }
  let ev: any;
  try { ev = JSON.parse(raw); } catch { return new Response("bad body", { status: 400 }); }
  const d = ev.data || {};
  try {
    if (String(ev.event_type).startsWith("subscription.")) {
      const id = await accountId(d);
      if (id) {
        const st = STATUS[d.status] || "past_due";
        const item = (d.items || [])[0];
        const patch: Record<string, unknown> = {
          status: st, paddle_subscription: d.id, paddle_customer: d.customer_id || null,
          renews: d.next_billed_at || d.current_billing_period?.ends_at || null,
        };
        if (st === "trial") patch.trial_ends = item?.trial_dates?.ends_at || d.current_billing_period?.ends_at || null;
        if (d.custom_data?.plan) patch.plan = d.custom_data.plan;
        if (d.custom_data?.cycle) patch.cycle = d.custom_data.cycle;
        const { data: cur } = await admin.from("accounts").select("status").eq("id", id).maybeSingle();
        if (cur?.status === "suspended") delete patch.status; // never lift an admin suspension automatically
        await admin.from("accounts").update(patch).eq("id", id);
      }
    } else if (ev.event_type === "transaction.completed") {
      const id = await accountId({ ...d, id: undefined });
      const total = Number(d.details?.totals?.grand_total || 0) / 100;
      if (id && total > 0) {
        const { data: acc } = await admin.from("accounts").select("company,plan,cycle,currency").eq("id", id).maybeSingle();
        await admin.from("payments").upsert({
          account_id: id, company: acc?.company || "", plan: d.custom_data?.plan || acc?.plan || "", cycle: d.custom_data?.cycle || acc?.cycle || "monthly",
          amount: total, currency: acc?.currency || d.currency_code, kind: d.origin === "subscription_recurring" ? "renewal" : "new",
          ref: d.id, ts: d.billed_at || d.created_at || new Date().toISOString(),
        }, { onConflict: "ref" });
      }
    }
  } catch (e) {
    console.error(ev.event_type, e);
    return new Response("handler error", { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
