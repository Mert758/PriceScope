// Alert e-mails through Resend (https://resend.com). Secrets: RESEND_API_KEY and EMAIL_FROM ("PriceScope <alerts@your-domain.com>").
// Without them nothing is sent and the program tells the customer that e-mail is not set up.
const KEY = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("EMAIL_FROM") || "";
export const emailReady = () => !!(KEY && FROM);

export const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function sendEmail(to: string, subject: string, lines: string[], dir = "ltr"): Promise<boolean> {
  if (!emailReady() || !to) return false;
  const site = Deno.env.get("SITE_URL") || "";
  const html = `<div dir="${dir}" style="font:15px/1.6 system-ui,sans-serif;max-width:560px"><h2 style="font-size:18px">${escHtml(subject)}</h2><ul>${
    lines.map((l) => `<li>${escHtml(l)}</li>`).join("")}</ul>${site ? `<p><a href="${escHtml(site)}/#app">PriceScope</a></p>` : ""}</div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ from: FROM, to: [to], subject: subject.replace(/[\r\n]+/g, " ").slice(0, 150), html, text: lines.join("\n") }),
    });
    if (!r.ok) console.error("email", r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error("email", (e as Error).message); return false; }
}
