import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ButtonLink, Field, Notice, useFeedback } from "@/components/ui";
import { explain } from "@/data/live-store";
import { CONNECTED } from "@/lib/config";
import { rules, useForm } from "@/lib/form";
import { db } from "@/lib/session";
import { useSite } from "@/lib/site";
import { LEGAL } from "./legal-text";

export function Contact() {
  const { t } = useTranslation(), { attempt } = useFeedback(), { contact } = useSite(), [sent, setSent] = useState(false), [busy, setBusy] = useState(false);
  const f = useForm({ name: "", email: "", company: "", message: "" }, { name: [rules.required, rules.max(120)], email: [rules.required, rules.email], company: [rules.max(160)], message: [rules.required, (v) => (v.trim().length < 10 ? "contact.short" : null), rules.max(5000)] });
  const send = async () => { if (!f.valid()) return; setBusy(true); const ok = await attempt(async () => { const v = f.values, { error } = await db().rpc("contact_sales", { p_name: v.name, p_email: v.email, p_company: v.company, p_message: v.message }); if (error) throw explain(error); return true; }); setBusy(false); if (ok) setSent(true); };
  return <div className="mx-auto max-w-xl px-5 py-16"><title>{`${t("contact.title")} | NEXO`}</title><h1 className="text-3xl tracking-tight">{t("contact.title")}</h1><p className="mt-2 mb-8 text-soft">{t("contact.sub")}</p>
    {!CONNECTED ? <Notice tone="warn" action={contact.email ? <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a> : undefined}>{t("contact.notConnected")}</Notice> : sent ? <Notice tone="good">{t("contact.sent", { email: f.values.email })}</Notice> : <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {(["name", "email", "company"] as const).map((k) => <Field key={k} label={k === "company" ? `${t("contact.company")} (${t("common.optional")})` : t(k === "name" ? "contact.name" : "auth.email")} error={f.errors[k] && t(f.errors[k])}>{(a) => <input {...a} {...f.bind(k)} type={k === "email" ? "email" : "text"} autoComplete={k === "company" ? "organization" : k} />}</Field>)}
      <Field label={t("contact.message")} error={f.errors.message && t(f.errors.message)}>{(a) => <textarea {...a} {...f.bind("message")} rows={6} />}</Field><Button type="submit" busy={busy}>{t("contact.send")}</Button></form>}</div>;
}

function Legal({ doc, title }: { doc: "privacy" | "terms"; title: string }) {
  const { t, i18n } = useTranslation(), { contact: c } = useSite(), lang = i18n.language === "tr" ? "tr" : "en", rows = [c.company, c.address, c.register, c.email, c.phone].filter(Boolean);
  return <div className="mx-auto max-w-3xl px-5 py-16"><title>{`${title} | NEXO`}</title><h1 className="text-3xl tracking-tight">{title}</h1><p className="mt-2 mb-6 text-sm text-muted">{t("legal.updated")}</p>{i18n.language !== lang && <Notice>{t("legal.englishOnly")}</Notice>}
    <div lang={lang} dir="ltr" className="mt-6 space-y-4 text-soft [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:text-ink">
      {LEGAL[lang][doc].map(([head, ...body]) => <section key={head} className="space-y-3"><h2>{head}</h2>{body.map((b, n) => typeof b === "string" ? <p key={n}>{b}</p> : <ul key={n} className="list-disc space-y-1.5 ps-5">{b.map((x) => <li key={x}>{x}</li>)}</ul>)}</section>)}
      <section><h2>{lang === "tr" ? "İşletmeci ve iletişim" : "Operator and contact"}</h2>{rows.length ? <p className="mt-3">{rows.map((x) => <span key={x} className="block">{x}</span>)}</p> : <p className="mt-3">{t("legal.missing")}</p>}</section>
    </div></div>;
}
export const Privacy = () => { const { t } = useTranslation(); return <Legal doc="privacy" title={t("foot.privacy")} />; };
export const Terms = () => { const { t } = useTranslation(); return <Legal doc="terms" title={t("foot.terms")} />; };
export function NotFound() { const { t } = useTranslation(); return <div className="mx-auto max-w-md px-5 py-28 text-center"><h1 className="text-3xl">{t("err.notFound")}</h1><p className="mt-2 mb-6 text-soft">{t("err.notFoundBody")}</p><ButtonLink to="/">{t("err.home")}</ButtonLink></div>; }
