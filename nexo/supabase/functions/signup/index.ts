import { cors, json, logError, service } from "../_shared/http.ts";

/*
 * Creates an account at once, without a confirmation e-mail. Supabase's built-in mail service only delivers
 * to the project's own team, so until an SMTP provider is set up nobody else could confirm an address.
 * With SMTP in place, set EMAIL_CONFIRMATION=on: the browser then uses the normal sign-up with a link.
 * Accounts made here are marked, because nobody has proved that the address is theirs.
 */
const CONFIRM = Deno.env.get("EMAIL_CONFIRMATION") === "on";
const LANGS = ["en", "tr", "de", "es", "ar"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    if (CONFIRM) return json({ confirm: true });
    const raw = await req.text();
    let b: Record<string, unknown>;
    try { b = JSON.parse(raw.slice(0, 5000)); } catch { return json({ error: "bad_request" }, 400); }
    const email = String(b?.email ?? "").trim().toLowerCase(), password = String(b?.password ?? ""), name = String(b?.name ?? "").trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "bad_email" }, 400);
    if (password.length < 10 || password.length > 72) return json({ error: "weak" }, 400);
    const address = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const { error: limited } = await service.rpc("signup_allowed", { p_address: address });
    if (limited) return limited.message.includes("rate_limited") ? json({ error: "too_many" }, 429) : Promise.reject(limited);
    const { error } = await service.auth.admin.createUser({
      email, password, email_confirm: true, app_metadata: { address_unchecked: "true" },
      user_metadata: { full_name: name, locale: LANGS.includes(String(b.locale)) ? b.locale : "en" },
    });
    if (error?.code === "email_exists" || error?.code === "user_already_exists") return json({ error: "exists" }, 409);
    if (error?.code === "weak_password") return json({ error: "weak" }, 400);
    if (error) throw error;
    return json({ created: true });
  } catch (e) {
    await logError("signup", e);
    return json({ error: "server_error" }, 500);
  }
});
