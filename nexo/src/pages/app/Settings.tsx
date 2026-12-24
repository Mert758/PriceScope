import { type Industry } from "@engine";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { ConnectionSettings } from "@/components/connections";
import { SocialAccounts, SocialComposer, SocialPosts, SocialProvider } from "@/components/social";
import { PlanTable } from "@/components/plans";
import { Badge, Button, ButtonLink, Empty, Field, Loading, Modal, Notice, PageHead, Panel, cx, useFeedback } from "@/components/ui";
import { LiveStore, explain } from "@/data/live-store";
import { StoreError } from "@/data/store";
import { IS_APP, IS_MOBILE_APP, openUrl, web } from "@/lib/app";
import { useLive } from "@/lib/live";
import { download, fileName, toCsv } from "@/lib/csv";
import { rules, useForm } from "@/lib/form";
import { callFunction } from "@/lib/functions";
import { usePlans, type Plan } from "@/lib/plans";
import { useSite } from "@/lib/site";
import { db, supabase, useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";

export const INDUSTRIES: Industry[] = ["restaurant", "retail", "services", "ecommerce", "manufacturing", "other"];
export const CURRENCIES = ["USD", "EUR", "GBP", "TRY", "CHF", "AED", "SAR", "EGP", "MAD", "MXN", "ARS", "COP", "CLP", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK"];
const TABS = ["profile", "business", "team", "billing", "ai", "social", "data"] as const;

export default function Settings() {
  const { t } = useTranslation(), { tab } = useParams(), { base } = useWorkspace();
  if (!TABS.includes(tab as never)) return <Navigate to={`${base}/settings/business`} replace />;
  const Page = { profile: Profile, business: Business, team: Team, billing: Billing, ai: ConnectionSettings, social: SocialSettings, data: Data }[tab as (typeof TABS)[number]];
  return <><PageHead title={t("set.title")} /><nav className="mb-5 flex gap-1 overflow-x-auto border-b border-line" aria-label={t("set.title")}>{TABS.map((x) => <NavLink key={x} to={`${base}/settings/${x}`} className={({ isActive }) => cx("-mb-px border-b-2 px-3 py-2 whitespace-nowrap", isActive ? "border-accent font-medium" : "border-transparent text-soft hover:text-ink")}>{t(x === "ai" ? "own.tab" : x === "social" ? "nx.dept.social" : `set.${x}`)}</NavLink>)}</nav><Page /></>;
}
/** The same as in the department, for light mode, which has no departments. */
const SocialSettings = () => <SocialProvider><div className="space-y-5"><SocialAccounts /><SocialComposer /><SocialPosts /></div></SocialProvider>;
const DemoOnly = () => { const { t } = useTranslation(); return <div className="panel"><Empty title={t("set.demoSetting")} action={<ButtonLink to="/signup">{t("demo.start")}</ButtonLink>} /></div>; };

function Profile() {
  const { t } = useTranslation(), { profile, refreshProfile } = useSession(), { store } = useWorkspace(), { attempt } = useFeedback();
  const f = useForm({ name: profile?.full_name ?? "" }, { name: [rules.max(120)] }), p = useForm({ current: "", next: "" }, { current: [rules.required], next: [rules.required, (v) => (v.length < 10 ? "auth.short" : null)] }), [busy, setBusy] = useState(false);
  if (store.mode === "demo" || !profile) return <DemoOnly />;
  const password = async () => {
    if (!p.valid()) return;
    setBusy(true);
    await attempt(async () => {
      // Ask for the current password, so that an unlocked screen is not enough to take over the account.
      const { error } = await db().auth.signInWithPassword({ email: profile.email, password: p.values.current });
      if (error) throw new StoreError("set.wrongPassword");
      const r = await db().auth.updateUser({ password: p.values.next });
      if (r.error) throw new StoreError(r.error.code === "weak_password" || r.error.code === "same_password" ? "auth.weak" : "auth.failed");
      p.set("current", ""); p.set("next", "");
    }, t("set.passwordChanged"));
    setBusy(false);
  };
  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <Panel title={t("set.profile")}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (f.valid()) void attempt(async () => { const { error } = await db().from("users").update({ full_name: f.values.name.trim() }).eq("id", profile.id); if (error) throw explain(error); await refreshProfile(); }, t("common.saved")); }}>
      <Field label={t("set.email")}>{(a) => <input {...a} value={profile.email} disabled />}</Field><Field label={t("set.fullName")} error={f.errors.name && t(f.errors.name)}>{(a) => <input {...a} {...f.bind("name")} autoComplete="name" />}</Field><Button type="submit">{t("common.save")}</Button></form></Panel>
    <Panel title={t("set.changePassword")}><form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void password(); }}>
      <Field label={t("set.currentPassword")} error={p.errors.current && t(p.errors.current)}>{(a) => <input {...a} {...p.bind("current")} type="password" autoComplete="current-password" />}</Field><Field label={t("set.newPassword")} hint={t("auth.passwordHint")} error={p.errors.next && t(p.errors.next)}>{(a) => <input {...a} {...p.bind("next")} type="password" autoComplete="new-password" />}</Field><Button type="submit" busy={busy}>{t("set.changePassword")}</Button></form></Panel>
  </div>;
}

function Business() {
  const { t } = useTranslation(), { ds, role, store, reload } = useWorkspace(), { attempt } = useFeedback(), [stored, setStored] = useState<{ opening_balance: number; opening_date: string } | null>(null);
  const b = ds.business, live = useLive(), may = store.mode === "live" && (role === "owner" || role === "admin");
  // The dataset may carry a rolled-forward opening balance, so the form reads the original.
  useEffect(() => { if (store.mode === "live") void db().from("businesses").select("opening_balance, opening_date").eq("id", b.id).single().then(({ data }) => setStored(data)); else setStored(b); }, [store.mode, b]);
  if (!stored) return <Loading />;
  return <BusinessForm key={stored.opening_date} start={{ name: b.name, industry: b.industry, currency: b.currency, balance: String(stored.opening_balance), date: stored.opening_date }} disabled={!may} note={store.mode === "demo" ? t("set.demoSetting") : undefined} submit={t("common.save")}
    onSubmit={async (v) => { await attempt(async () => { const { data, error } = await db().from("businesses").update({ name: v.name.trim(), industry: v.industry, currency: v.currency, opening_balance: Number(v.balance || 0), opening_date: v.date }).eq("id", b.id).select("id"); if (error || !data.length) throw explain(error ?? { message: "not_allowed" }); await Promise.all([reload(), live?.refresh()]); }, t("common.saved")); }} />;
}
export function BusinessForm({ start, onSubmit, submit, disabled, note, hint }: { start: { name: string; industry: string; currency: string; balance: string; date: string }; onSubmit: (v: typeof start) => Promise<void>; submit: string; disabled?: boolean; note?: ReactNode; hint?: ReactNode }) {
  const { t, i18n } = useTranslation(), [busy, setBusy] = useState(false), names = new Intl.DisplayNames([i18n.language], { type: "currency" });
  const f = useForm(start, { name: [rules.required, rules.max(120)], balance: [rules.number], date: [rules.date] });
  return <Panel>{note && <div className="mb-4"><Notice>{note}</Notice></div>}<form noValidate className="grid max-w-2xl gap-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (!f.valid()) return; setBusy(true); await onSubmit(f.values); setBusy(false); }}>
    <Field className="sm:col-span-2" label={t("set.bizName")} error={f.errors.name && t(f.errors.name)}>{(a) => <input {...a} {...f.bind("name")} disabled={disabled} />}</Field>
    <Field label={t("set.industry")}>{(a) => <select {...a} {...f.bind("industry")} disabled={disabled}>{INDUSTRIES.map((x) => <option key={x} value={x}>{t(`set.ind.${x}`)}</option>)}</select>}</Field>
    <Field label={t("set.currency")} hint={hint ? undefined : t("set.currencyNote")}>{(a) => <select {...a} {...f.bind("currency")} disabled={disabled}>{CURRENCIES.map((x) => <option key={x} value={x}>{x} – {names.of(x)}</option>)}</select>}</Field>
    <Field label={t("set.openingBalance")} hint={hint ?? t("set.openingNote")} error={f.errors.balance && t(f.errors.balance)}>{(a) => <input {...a} {...f.bind("balance")} type="number" step="0.01" disabled={disabled} />}</Field>
    <Field label={t("set.openingDate")} error={f.errors.date && t(f.errors.date)}>{(a) => <input {...a} {...f.bind("date")} type="date" disabled={disabled} />}</Field>
    {!disabled && <div className="sm:col-span-2"><Button type="submit" busy={busy}>{submit}</Button></div>}
  </form></Panel>;
}

interface Member { user_id: string; email: string; full_name: string; role: string }
function Team() {
  const { t } = useTranslation(), { store, ds, role, features } = useWorkspace(), { attempt, confirm } = useFeedback(), { profile } = useSession(), live = useLive(), nav = useNavigate();
  const [people, setPeople] = useState<Member[] | null>(null), [pending, setPending] = useState<{ id: string; email: string; role: string }[]>([]), f = useForm({ email: "", role: "editor" }, { email: [rules.required, rules.email] }), b = ds.business.id;
  const load = useCallback(async () => {
    const [m, i] = await Promise.all([db().rpc("team", { p_business: b }), db().from("invitations").select("id, email, role").eq("business_id", b)]);
    setPeople(m.data ?? []); setPending(i.data ?? []);
  }, [b]);
  useEffect(() => { if (store.mode === "live") void load(); }, [store.mode, load]);
  if (store.mode === "demo") return <DemoOnly />;
  const act = (run: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>, done?: string) => attempt(async () => { const r = await run(); if (r.error) throw explain(r.error); if (Array.isArray(r.data) && !r.data.length) throw new StoreError("err.denied"); await load(); return true; }, done);
  const roles = ["admin", "editor", "viewer"], copy = (id: string) => attempt(() => navigator.clipboard.writeText(web(`app?invite=${id}`)), t("set.linkCopied"));
  return <div className="space-y-4">
    {!features.multi_business ? <Notice action={!IS_MOBILE_APP && <ButtonLink size="sm" to="/contact">{t("bill.talk")}</ButtonLink>}>{t("set.teamLocked")}</Notice> : (role === "owner" || role === "admin") && <Panel title={t("set.invite")} note={t("set.inviteNote")}><form noValidate className="flex flex-wrap items-start gap-3" onSubmit={async (e) => { e.preventDefault(); if (f.valid() && await act(() => db().rpc("invite_member", { p_business: b, p_email: f.values.email, p_role: f.values.role }), t("set.invited"))) f.set("email", ""); }}>
      <Field className="w-72" label={t("set.email")} error={f.errors.email && t(f.errors.email)}>{(a) => <input {...a} {...f.bind("email")} type="email" />}</Field><Field label={t("set.role")}>{(a) => <select {...a} {...f.bind("role")}>{roles.map((r) => <option key={r} value={r}>{t(`set.roles.${r}`)}</option>)}</select>}</Field><Button type="submit" className="mt-6">{t("set.invite")}</Button></form><p className="mt-3 text-sm text-muted">{t("set.roleNote")}</p></Panel>}
    <Panel title={t("set.team")}>{!people ? <Loading /> : <ul className="-my-2 divide-y divide-line">{people.map((m) => <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate font-medium">{m.full_name || m.email}</p><p className="truncate text-sm text-muted">{m.email}</p></div>
      {role === "owner" && m.role !== "owner" ? <select className="field w-auto" aria-label={`${t("set.role")}: ${m.email}`} value={m.role} onChange={(e) => void act(() => db().from("memberships").update({ role: e.target.value }).eq("business_id", b).eq("user_id", m.user_id).select("role"), t("common.saved"))}>{roles.map((r) => <option key={r} value={r}>{t(`set.roles.${r}`)}</option>)}</select> : <Badge>{t(`set.roles.${m.role}`)}</Badge>}
      {m.role !== "owner" && (role === "owner" || m.user_id === profile?.id) && <Button size="sm" kind="ghost" onClick={async () => { const me = m.user_id === profile?.id; if (await confirm(t(me ? "set.leave" : "set.removeConfirm", { name: m.full_name || m.email }), t(me ? "set.leave" : "set.remove")) && await act(() => db().from("memberships").delete().eq("business_id", b).eq("user_id", m.user_id).select("role"), t("common.deleted")) && me) { await live?.refresh(); nav("/app"); } }}>{t(m.user_id === profile?.id ? "set.leave" : "set.remove")}</Button>}</li>)}
      {pending.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3 py-3"><p className="min-w-0 flex-1 truncate">{i.email}</p><Badge tone="warn">{t("set.pending")}: {t(`set.roles.${i.role}`)}</Badge><Button size="sm" kind="secondary" onClick={() => void copy(i.id)}>{t("set.copyLink")}</Button><Button size="sm" kind="ghost" onClick={() => void act(() => db().from("invitations").delete().eq("id", i.id).select("id"), t("common.deleted"))}>{t("set.remove")}</Button></li>)}</ul>}</Panel>
  </div>;
}

function Billing() {
  const { t, i18n } = useTranslation(), { subscription: s, active, role, ds, store } = useWorkspace(), { profile } = useSession(), plans = usePlans(), { toast } = useFeedback(), live = useLive();
  const [ready, setReady] = useState<boolean | null>(null), [method, setMethod] = useState<string | null>(null), [buy, setBuy] = useState<Plan | null>(null), [busy, setBusy] = useState(""), [params] = useSearchParams(), result = params.get("checkout"), refresh = live?.refresh;
  useEffect(() => { if (store.mode === "live") void callFunction<{ configured: boolean; method: string | null }>("billing", { action: "status" }).then((r) => { setReady(!!r.data?.configured); setMethod(r.data?.method ?? null); }); }, [store.mode]);
  // The provider confirms on its own channel, so the page looks a few times after a checkout.
  useEffect(() => { if (result !== "done" || !refresh) return; let n = 0; const timer = setInterval(() => { void refresh(); if (++n >= 10) clearInterval(timer); }, 4000); return () => clearInterval(timer); }, [result, refresh]);
  if (IS_MOBILE_APP) return <div className="space-y-4">{s && <Panel title={t("bill.current")}><p className="text-2xl font-semibold">{t(`plan.${s.plan_id}`)}</p><p className="mt-1 text-soft">{active ? s.status === "trialing" ? t("bill.trialUntil", { date: new Date(s.trial_ends_at!).toLocaleDateString(i18n.language, { dateStyle: "long" }) }) : t("adm.st.active") : t(s.suspended ? "more.suspended" : "app.ended")}</p></Panel>}<Notice>{t("app.plansNote")}</Notice></div>;
  if (store.mode === "demo" || !s) return <div className="space-y-4"><Notice>{t("set.demoSetting")}</Notice><PlanTable plans={plans} action={(p) => (p.price_cents === null ? <ButtonLink kind="secondary" to="/contact">{t("bill.talk")}</ButtonLink> : <ButtonLink kind="secondary" to="/signup">{t("land.trial")}</ButtonLink>)} /></div>;
  const date = (d: string) => new Date(d).toLocaleDateString(i18n.language, { dateStyle: "long" }), paying = (s.source === "stripe" || (s.source === "shopify" && active)) && (s.status === "active" || s.status === "past_due"), viaShop = method === "shopify" && s.source !== "stripe", owner = role === "owner" && !s.parent_business_id;
  const go = async (action: string, plan?: string) => {
    setBusy(plan ?? action);
    const r = await callFunction<{ url?: string; changed?: boolean }>("billing", { action, plan, business_id: ds.business.id });
    if (r.data?.url) { if (!IS_APP) { window.location.href = r.data.url; return; } await openUrl(r.data.url); setBuy(null); setBusy(""); return; }
    if (r.data?.changed) { await refresh?.(); toast(t("bill.changed")); } else toast(t("bill.failed"), true);
    setBusy("");
  };
  const action = (p: Plan) => {
    if (p.price_cents === null) return <ButtonLink kind="secondary" to="/contact">{t("bill.talk")}</ButtonLink>;
    if (paying && p.id === s.plan_id) return <Button kind="secondary" disabled>{t("bill.yours")}</Button>;
    return <Button kind={p.id === "growth" ? "primary" : "secondary"} busy={busy === p.id} disabled={!ready || !owner || !!busy || (s.source === "manual" && s.status === "active")} onClick={() => (viaShop ? setBuy(p) : void go("checkout", p.id))}>{t(paying ? "bill.switchTo" : "bill.choose", { plan: t(`plan.${p.id}`) })}</Button>;
  };
  return <div className="space-y-4">
    {result === "done" && !paying && <Notice tone="good">{t("bill.done")}</Notice>}{result === "canceled" && <Notice>{t("bill.canceledCheckout")}</Notice>}
    {ready === false && <Notice tone="warn">{t("bill.notConfigured")}</Notice>}{!owner && <Notice>{t("bill.ownerOnly")}</Notice>}
    <Panel title={t("bill.current")} action={paying && s.source === "stripe" && owner && <Button size="sm" kind="secondary" busy={busy === "portal"} onClick={() => void go("portal")}>{t("bill.manage")}</Button>}>
      <p className="text-2xl font-semibold">{t(`plan.${s.plan_id}`)}</p>
      <p className="mt-1 text-soft">{s.suspended ? t("more.suspended") : s.source === "shopify" && !active ? t("bill.canceled") : s.status === "trialing" ? (active ? t("bill.trialUntil", { date: date(s.trial_ends_at!) }) : t("bill.expired")) : s.status === "canceled" ? t("bill.canceled") : s.status === "past_due" ? t("bill.pastDue") : s.current_period_end ? t(s.cancel_at_period_end ? "bill.endsOn" : "bill.activeUntil", { date: date(s.current_period_end) }) : t("bill.manual")}</p></Panel>
    {(viaShop || s.source === "shopify") && owner && <ShopifyBox paid={s.source === "shopify" && active ? date(s.current_period_end!) : null} />}
    {buy && <Modal title={t("shop.goH")} onClose={() => setBuy(null)}><p>{t("shop.goP", { e: profile?.email })}</p>{s.source === "shopify" && active && <div className="mt-4"><Notice tone="warn">{t("shop.goChange")}</Notice></div>}<div className="mt-5 flex justify-end gap-2"><Button kind="secondary" onClick={() => setBuy(null)}>{t("common.cancel")}</Button><Button busy={!!busy} onClick={() => void go("checkout", buy.id)}>{t("shop.go")}</Button></div></Modal>}
    <PlanTable plans={plans} current={s.status === "trialing" ? undefined : s.plan_id} action={action} />
  </div>;
}

/** The subscription runs in the operator's Shopify store: state, a fresh look, and payments made with another address. */
function ShopifyBox({ paid }: { paid: string | null }) {
  const { t } = useTranslation(), { ds } = useWorkspace(), { profile } = useSession(), live = useLive(), { shop } = useSite(), { toast, attempt } = useFeedback(), [busy, setBusy] = useState(false), [manage, setManage] = useState(false), f = useForm({ email: "", order: "" }, { email: [rules.required, rules.email], order: [rules.required, rules.max(40)] });
  const item = Object.values(shop?.products ?? {})[0], account = item ? `${new URL(item.url).origin}/account` : null;
  const isPaid = async () => { const { data } = await db().rpc("my_workspaces"), b = (data as { id: string; source: string; active: boolean }[] | null)?.find((x) => x.id === ds.business.id); return b?.source === "shopify" && b.active; };
  return <Panel title={t("shop.boxH")}><p className="max-w-prose">{paid ? t("shop.boxOn", { d: paid }) : t("shop.boxP", { e: profile?.email })}</p>
    {paid ? <Button className="mt-4" kind="secondary" onClick={() => setManage(true)}>{t("shop.manageBtn")}</Button> : <>
      <div className="mt-4 flex flex-wrap items-center gap-3"><Button kind="secondary" busy={busy} onClick={async () => { setBusy(true); const ok = await isPaid(); await live?.refresh(); setBusy(false); toast(t(ok ? "shop.paid" : "shop.notYet"), !ok); }}>{t("shop.check")}</Button><p className="text-sm text-muted">{t("shop.wait")}</p></div>
      <details className="mt-4"><summary className="link cursor-pointer">{t("shop.claimH")}</summary><form noValidate className="mt-3 max-w-md space-y-3" onSubmit={async (e) => { e.preventDefault(); if (!f.valid()) return; if (await attempt(async () => { const { error } = await db().rpc("shopify_claim", { p_business: ds.business.id, p_email: f.values.email, p_number: f.values.order }); if (error) throw explain(error); return true; }, t("shop.paid"))) await live?.refresh(); }}>
        <Field label={t("shop.claimMail")} error={f.errors.email && t(f.errors.email)}>{(a) => <input {...a} {...f.bind("email")} type="email" />}</Field><Field label={t("shop.claimNo")} error={f.errors.order && t(f.errors.order)}>{(a) => <input {...a} {...f.bind("order")} placeholder="#1001" />}</Field><Button type="submit" size="sm">{t("shop.claimBtn")}</Button></form></details></>}
    {manage && <Modal title={t("shop.manageBtn")} onClose={() => setManage(false)}><p>{t("shop.manage")}</p>{account && <p className="mt-4"><a className="link" href={account} target="_blank" rel="noopener noreferrer">{t("shop.openAcc")}</a></p>}</Modal>}</Panel>;
}

function Data() {
  const { t } = useTranslation(), { ds, store, role, resetDemo } = useWorkspace(), { attempt } = useFeedback(), live = useLive(), nav = useNavigate();
  const [name, setName] = useState(""), [word, setWord] = useState(""), [busy, setBusy] = useState(""), file = fileName(ds.business.name);
  const people = new Map(ds.customers.map((c) => [c.id, c.name]));
  const csv: [string, () => string][] = [
    ["sales", () => toCsv(["date", "reference", "customer", "channel", "status", "product", "quantity", "unit_price", "unit_cost", "discount"], ds.sales.flatMap((s) => s.items.map((i) => [s.sold_on, s.reference, people.get(s.customer_id ?? ""), s.channel, s.status, i.description, i.quantity, i.unit_price, i.unit_cost, i.discount])))],
    ["expenses", () => toCsv(["date", "vendor", "description", "category", "amount", "due_date", "paid_on", "recurring"], ds.expenses.map((e) => [e.spent_on, e.vendor, e.description, e.category, e.amount, e.due_on, e.paid_on, e.recurring]))],
    ["products", () => toCsv(["name", "sku", "category", "price", "unit_cost", "active"], ds.products.map((p) => [p.name, p.sku, p.category, p.price, p.unit_cost, p.active]))],
    ["customers", () => toCsv(["name", "email", "phone"], ds.customers.map((c) => [c.name, c.email, c.phone]))],
    ["invoices", () => toCsv(["type", "invoice_number", "company", "issue_date", "due_date", "amount", "direct_cost", "category", "paid_on"], ds.invoices.map((v) => [v.direction, v.number, v.party, v.issued_on, v.due_on, v.amount, v.direct_cost, v.category, v.paid_on]))],
  ];
  const everything = () => attempt(async () => {
    const chats = [];
    for (const c of await store.conversations()) chats.push({ ...c, messages: await store.messages(c.id) });
    download(`${file}.json`, JSON.stringify({ exported_at: new Date().toISOString(), ...ds, decisions: await store.decisions(), conversations: chats }, null, 2), "application/json");
  });
  const wipe = async (what: "business" | "account") => {
    setBusy(what);
    const ok = await attempt(async () => {
      if (what === "business") {
        const { data: sub } = await db().from("subscriptions").select("source, status, cancel_at_period_end").eq("business_id", ds.business.id).single();
        if (sub?.source === "stripe" && sub.status !== "canceled" && !sub.cancel_at_period_end) throw new StoreError("set.cancelFirst");
        await (store as LiveStore).removeAllReceipts();
        const { error } = await db().rpc("delete_business", { p_business: ds.business.id, p_name: name });
        if (error) throw explain(error);
      } else {
        const owned = live!.businesses.filter((b) => b.role === "owner");
        if (owned.some((b) => b.subscription?.source === "stripe" && b.subscription.status !== "canceled" && !b.subscription.cancel_at_period_end)) throw new StoreError("set.cancelFirst");
        for (const b of owned) await new LiveStore(b.id).removeAllReceipts();
        const { error } = await db().rpc("delete_account");
        if (error) throw explain(error);
        await supabase!.auth.signOut({ scope: "local" });
      }
      return true;
    }, t("common.deleted"));
    setBusy("");
    if (ok) { if (what === "business") { await live!.refresh(); nav("/app"); } else nav("/"); }
  };
  return <div className="space-y-4">
    <Panel title={t("set.export")} note={t("set.exportNote")}><div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => void everything()}>{t("set.exportJson")}</Button>{csv.map(([k, make]) => <Button key={k} size="sm" kind="secondary" onClick={() => download(`${file}-${k}.csv`, make())}>{t("set.exportCsv", { name: t(`imp.kind.${k}`) })}</Button>)}</div></Panel>
    {resetDemo ? <Panel title={t("set.demoReset")} note={t("set.demoResetNote")}><Button kind="secondary" onClick={() => void attempt(resetDemo, t("set.demoResetDone"))}>{t("set.demoReset")}</Button></Panel> : <>
      {role === "owner" && <Panel title={t("set.deleteBusiness")} note={t("set.deleteBusinessNote")}><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void wipe("business"); }}><Field label={t("set.bizName")}>{(a) => <input {...a} value={name} placeholder={ds.business.name} onChange={(e) => setName(e.target.value)} />}</Field><Button type="submit" kind="danger" busy={busy === "business"} disabled={name.trim() !== ds.business.name || !!busy}>{t("set.deleteBusiness")}</Button></form></Panel>}
      <Panel title={t("set.deleteAccount")} note={t("set.deleteAccountNote")}><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void wipe("account"); }}><Field label={t("set.danger")}>{(a) => <input {...a} value={word} placeholder={t("set.deleteWord")} onChange={(e) => setWord(e.target.value)} />}</Field><Button type="submit" kind="danger" busy={busy === "account"} disabled={word.trim() !== t("set.deleteWord") || !!busy}>{t("set.deleteAccount")}</Button></form></Panel></>}
  </div>;
}
