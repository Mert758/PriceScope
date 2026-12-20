// signup: creates the customer's account at once (no confirmation e-mail), so Supabase's e-mail sending limit
// can never block a purchase. The browser then signs in with the same e-mail and password.
//  - at most 5 sign-ups per hour from one internet address (signup_log)
//  - an address that is already in use (confirmed, or already used) is refused
//  - an earlier half-finished sign-up for the same address (never confirmed, no data) is replaced
import { json, preflight } from "../_shared/http.ts";
import { admin } from "../_shared/db.ts";

const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const f = await req.json().catch(() => ({}));
    const email = clean(f.email, 200).toLowerCase(), password = String(f.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: "email" }, 400);
    if (password.length < 8 || password.length > 200) return json({ error: "pass" }, 400);
    if (!clean(f.name, 120) || !clean(f.company, 120)) return json({ error: "fill" }, 400);

    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const { count } = await admin.from("signup_log").select("id", { count: "exact", head: true })
      .eq("ip", ip).gt("ts", new Date(Date.now() - 3600e3).toISOString());
    if ((count || 0) >= 5) return json({ error: "too_many" }, 429);
    await admin.from("signup_log").insert({ ip });

    // an earlier sign-up for this address that was never confirmed and never used: remove it first
    const { data: old } = await admin.rpc("auth_user_state", { e: email });
    if (old && old.id) {
      if (old.confirmed || (old.status && old.status !== "pending")) return json({ error: "exists" }, 409);
      await admin.auth.admin.deleteUser(old.id);
    }

    const meta: Record<string, unknown> = {
      name: clean(f.name, 120), company: clean(f.company, 120), site: clean(f.site, 200), sector: clean(f.sector, 20),
      plan: ["basic", "growth", "pro"].includes(f.plan) ? f.plan : "growth", cycle: f.cycle === "yearly" ? "yearly" : "monthly",
    };
    if (f.startup && typeof f.startup === "object") meta.startup = { founded: clean(f.startup.founded, 10), regNo: clean(f.startup.regNo, 40), proofUrl: clean(f.startup.proofUrl, 300) };
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta });
    if (error) {
      const m = String(error.message || "");
      return json({ error: /registered|exists|already/i.test(m) ? "exists" : /password/i.test(m) ? "pass" : "server", detail: m.slice(0, 200) }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
