// support-mail: e-mails every message of the website's contact form to the owner.
// Called by the database (new message + retry job every 10 minutes). It takes no input: it only sends messages that are saved and not
// e-mailed yet, always to the fixed address below, so calling it from outside can't send anything else. Secret: RESEND_API_KEY.
import { createClient } from "jsr:@supabase/supabase-js@2";

const TO = "myilmazerolgac@gmail.com";
const FROM = Deno.env.get("SUPPORT_FROM") || "PriceScope <onboarding@resend.dev>";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const line = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ ok: false, reason: "RESEND_API_KEY missing" });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: rows, error } = await db.rpc("support_mail_claim");
  if (error) { console.error(error.message); return json({ ok: false, reason: "db" }, 500); }
  let sent = 0, failed = 0;
  for (const r of rows ?? []) {
    let problem = "";
    try {
      const email = line(r.email);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `support-${r.id}` },
        body: JSON.stringify({
          from: FROM, to: [TO],
          ...(/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) ? { reply_to: email } : {}),
          subject: `PriceScope mesajı: ${line(r.subject) || line(r.name) || "Konu yok"}`.slice(0, 200),
          text: `Ad: ${line(r.name)}\nE-posta: ${email}\nKonu: ${line(r.subject) || "-"}\nTarih: ${new Date(r.created_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}\n\n${r.message ?? ""}\n\n--\nPriceScope iletişim formu. Bu e-postayı yanıtlarsanız cevabınız doğrudan müşteriye gider.`,
        }),
      });
      if (!res.ok) problem = `${res.status} ${(await res.text()).slice(0, 300)}`;
    } catch (e) { problem = String(e).slice(0, 300); }
    await db.from("support_mail").update(problem ? { error: problem } : { sent_at: new Date().toISOString(), error: null }).eq("request_id", r.id);
    if (problem) { failed++; console.error("support-mail", r.id, problem); } else sent++;
  }
  return json({ ok: failed === 0, sent, failed });
});
