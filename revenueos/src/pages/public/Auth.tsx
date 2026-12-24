import { useEffect, useState, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import type { AuthError } from "@supabase/supabase-js";
import { FormPage } from "@/components/site";
import { Button, ButtonLink, Check, Empty, Field, Loading, Notice } from "@/components/ui";
import { CONNECTED } from "@/lib/config";
import { callFunction } from "@/lib/functions";
import { rules, useForm } from "@/lib/form";
import { db, supabase, useSession } from "@/lib/session";

const here = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href;
const reason = (e: AuthError) => {
  if (e.code === "invalid_credentials") return "auth.wrong";
  if (e.code === "email_not_confirmed") return "auth.notConfirmed";
  if (e.code === "weak_password" || e.code === "same_password") return "auth.weak";
  if (e.status === 429 || e.code?.startsWith("over_")) return "auth.tooMany";
  if (e.code === "email_address_invalid" || e.code === "validation_failed") return "auth.badEmail";
  return "auth.failed";
};
const email = [rules.required, rules.email], password = [rules.required, (v: string) => (v.length < 10 ? "auth.short" : null)];
const NotConnected = ({ title }: { title: string }) => { const { t } = useTranslation(); return <FormPage title={title}><div className="panel"><Empty title={t("auth.notConnected")} action={<ButtonLink to="/demo">{t("auth.tryDemo")}</ButtonLink>}>{t("auth.notConnectedBody")}</Empty></div></FormPage>; };
const Err = ({ k, children }: { k: string | null; children?: ReactNode }) => { const { t } = useTranslation(); return k ? <Notice tone="bad" action={children}>{t(k)}</Notice> : null; };

export function Signup() {
  const { t, i18n } = useTranslation(), nav = useNavigate(), { session } = useSession(), [agree, setAgree] = useState(false), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const f = useForm({ name: "", email: "", password: "" }, { name: [rules.required, rules.max(120)], email, password });
  if (!CONNECTED) return <NotConnected title={t("auth.signup")} />;
  if (session) return <Navigate to="/app" replace />;
  const submit = async () => {
    const ok = f.valid();
    if (!ok) return;
    if (!agree) return setError("auth.agreeError");
    setBusy(true); setError(null);
    const address = f.values.email.trim(), made = await callFunction<{ created?: boolean; confirm?: boolean }>("signup", { email: address, password: f.values.password, name: f.values.name.trim(), locale: i18n.language });
    if (!made.data) { setBusy(false); return setError(({ exists: "auth.exists", weak: "auth.weak", too_many: "auth.tooMany", bad_email: "auth.badEmail" } as Record<string, string>)[made.error] ?? "auth.failed"); }
    if (made.data.created) { const { error: x } = await db().auth.signInWithPassword({ email: address, password: f.values.password }); setBusy(false); return x ? setError(reason(x)) : undefined; }
    // The installation asks for a confirmed address: the normal sign-up sends the link.
    const { data, error: e } = await db().auth.signUp({ email: f.values.email.trim(), password: f.values.password, options: { data: { full_name: f.values.name.trim(), locale: i18n.language }, emailRedirectTo: here("app") } });
    setBusy(false);
    if (e) return setError(reason(e));
    // An address that already has an account gives the same page, so nobody can find out who is registered.
    nav(data.session ? "/app" : "/verify", { state: { email: f.values.email.trim() } });
  };
  return <FormPage title={t("auth.signup")} sub={t("auth.signupSub")}><form noValidate className="panel space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
    <Err k={error} />
    <Field label={t("auth.name")} error={f.errors.name && t(f.errors.name)}>{(a) => <input {...a} {...f.bind("name")} autoComplete="name" />}</Field>
    <Field label={t("auth.email")} error={f.errors.email && t(f.errors.email)}>{(a) => <input {...a} {...f.bind("email")} type="email" autoComplete="email" />}</Field>
    <Field label={t("auth.password")} hint={t("auth.passwordHint")} error={f.errors.password && t(f.errors.password)}>{(a) => <input {...a} {...f.bind("password")} type="password" autoComplete="new-password" />}</Field>
    <Check label={<>{t("auth.agree")} <Link className="link" to="/terms" target="_blank">{t("land.terms")}</Link>, <Link className="link" to="/privacy" target="_blank">{t("land.privacy")}</Link></>} checked={agree} onChange={setAgree} />
    <Button type="submit" className="w-full" busy={busy}>{t("auth.create")}</Button>
  </form><p className="mt-5 text-center text-soft">{t("auth.haveAccount")} <Link className="link" to="/login">{t("auth.login")}</Link></p></FormPage>;
}

export function Login() {
  const { t } = useTranslation(), { session } = useSession(), { state } = useLocation(), nav = useNavigate(), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const f = useForm({ email: "", password: "" }, { email, password: [rules.required] });
  if (!CONNECTED) return <NotConnected title={t("auth.login")} />;
  if (session) return <Navigate to={typeof state?.from === "string" ? state.from : "/app"} replace />;
  const submit = async () => { if (!f.valid()) return; setBusy(true); setError(null); const { error: e } = await db().auth.signInWithPassword({ email: f.values.email.trim(), password: f.values.password }); setBusy(false); if (e) setError(reason(e)); };
  return <FormPage title={t("auth.login")} sub={t("auth.loginSub")}><form noValidate className="panel space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
    <Err k={error}>{error === "auth.notConfirmed" && <Button size="sm" kind="secondary" onClick={() => nav("/verify", { state: { email: f.values.email.trim() } })}>{t("auth.resend")}</Button>}</Err>
    <Field label={t("auth.email")} error={f.errors.email && t(f.errors.email)}>{(a) => <input {...a} {...f.bind("email")} type="email" autoComplete="email" />}</Field>
    <Field label={t("auth.password")} error={f.errors.password && t(f.errors.password)}>{(a) => <input {...a} {...f.bind("password")} type="password" autoComplete="current-password" />}</Field>
    <Button type="submit" className="w-full" busy={busy}>{t("auth.login")}</Button><p className="text-center"><Link className="link" to="/forgot">{t("auth.forgot")}</Link></p>
  </form><p className="mt-5 text-center text-soft">{t("auth.noAccount")} <Link className="link" to="/signup">{t("auth.create")}</Link></p></FormPage>;
}

export function Forgot() {
  const { t } = useTranslation(), [sent, setSent] = useState(false), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), f = useForm({ email: "" }, { email });
  if (!CONNECTED) return <NotConnected title={t("auth.forgotTitle")} />;
  return <FormPage title={t("auth.forgotTitle")} sub={t("auth.forgotSub")}>{sent ? <Notice tone="good">{t("auth.linkSent", { email: f.values.email })}</Notice> : <form noValidate className="panel space-y-4 p-6" onSubmit={async (e) => { e.preventDefault(); if (!f.valid()) return; setBusy(true); const r = await db().auth.resetPasswordForEmail(f.values.email.trim(), { redirectTo: here("reset") }); setBusy(false); if (r.error) setError(reason(r.error)); else setSent(true); }}>
    <Err k={error} /><Field label={t("auth.email")} error={f.errors.email && t(f.errors.email)}>{(a) => <input {...a} {...f.bind("email")} type="email" autoComplete="email" />}</Field><Button type="submit" className="w-full" busy={busy}>{t("auth.sendLink")}</Button></form>}<p className="mt-5 text-center"><Link className="link" to="/login">{t("auth.login")}</Link></p></FormPage>;
}

export function Reset() {
  const { t } = useTranslation(), { ready, session } = useSession(), nav = useNavigate(), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), f = useForm({ password: "" }, { password });
  if (!CONNECTED) return <NotConnected title={t("auth.resetTitle")} />;
  if (!ready) return <Loading full />;
  return <FormPage title={t("auth.resetTitle")}>{!session ? <Notice tone="warn" action={<ButtonLink size="sm" to="/forgot">{t("auth.sendLink")}</ButtonLink>}>{t("auth.linkInvalid")}</Notice> : <form noValidate className="panel space-y-4 p-6" onSubmit={async (e) => { e.preventDefault(); if (!f.valid()) return; setBusy(true); const r = await db().auth.updateUser({ password: f.values.password }); setBusy(false); if (r.error) setError(reason(r.error)); else nav("/app"); }}>
    <Err k={error} /><Field label={t("set.newPassword")} hint={t("auth.passwordHint")} error={f.errors.password && t(f.errors.password)}>{(a) => <input {...a} {...f.bind("password")} type="password" autoComplete="new-password" />}</Field><Button type="submit" className="w-full" busy={busy}>{t("auth.resetSave")}</Button></form>}</FormPage>;
}

export function Verify() {
  const { t } = useTranslation(), { state } = useLocation(), { session } = useSession(), [done, setDone] = useState(false), [error, setError] = useState<string | null>(null), address = typeof state?.email === "string" ? state.email : "";
  useEffect(() => { if (done) { const x = setTimeout(() => setDone(false), 60_000); return () => clearTimeout(x); } }, [done]);
  if (session) return <Navigate to="/app" replace />;
  if (!supabase || !address) return <Navigate to="/login" replace />;
  return <FormPage title={t("auth.verifyTitle")}><div className="panel space-y-4 p-6"><p><Trans i18nKey="auth.verifySub" values={{ email: address }} /></p><Err k={error} /><Button kind="secondary" disabled={done} onClick={async () => { const { error: e } = await db().auth.resend({ type: "signup", email: address, options: { emailRedirectTo: here("app") } }); if (e) setError(reason(e)); else { setError(null); setDone(true); } }}>{t(done ? "auth.resent" : "auth.resend")}</Button></div></FormPage>;
}
