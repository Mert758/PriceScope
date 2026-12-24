import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, ButtonLink, Field, Notice, useFeedback } from "@/components/ui";
import { explain } from "@/data/live-store";
import { CONNECTED } from "@/lib/config";
import { rules, useForm } from "@/lib/form";
import { db } from "@/lib/session";
import { useSite } from "@/lib/site";

export function Contact() {
  const { t } = useTranslation(), { attempt } = useFeedback(), { contact } = useSite(), [sent, setSent] = useState(false), [busy, setBusy] = useState(false);
  const f = useForm({ name: "", email: "", company: "", message: "" }, { name: [rules.required, rules.max(120)], email: [rules.required, rules.email], company: [rules.max(160)], message: [rules.required, (v) => (v.trim().length < 10 ? "contact.short" : null), rules.max(5000)] });
  const send = async () => { if (!f.valid()) return; setBusy(true); const ok = await attempt(async () => { const v = f.values, { error } = await db().rpc("contact_sales", { p_name: v.name, p_email: v.email, p_company: v.company, p_message: v.message }); if (error) throw explain(error); return true; }); setBusy(false); if (ok) setSent(true); };
  return <div className="mx-auto max-w-xl px-5 py-16"><title>{`${t("contact.title")} | NEXO`}</title><h1 className="text-3xl tracking-tight">{t("contact.title")}</h1><p className="mt-2 mb-8 text-soft">{t("contact.sub")}</p>
    {!CONNECTED ? <Notice tone="warn" action={contact.email ? <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a> : undefined}>{t("contact.notConnected")}</Notice> : sent ? <Notice tone="good">{t("contact.sent", { email: f.values.email })}</Notice> : <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {(["name", "email", "company"] as const).map((k) => <Field key={k} label={k === "company" ? `${t("contact.company")} (${t("common.optional")})` : t(k === "name" ? "contact.name" : "auth.email")} error={f.errors[k] && t(f.errors[k])}>{(a) => <input {...a} {...f.bind(k)} type={k === "email" ? "email" : "text"} autoComplete={k === "company" ? "organization" : k} />}</Field>)}
      <Field label={t("contact.message")} error={f.errors.message && t(f.errors.message)}>{(a) => <textarea {...a} {...f.bind("message")} rows={6} />}</Field><Button type="submit" busy={busy}>{t("contact.send")}</Button></form>}</div>;
}

function Legal({ title, children }: { title: string; children: ReactNode }) {
  const { t, i18n } = useTranslation(), { contact: c } = useSite();
  return <div className="mx-auto max-w-3xl px-5 py-16"><title>{`${title} | NEXO`}</title><h1 className="text-3xl tracking-tight">{title}</h1><p className="mt-2 mb-6 text-sm text-muted">{t("legal.updated")}</p><div className="space-y-3"><Notice tone="warn">{t("legal.draft")}</Notice>{i18n.language !== "en" && <Notice>{t("legal.englishOnly")}</Notice>}</div>
    <div lang="en" dir="ltr" className="mt-8 space-y-4 text-soft [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:text-ink [&_li]:ms-5 [&_li]:list-disc">{children}<h2>Operator</h2>{c.company ? <p>{[c.company, c.address, c.register, c.email].filter(Boolean).map((x) => <span key={x} className="block">{x}</span>)}</p> : <p>{t("legal.missing")}</p>}</div></div>;
}
export const Privacy = () => { const { t } = useTranslation(); return <Legal title={t("land.privacy")}>
  <p>This notice describes which data NEXO processes and why. It reflects how the software works. The operator adds legal bases, retention periods and contact details.</p>
  <h2>Data in your account</h2><ul><li>Your name, e-mail address, language and login data.</li><li>The business records you enter or import: sales, products, customers, expenses, invoices, cash movements and receipts.</li><li>Your conversations with the analyst and your decisions about recommendations.</li></ul>
  <h2>What it is used for</h2><p>Only to provide the service: to calculate, show and store your figures. Records of one business are separated from all others by access rules in the database. Administrators of the platform see accounts, subscriptions and usage numbers, not your business records.</p>
  <h2>Service providers</h2><ul><li>Supabase stores the database, files and logins.</li><li>Anthropic processes a question when the language model is enabled. It receives the question, earlier turns of that conversation and calculated figures, which can include product and customer names.</li><li>When a business connects its own AI account to a department (Anthropic, OpenAI, Google or ElevenLabs), that provider receives the questions, figures and texts of that department under the business's own contract with it. The key is stored encrypted.</li><li>When a business connects its social media (through Buffer or a Telegram bot), that service receives the posts and pictures the business publishes from NEXO, and nothing else.</li><li>Shopify or Stripe processes payments. Card details never reach NEXO. From Shopify, NEXO receives the order number, e-mail address, plan and amount.</li></ul>
  <h2>The demo</h2><p>The demo runs in your browser and stores its data there. Nothing you enter in it is sent to us.</p>
  <h2>Storage in your browser</h2><p>NEXO stores your login, language, theme and chosen business in your browser; without “Remember me” the login ends with the tab. It uses no advertising or tracking cookies.</p>
  <h2>Your control</h2><p>You can export all records and delete your business or your account under Settings, Your data. Deleting removes the records from the live database at once. Backups expire on the schedule of the hosting provider.</p>
</Legal>; };
export const Terms = () => { const { t } = useTranslation(); return <Legal title={t("land.terms")}>
  <h2>The service</h2><p>NEXO calculates and explains business figures from the records you provide. Its results depend on those records being complete and correct.</p>
  <h2>No professional advice</h2><p>NEXO gives no accounting, tax, legal or investment advice. Forecasts are estimates. AI-generated insights may contain errors. Verify important financial decisions, with a professional where needed.</p>
  <h2>Your account</h2><ul><li>Keep your login safe and give correct details.</li><li>Only upload data that you are allowed to process.</li><li>Do not try to access other customers' data or to disturb the service.</li></ul>
  <h2>Trial and payment</h2><p>The trial lasts 14 days and ends by itself without a charge. Paid plans renew monthly until cancelled. You can cancel at any time to the end of the paid period.</p>
  <h2>Your data</h2><p>Your records remain yours. You can export and delete them at any time, also after a plan has ended.</p>
</Legal>; };
export function NotFound() { const { t } = useTranslation(); return <div className="mx-auto max-w-md px-5 py-28 text-center"><h1 className="text-3xl">{t("err.notFound")}</h1><p className="mt-2 mb-6 text-soft">{t("err.notFoundBody")}</p><ButtonLink to="/">{t("err.home")}</ButtonLink></div>; }
