// admin-login: sign-in with the admin USER NAME (typed into the normal login form) + the admin account's password.
// The admin's e-mail address never leaves the server: the name is matched here, the password is checked by
// Supabase Auth, and only the resulting session tokens go back to the browser.
import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/http.ts";
import { admin } from "../_shared/db.ts";

const DEFAULT_USER = "Admin.123.!!";
const pause = () => new Promise((r) => setTimeout(r, 900)); // slows down guessing

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const { user, password } = await req.json().catch(() => ({}));
    const u = String(user || "").trim(), pw = String(password || "");
    if (!u || !pw || u.length > 100 || pw.length > 200) { await pause(); return json({ error: "login" }, 401); }
    const { data: row } = await admin.from("admin_settings").select("value").eq("key", "login").maybeSingle();
    const want = String(row?.value?.user || DEFAULT_USER);
    if (u.toLowerCase() !== want.toLowerCase()) { await pause(); return json({ error: "login" }, 401); }
    const { data: adm } = await admin.from("admins").select("user_id").order("created_at").limit(1).maybeSingle();
    if (!adm) { await pause(); return json({ error: "login" }, 401); }
    const { data: au } = await admin.auth.admin.getUserById(adm.user_id);
    const email = au?.user?.email;
    if (!email) { await pause(); return json({ error: "login" }, 401); }
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email, password: pw });
    if (error?.status === 429) return json({ error: "too_many" }, 429);
    if (error || !data.session) { await pause(); return json({ error: "login" }, 401); }
    return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (e) {
    console.error(e);
    return json({ error: "login" }, 401);
  }
});
