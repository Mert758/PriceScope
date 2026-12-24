import { Bell, CreditCard, FileText, Gauge, HeartPulse, LogOut, Mail, Rocket, Settings, Store, Tag, Users, type LucideIcon } from "lucide-react";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { ChartPanel } from "@/components/charts";
import { LanguageSelect, ThemeToggle } from "@/components/controls";
import { planPrice } from "@/components/plans";
import { Badge, Button, ButtonLink, Check, DataTable, Empty, Field, Loading, Logo, Modal, Notice, Panel, SearchBox, Tabs, cx, useFeedback, type Tone } from "@/components/ui";
import { explain } from "@/data/live-store";
import { StoreError, type Features } from "@/data/store";
import { SUPABASE_URL } from "@/lib/config";
import { useFormat } from "@/lib/format";
import { callFunction } from "@/lib/functions";
import { DEFAULT_PLANS } from "@/lib/plans";
import { db, supabase } from "@/lib/session";
import { CONTACT_FIELDS, loadSite, useSite, type Contact } from "@/lib/site";

type Tab = "overview" | "requests" | "customers" | "payments" | "payout" | "pricing" | "news" | "health" | "contact" | "settings";
const TABS: [Tab, LucideIcon][] = [["overview", Gauge], ["requests", FileText], ["customers", Users], ["payments", CreditCard], ["payout", Store], ["pricing", Tag], ["news", Bell], ["health", HeartPulse], ["contact", Mail], ["settings", Settings]];
const PLANS = ["starter", "growth", "professional", "enterprise"];

async function rpc<T>(name: string, args: object = {}): Promise<T> { const { data, error } = await db().rpc(name, args); if (error) throw explain(error); return data as T; }
/** Reads once, and again on request. The database checks the administrator role on every call. */
function useRemote<T>(load: () => Promise<T>) {
  const [data, set] = useState<T | null>(null), [failed, setFailed] = useState(false);
  const refresh = useCallback(() => load().then((x) => { set(x); setFailed(false); }, () => setFailed(true)), [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { data, failed, refresh };
}
const Wait = ({ failed, retry }: { failed: boolean; retry: () => void }) => { const { t } = useTranslation(); return failed ? <Notice tone="bad" action={<Button size="sm" kind="secondary" onClick={retry}>{t("common.retry")}</Button>}>{t("err.load")}</Notice> : <Loading />; };
const useWhen = () => { const { i18n } = useTranslation(); return useMemo(() => (s: string) => new Date(s).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }), [i18n.language]); };
/** Amounts keep their own currency; different currencies are never added up. */
const useCash = () => { const { i18n } = useTranslation(); return (n: number, currency: string) => new Intl.NumberFormat(["en", "ar"].includes(i18n.language) ? "en-US" : i18n.language, { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD", currencyDisplay: "narrowSymbol" }).format(n); };
const Head = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => <div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-3xl tracking-tight">{title}</h1>{sub && <p className="mt-1 max-w-prose text-soft">{sub}</p>}</div>{children}</div>;

interface Dash { active: number; trials: number; accounts: number; max_customers: number; expired: number; suspended: number; ending: { name: string; on: string }[]; waiting: number; open_requests: number; unmatched: number; by_plan: Record<string, number>; monthly: { currency: string; amount: number }[]; revenue: { month: string; currency: string; amount: number }[]; shopify: { saved: boolean; test: boolean; last_hook: string | null } | null }

export default function Admin() {
  const { t } = useTranslation(), nav = useNavigate(), [tab, setTab] = useState<Tab>("overview"), { shop } = useSite(), dash = useRemote(useCallback(() => rpc<Dash>("admin_dashboard"), [])), d = dash.data, refresh = dash.refresh;
  const go = (x: Tab) => { setTab(x); void refresh(); window.scrollTo(0, 0); };
  const Page = { overview: Overview, requests: Requests, customers: Customers, payments: Payments, payout: Payout, pricing: Pricing, news: News, health: Health, contact: ContactInfo, settings: Preferences }[tab];
  const alerts = d ? warnings(d, shop, t).filter((w) => w.bad).length : 0, count: Partial<Record<Tab, number>> = { overview: alerts, requests: d?.open_requests };
  return (
    <div className="min-h-dvh"><title>{`${t("adm.title")} | NEXO`}</title>
      <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2 lg:px-6"><button type="button" aria-label="NEXO" onClick={() => go("overview")}><Logo /></button><span className="rounded bg-[#a32222] px-2 py-0.5 text-xs font-bold text-white">{t("adm.title")}</span>
        <span className="ms-auto flex items-center gap-1"><LanguageSelect /><ThemeToggle /><ButtonLink size="sm" to="/app"><Rocket size={16} aria-hidden /><span className="max-sm:sr-only">{t("nav.dashboard")}</span></ButtonLink><Button size="sm" kind="secondary" onClick={() => void supabase!.auth.signOut().then(() => nav("/admin"))}><LogOut size={16} aria-hidden className="rtl:-scale-x-100" /><span className="max-sm:sr-only">{t("nav.logout")}</span></Button></span></header>
      <div className="lg:grid lg:min-h-[calc(100dvh-65px)] lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label={t("adm.title")} className="flex gap-1 overflow-x-auto border-line bg-sunken p-2.5 max-lg:sticky max-lg:top-16 max-lg:z-10 max-lg:border-b lg:flex-col lg:border-e lg:py-4">{TABS.map(([k, I]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => go(k)} className={cx("flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg px-3 text-start font-semibold whitespace-nowrap", tab === k ? "bg-surface text-link shadow-[inset_3px_0_0_var(--c-accent)]" : "hover:bg-surface")}><I size={18} aria-hidden className="shrink-0" />{t(`ad.${k}`)}{!!count[k] && <span className="ms-auto rounded-full bg-[#a32222] px-2 text-xs font-bold text-white">{count[k]}</span>}</button>)}</nav>
        <main className="min-w-0 max-w-[1280px] px-4 py-6 lg:px-8">{d ? <Page d={d} go={go} refresh={refresh} /> : <Wait failed={dash.failed} retry={refresh} />}</main>
      </div>
    </div>
  );
}
interface View { d: Dash; go: (t: Tab) => void; refresh: () => Promise<void> }

function warnings(d: Dash, shop: ReturnType<typeof useSite>["shop"], t: TFunction): { bad: boolean; text: string; to: Tab }[] {
  const n = d.active + d.trials, m = d.max_customers, w: { bad: boolean; text: string; to: Tab }[] = [];
  if (!shop?.enabled) w.push({ bad: true, text: t("ad.noStore"), to: "payout" });
  else if (Object.values(shop.products).some((p) => !p.plan)) w.push({ bad: true, text: t("ad.noSubW"), to: "payout" });
  if (m && n >= m) w.push({ bad: true, text: t("ad.full", { n, m }), to: "settings" }); else if (m && n >= m * 0.9) w.push({ bad: false, text: t("ad.near", { n, m }), to: "settings" });
  if (d.unmatched) w.push({ bad: true, text: t("ad.unmatched", { n: d.unmatched }), to: "payments" });
  if (d.expired) w.push({ bad: true, text: t("ad.pastDue", { n: d.expired }), to: "customers" });
  if (d.waiting) w.push({ bad: true, text: t("ad.oldReq", { n: d.waiting }), to: "requests" });
  for (const e of d.ending.slice(0, 5)) w.push({ bad: false, text: t("ad.trialEnds", { c: e.name, d: new Date(e.on).toLocaleDateString(document.documentElement.lang) }), to: "customers" });
  if (d.suspended) w.push({ bad: false, text: t("ad.suspendedN", { n: d.suspended }), to: "customers" });
  return w;
}

const Kpi = ({ v, l, sub }: { v: ReactNode; l: string; sub?: ReactNode }) => <div className="panel p-5"><p className="text-[26px] leading-tight font-extrabold tabular-nums">{v}</p><p className="text-sm text-muted">{l}</p>{sub && <div className="mt-1 text-[13px] text-muted">{sub}</div>}</div>;
const GRID = "grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4";

function Overview({ d, go }: View) {
  const { t, i18n } = useTranslation(), cash = useCash(), { shop } = useSite(), W = warnings(d, shop, t), now = d.active + d.trials, max = d.max_customers;
  const main = Object.values(shop?.products ?? {})[0]?.currency ?? d.revenue[0]?.currency ?? "USD", month = (back: number) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - back); return x; }, key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
  const sum = (m?: string, c = main) => d.revenue.filter((r) => (!m || r.month === m) && r.currency === c).reduce((a, r) => a + Number(r.amount), 0), others = [...new Set(d.revenue.map((r) => r.currency))].filter((c) => c !== main);
  const months = [5, 4, 3, 2, 1, 0].map((b) => ({ v: sum(key(month(b))), label: month(b).toLocaleDateString(i18n.language, { month: "short" }) })), top = Math.max(1, ...months.map((m) => m.v)), most = Math.max(1, ...Object.values(d.by_plan));
  const box = useRemote(useCallback(() => rpc<Box>("admin_inbox"), [])), pays = useRemote(useCallback(() => rpc<Payment[]>("admin_payments"), [])), list = box.data ? requests(box.data) : [];
  return <><Head title={t("ad.overview")} />
    <h2 className="mb-2 text-lg text-muted">{t("ad.usersH")}</h2><div className={GRID}><Kpi v={now} l={t("ad.activeNow")} sub={t("ad.activeSub", { a: d.active, t: d.trials })} /><Kpi v={d.accounts} l={t("ad.allAcc")} /><Kpi v={max ? `${now} / ${max}` : "∞"} l={t("ad.limit")} sub={max ? <div className="mt-1.5 h-2 overflow-hidden rounded bg-line"><i className={cx("block h-full", now >= max ? "bg-neg" : "bg-accent")} style={{ width: `${Math.min(100, (now / max) * 100)}%` }} /></div> : t("ad.noLimit")} /><Kpi v={d.monthly.length ? d.monthly.map((m) => cash(Number(m.amount), m.currency)).join(" + ") : cash(0, main)} l={t("ad.perMonth")} /></div>
    <h2 className="mt-6 mb-2 text-lg text-muted">{t("ad.revH")}</h2><div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4"><Kpi v={cash(sum(key(month(0))), main)} l={t("ad.thisMonth")} /><Kpi v={cash(sum(key(month(1))), main)} l={t("ad.lastMonth")} /><Kpi v={cash(sum(), main)} l={t("ad.total")} sub={others.map((c) => `+ ${cash(sum(undefined, c), c)}`).join(" ")} /></div>
    <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
      <Panel title={t("ad.revChart")}><div role="img" aria-label={months.map((m) => `${m.label}: ${cash(m.v, main)}`).join(", ")} className="grid h-48 grid-cols-6 items-end gap-2.5">{months.map((m) => <div key={m.label} className="flex h-full min-w-0 flex-col items-center justify-end gap-1 text-[13px]"><span className="font-semibold whitespace-nowrap">{m.v ? cash(m.v, main) : ""}</span><i className="block w-full max-w-12 rounded-t-md rounded-b-sm bg-accent" style={{ height: `max(2px, ${(m.v / top) * 100}%)` }} /><span className="text-muted">{m.label}</span></div>)}</div></Panel>
      <Panel title={<>{t("ad.warnH")} {W.length > 0 && <Badge tone={W.some((w) => w.bad) ? "bad" : "neutral"}>{W.length}</Badge>}</>}>{W.length ? <ul className="space-y-2">{W.map((w) => <li key={w.text} className={cx("flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-[15px]", w.bad ? "bg-negtint" : "bg-tint")}><span className="min-w-0 flex-1">{w.text}</span><button type="button" className="link" onClick={() => go(w.to)}>{t("ad.view")}</button></li>)}</ul> : <p className="text-muted">{t("ad.allGood")}</p>}</Panel>
      <Panel title={t("ad.reqH")} action={<Badge tone={d.open_requests ? "bad" : "neutral"}>{t("ad.openN", { n: d.open_requests })}</Badge>}>{!box.data ? <Wait failed={box.failed} retry={box.refresh} /> : list.length ? <ul className="divide-y divide-line">{list.slice(0, 4).map((r) => <li key={r.id} className="py-2.5"><p className="truncate"><strong className="font-semibold">{r.name}</strong> {r.subject}</p></li>)}</ul> : <p className="text-muted">{t("ad.noReq")}</p>}<Button className="mt-3" size="sm" kind="secondary" onClick={() => go("requests")}>{t("ad.allReq")}</Button></Panel>
      <Panel title={t("ad.byPlan")}><ul className="space-y-3">{PLANS.map((p) => <li key={p} className="grid grid-cols-[110px_1fr_28px] items-center gap-3"><span>{t(`plan.${p}`)}</span><span className="h-2.5 overflow-hidden rounded bg-line"><i className="block h-full bg-accent" style={{ width: `${((d.by_plan[p] ?? 0) / most) * 100}%` }} /></span><strong className="text-end tabular-nums">{d.by_plan[p] ?? 0}</strong></li>)}</ul></Panel>
    </div>
    <section className="panel mt-5"><h2 className="p-5 pb-3 text-base">{t("ad.recent")}</h2>{pays.data ? <PayTable rows={pays.data.slice(0, 6)} /> : <Wait failed={pays.failed} retry={pays.refresh} />}</section></>;
}

interface Box { issues: { id: string; subject: string; body: string; status: string; created_at: string; email: string | null; business: string | null }[]; contacts: { id: string; name: string; email: string; company: string | null; message: string; handled: boolean; created_at: string }[]; errors: { id: number; source: string; message: string; context: object; created_at: string }[] }
/** Contact form and problem reports in one list, newest first. */
const requests = (b: Box) => [
  ...b.contacts.map((x) => ({ id: x.id, kind: "contact" as const, name: x.name, email: x.email as string | null, subject: x.company ?? "", text: x.message, done: x.handled, at: x.created_at })),
  ...b.issues.map((x) => ({ id: x.id, kind: "issue" as const, name: x.business ?? x.email ?? "–", email: x.email, subject: x.subject, text: x.body, done: x.status === "resolved", at: x.created_at })),
].sort((a, c) => (a.at < c.at ? 1 : -1));

function Requests({ refresh: reload }: View) {
  const { t } = useTranslation(), { attempt } = useFeedback(), when = useWhen(), [show, setShow] = useState<"open" | "done" | "all">("open"), { data, failed, refresh } = useRemote(useCallback(() => rpc<Box>("admin_inbox"), []));
  if (!data) return <Wait failed={failed} retry={refresh} />;
  const list = requests(data).filter((r) => show === "all" || r.done === (show === "done"));
  const mark = async (r: ReturnType<typeof requests>[number]) => { await attempt(() => (r.kind === "contact" ? rpc("admin_set_contact", { p_id: r.id, p_handled: !r.done }) : rpc("admin_set_issue", { p_id: r.id, p_status: r.done ? "open" : "resolved" })), t("common.saved")); await Promise.all([refresh(), reload()]); };
  return <><Head title={t("ad.requests")}><Tabs label={t("ad.requests")} value={show} onChange={setShow} options={[["open", t("ad.rfOpen")], ["done", t("ad.rfDone")], ["all", t("ad.rfAll")]]} /></Head>
    {list.length ? <ul className="space-y-3">{list.map((r) => <li key={r.id} className="panel p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{r.subject || r.name}</p><p className="text-sm break-words text-muted">{[r.name, r.email, when(r.at)].filter(Boolean).join(", ")}</p></div><span className="flex gap-1.5">{r.kind === "issue" && <Badge>{t("ad.problems")}</Badge>}<Badge tone={r.done ? "good" : "bad"}>{t(r.done ? "ad.rfDone" : "ad.rfOpen")}</Badge></span></div><p className="my-3 max-w-prose break-words whitespace-pre-wrap">{r.text}</p><div className="flex flex-wrap gap-2">{r.email && !r.email.endsWith(".invalid") && <a className="inline-flex min-h-8 items-center rounded-lg bg-brand px-3 text-sm font-medium text-onbrand" href={`mailto:${r.email}?subject=${encodeURIComponent(`Re: ${r.subject || "NEXO"}`)}`}>{t("ad.reply")}</a>}<Button size="sm" kind="secondary" onClick={() => void mark(r)}>{t(r.done ? "ad.reopen" : "ad.markDone")}</Button></div></li>)}</ul> : <div className="panel p-5 text-muted">{t("ad.noReq")}</div>}</>;
}

interface Account { user_id: string; email: string; full_name: string; platform_role: string; created_at: string; last_sign_in_at: string | null; business_id: string | null; business_name: string | null; role: string | null; plan_id: string | null; status: string | null; source: string | null; trial_ends_at: string | null; current_period_end: string | null; suspended: boolean | null; active: boolean; parent_business_id: string | null }
const STATUS: Record<string, Tone> = { trialing: "info", active: "good", past_due: "bad", canceled: "neutral" };
function Customers({ refresh: reload }: View) {
  const { t } = useTranslation(), fmt = useFormat(), { confirm, attempt } = useFeedback(), [q, setQ] = useState(""), [find, setFind] = useState(""), [page, setPage] = useState(0), [edit, setEdit] = useState<Account | null>(null);
  useEffect(() => { const x = setTimeout(() => { setFind(q); setPage(0); }, 300); return () => clearTimeout(x); }, [q]);
  const { data, failed, refresh } = useRemote(useCallback(() => rpc<Account[]>("admin_accounts", { p_search: find.trim(), p_offset: page * 50 }), [find, page])), again = () => Promise.all([refresh(), reload()]);
  const suspend = async (a: Account) => { const on = !a.suspended; if (await confirm(t(on ? "ad.suspendQ" : "ad.activateQ", { c: a.business_name }), t(on ? "ad.suspend" : "ad.activate"))) { await attempt(() => rpc("admin_suspend", { p_business: a.business_id, p_on: on }), t("common.saved")); await again(); } };
  const erase = async (a: Account) => { if (await confirm(t("ad.deleteQ", { e: a.email }), t("ad.deleteUser"))) { await attempt(async () => { const r = await callFunction("admin", { action: "delete_user", user_id: a.user_id, email: a.email }); if (!r.data) throw new StoreError(r.error === "cancel_subscription_first" ? "set.cancelFirst" : "err.save"); }, t("common.deleted")); await again(); } };
  return <><Head title={t("ad.customers")} /><section className="panel"><div className="p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("adm.search")} /></div>{!data ? <Wait failed={failed} retry={refresh} /> : <DataTable rows={data.map((a) => ({ ...a, id: `${a.user_id}${a.business_id}` }))} size={50} empty={<Empty title={t("adm.nothing")} />} columns={[
    { key: "u", head: t("adm.users"), cell: (a) => <><span className="font-medium break-all">{a.email}</span> {a.platform_role === "admin" && <Badge tone="info">{t("adm.title")}</Badge>}<span className="block text-muted">{a.full_name}</span></> }, { key: "b", head: t("nav.switchBusiness"), cell: (a) => a.business_name ? <>{a.business_name}<span className="block text-muted">{t(`set.roles.${a.role}`)}</span></> : <span className="text-muted">{t("adm.noBusiness")}</span> },
    { key: "p", head: t("adm.plan"), cell: (a) => a.plan_id && <><span className="me-2">{t(`plan.${a.plan_id}`)}</span><Badge tone={a.suspended || (!a.active && a.status !== "canceled") ? "bad" : STATUS[a.status!]}>{t(a.suspended ? "ad.suspended" : !a.active ? "adm.st.canceled" : `adm.st.${a.status}`)}</Badge>{a.source === "shopify" && <span className="block text-muted">Shopify</span>}</> }, { key: "e", head: t("adm.until"), hide: "md", cell: (a) => { const d = a.status === "trialing" ? a.trial_ends_at : a.current_period_end; return d ? fmt.date(d.slice(0, 10)) : "–"; } },
    { key: "l", head: t("adm.lastSeen"), hide: "lg", cell: (a) => (a.last_sign_in_at ? fmt.date(a.last_sign_in_at.slice(0, 10)) : "–") },
    { key: "x", head: "", num: true, cell: (a) => <span className="inline-flex flex-wrap justify-end gap-1.5">{a.role === "owner" && !a.parent_business_id && <><Button size="sm" kind="secondary" onClick={() => setEdit(a)}>{t("adm.setPlan")}</Button><Button size="sm" kind="secondary" onClick={() => void suspend(a)}>{t(a.suspended ? "ad.activate" : "ad.suspend")}</Button></>}{a.platform_role !== "admin" && <Button size="sm" kind="ghost" onClick={() => void erase(a)}>{t("common.delete")}</Button>}</span> },
  ]} />}{(page > 0 || data?.length === 50) && <Pager page={page} set={setPage} more={data?.length === 50} />}
    {edit && <SetPlan account={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void again(); }} />}</section></>;
}
const Pager = ({ page, set, more }: { page: number; set: (n: number) => void; more: boolean }) => { const { t } = useTranslation(); return <div className="flex justify-end gap-2 p-3"><Button size="sm" kind="secondary" disabled={!page} onClick={() => set(page - 1)}>{t("common.previous")}</Button><Button size="sm" kind="secondary" disabled={!more} onClick={() => set(page + 1)}>{t("common.next")}</Button></div>; };
function SetPlan({ account: a, onClose, onDone }: { account: Account; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation(), { attempt } = useFeedback(), [plan, setPlan] = useState(a.plan_id!), [status, setStatus] = useState(a.status === "past_due" ? "active" : a.status!), [until, setUntil] = useState((a.status === "trialing" ? a.trial_ends_at : null)?.slice(0, 10) ?? "");
  const locked = a.source === "stripe" && a.status !== "canceled";
  return <Modal title={`${t("adm.setPlan")}: ${a.business_name}`} onClose={onClose}>{locked ? <Notice>{t("adm.stripeManaged")}</Notice> : <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(async () => { await rpc("admin_set_subscription", { p_business: a.business_id, p_plan: plan, p_status: status, p_until: status !== "canceled" && until ? `${until}T23:59:59Z` : null }); return true; }, t("common.saved"))) onDone(); }}>
    <Field label={t("adm.plan")}>{(p) => <select {...p} value={plan} onChange={(e) => setPlan(e.target.value)}>{PLANS.map((x) => <option key={x} value={x}>{t(`plan.${x}`)}</option>)}</select>}</Field><Field label={t("adm.status")}>{(p) => <select {...p} value={status} onChange={(e) => setStatus(e.target.value)}>{["trialing", "active", "canceled"].map((x) => <option key={x} value={x}>{t(`adm.st.${x}`)}</option>)}</select>}</Field>
    {status !== "canceled" && <Field label={`${t("adm.until")} (${t("common.optional")})`}>{(p) => <input {...p} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />}</Field>}<div className="flex justify-end gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit">{t("common.save")}</Button></div></form>}</Modal>;
}

interface Payment { id: string; name: string; email: string; plan_id: string; amount: number; refunded: number; currency: string; business_name: string | null; created_at: string }
function PayTable({ rows }: { rows: Payment[] }) {
  const { t } = useTranslation(), when = useWhen(), cash = useCash();
  return <DataTable rows={rows} size={50} empty={<p className="px-5 pb-5 text-muted">{t("ad.noPay")}</p>} columns={[
    { key: "d", head: t("ad.date"), cell: (p) => when(p.created_at) }, { key: "b", head: t("nav.switchBusiness"), cell: (p) => p.business_name ?? <Badge tone="bad">{t("ad.openPay")}</Badge> }, { key: "e", head: t("ad.payer"), hide: "md", cell: (p) => <span className="break-all">{p.email}</span> }, { key: "o", head: t("ad.order"), hide: "sm", cell: (p) => p.name }, { key: "p", head: t("adm.plan"), cell: (p) => t(`plan.${p.plan_id}`) },
    { key: "a", head: t("ad.amount"), num: true, cell: (p) => <>{cash(Number(p.amount), p.currency)}{Number(p.refunded) > 0 && <span className="block text-neg">{t("ad.refunded", { a: cash(Number(p.refunded), p.currency) })}</span>}</> }]} />;
}
function Payments() {
  const { t } = useTranslation(), [page, setPage] = useState(0), { data, failed, refresh } = useRemote(useCallback(() => rpc<Payment[]>("admin_payments", { p_offset: page * 50 }), [page]));
  return <><Head title={t("ad.payments")} sub={t("ad.stripeNote")} /><section className="panel pt-2">{data ? <PayTable rows={data} /> : <Wait failed={failed} retry={refresh} />}{(page > 0 || data?.length === 50) && <Pager page={page} set={setPage} more={data?.length === 50} />}</section></>;
}

function Payout({ d, refresh }: View) {
  const { t, i18n } = useTranslation(), { shop } = useSite(), { toast, confirm } = useFeedback(), when = useWhen(), cash = useCash(), plans = usePlanRows();
  const [links, setLinks] = useState<Record<string, string>>({}), [secret, setSecret] = useState(""), [test, setTest] = useState(!!d.shopify?.test), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [failed, setFailed] = useState<string[]>([]), hook = `${SUPABASE_URL}/functions/v1/shopify-webhook`;
  const list = plans.data?.filter((p) => p.active && p.price_cents !== null) ?? [], link = (id: string) => links[id] ?? (shop?.products[id] ? `${shop.products[id].url}?variant=${shop.products[id].variant}` : "");
  const run = async (body: Record<string, unknown> & { action: string }) => { setBusy(true); setError(null); setFailed([]); const r = await callFunction<{ failed?: string[] }>("admin", body); setBusy(false); if (r.data?.failed) { setFailed(r.data.failed); return setError("shop.eProd"); } if (!r.data) return setError(({ shopify_same: "shop.eSame", shopify_secret: "shop.eSecret" } as Record<string, string>)[r.error] ?? "err.save"); setSecret(""); setLinks({}); await Promise.all([loadSite(), refresh()]); toast(t("common.saved")); };
  if (!plans.data) return <Wait failed={plans.failed} retry={plans.refresh} />;
  return <><Head title={t("ad.payout")} sub={t("shop.p")} /><form className="panel max-w-4xl space-y-6 p-5" onSubmit={(e) => { e.preventDefault(); if (list.some((p) => !link(p.id).trim())) return setError("shop.eAll"); if (!secret.trim() && !d.shopify?.saved) return setError("shop.eSecret"); void run({ action: "shopify_save", products: Object.fromEntries(list.map((p) => [p.id, link(p.id)])), secret, test, enabled: true }); }}>
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg">Shopify</h2><Badge tone={shop?.enabled ? "good" : "bad"}>{t(shop?.enabled ? "shop.on" : "shop.off")}</Badge></div>
    <section><h3 className="font-semibold">1. {t("shop.s1")}</h3><p className="mt-1 mb-4 max-w-prose text-soft">{t("shop.s1p")}</p><div className="space-y-4">{list.map((p) => { const it = shop?.products[p.id], site = p.price_cents! / 100; return <div key={p.id}><Field label={t(`plan.${p.id}`)} error={failed.includes(p.id) ? t("shop.eProd") : undefined}>{(a) => <input {...a} dir="ltr" spellCheck={false} placeholder="https://magazam.com/products/…" value={link(p.id)} onChange={(e) => setLinks({ ...links, [p.id]: e.target.value })} />}</Field>
      {it && links[p.id] === undefined && <div className="mt-1 space-y-0.5 text-sm"><p className="text-muted">{it.title}, {cash(it.price, it.currency)}{it.plan && `, ${t("shop.sub")}`}</p>{!it.plan && <p className="text-neg">{t("shop.noSub")}</p>}{(it.price !== site || it.currency !== p.currency) && <p className="text-warn">{t("shop.diff", { p: planPrice(p as never, i18n.language) })}</p>}</div>}</div>; })}</div></section>
    <section><h3 className="font-semibold">2. {t("shop.s2")}</h3><ol className="mt-2 mb-4 list-decimal space-y-2 ps-5 text-soft"><li>{t("shop.h1")}</li><li>{t("shop.h2")} <code dir="ltr" className="rounded bg-sunken px-1.5 py-0.5 text-sm break-all text-ink">{hook}</code> <Button size="sm" kind="secondary" onClick={async () => { try { await navigator.clipboard.writeText(hook); toast(t("common.saved")); } catch { toast(t("err.save"), true); } }}>{t("ai.copy")}</Button></li><li>{t("shop.h3")}</li></ol>
      <Field label={t("shop.secret")} hint={t("shop.secretHint")}>{(a) => <input {...a} dir="ltr" type="password" autoComplete="off" placeholder={d.shopify?.saved ? t("shop.keySaved") : ""} value={secret} onChange={(e) => setSecret(e.target.value)} />}</Field>
      <p className="mt-2 text-sm text-muted">{d.shopify?.last_hook ? t("shop.last", { d: when(d.shopify.last_hook) }) : t("shop.never")}</p></section>
    <Check label={t("shop.test")} checked={test} onChange={setTest} />{error && <Notice tone="bad">{t(error)}</Notice>}
    <div className="flex flex-wrap gap-2"><Button type="submit" busy={busy}>{t("shop.save")}</Button>{shop?.enabled && <Button kind="secondary" disabled={busy} onClick={async () => { if (await confirm(t("shop.offQ"), t("ad.turnOff"))) await run({ action: "shopify_off" }); }}>{t("ad.turnOff")}</Button>}</div><p className="text-sm text-muted">{t("shop.note")}</p></form></>;
}

interface PlanRow { id: string; price_cents: number | null; currency: string; features: Features; active: boolean }
const usePlanRows = () => useRemote(useCallback(async () => { const { data, error } = await db().from("plans").select("id, price_cents, currency, features, active").order("sort"); if (error) throw explain(error); return data as PlanRow[]; }, []));
function Pricing() {
  const { t } = useTranslation(), { shop } = useSite(), { data, failed, refresh } = usePlanRows();
  if (!data) return <Wait failed={failed} retry={refresh} />;
  return <><Head title={t("ad.pricing")} /><div className="space-y-4"><Notice>{t(shop?.enabled ? "ad.pricesFrom" : "adm.priceNote")}</Notice><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{data.map((p) => <PlanForm key={p.id} plan={p} onDone={refresh} />)}</div></div></>;
}
function PlanForm({ plan: p, onDone }: { plan: PlanRow; onDone: () => void }) {
  const { t } = useTranslation(), { attempt } = useFeedback(), [price, setPrice] = useState(p.price_cents === null ? "" : String(p.price_cents / 100)), [f, setF] = useState({ ...DEFAULT_PLANS.find((x) => x.id === p.id)?.features, ...p.features }), [active, setActive] = useState(p.active);
  const n = (k: "ai_questions" | "history_months" | "forecast_days", label: string, max: number) => <Field label={t(`adm.${label}`)}>{(a) => <input {...a} type="number" min={0} max={max} value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.min(max, Math.max(0, Math.round(Number(e.target.value)))) })} />}</Field>;
  return <Panel title={t(`plan.${p.id}`)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await attempt(() => rpc("admin_save_plan", { p_id: p.id, p_price_cents: price === "" ? null : Math.round(Number(price) * 100), p_features: f, p_active: active }), t("common.saved")); onDone(); }}>
    {p.id === "enterprise" ? <p className="text-soft">{t("plan.custom")}</p> : <Field label={`${t("adm.price")} (${p.currency})`}>{(a) => <input {...a} type="number" min="1" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>}{n("ai_questions", "aiPerMonth", 100000)}{n("history_months", "history", 240)}
    <Field label={t("adm.forecastDays")}>{(a) => <select {...a} value={f.forecast_days} onChange={(e) => setF({ ...f, forecast_days: Number(e.target.value), cashflow: Number(e.target.value) > 0 })}>{[0, 30, 60, 90].map((x) => <option key={x}>{x}</option>)}</select>}</Field>
    <div>{([["products", "nav.products"], ["customers", "nav.customers"], ["reports", "nav.reports"], ["pdf", "plan.f.pdf"]] as const).map(([k, l]) => <div key={k}><Check label={t(l)} checked={f[k]} onChange={(v) => setF({ ...f, [k]: v })} /></div>)}<Check label={t("adm.visible")} checked={active} onChange={setActive} /></div><Button type="submit">{t("common.save")}</Button></form></Panel>;
}

interface Item { id: string | null; title: string; body: string; level: string; active: boolean }
function News() {
  const { t } = useTranslation(), { attempt, confirm } = useFeedback(), [edit, setEdit] = useState<Item | null>(null);
  const { data, failed, refresh } = useRemote(useCallback(async () => { const { data, error } = await db().from("announcements").select("id, title, body, level, active").order("created_at", { ascending: false }); if (error) throw explain(error); return data as (Item & { id: string })[]; }, []));
  if (!data) return <Wait failed={failed} retry={refresh} />;
  return <><Head title={t("ad.news")} sub={t("ad.newsP")}><Button onClick={() => setEdit({ id: null, title: "", body: "", level: "info", active: true })}>{t("adm.newAnn")}</Button></Head><section className="panel px-5 py-2">{data.length ? <ul className="divide-y divide-line">{data.map((n) => <li key={n.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{n.title} {n.active && <Badge tone="good">{t("adm.published")}</Badge>}</p><p className="text-soft">{n.body}</p></div><Button size="sm" kind="secondary" onClick={() => setEdit(n)}>{t("common.edit")}</Button><Button size="sm" kind="ghost" onClick={async () => { if (await confirm(n.title, t("common.delete"))) { await attempt(() => rpc("admin_delete_announcement", { p_id: n.id }), t("common.deleted")); void refresh(); } }}>{t("common.delete")}</Button></li>)}</ul> : <p className="py-3 text-muted">{t("adm.nothing")}</p>}
    {edit && <Modal title={t("ad.news")} onClose={() => setEdit(null)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(async () => { await rpc("admin_save_announcement", { p_id: edit.id, p_title: edit.title, p_body: edit.body, p_level: edit.level, p_active: edit.active }); return true; }, t("common.saved"))) { setEdit(null); void refresh(); } }}><Field label={t("adm.annTitle")}>{(a) => <input {...a} required maxLength={160} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field><Field label={t("adm.annBody")}>{(a) => <textarea {...a} rows={4} maxLength={2000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />}</Field><Field label={t("adm.annLevel")}>{(a) => <select {...a} value={edit.level} onChange={(e) => setEdit({ ...edit, level: e.target.value })}><option value="info">{t("adm.info")}</option><option value="warning">{t("adm.warning")}</option></select>}</Field><Check label={t("adm.published")} checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} /><div className="flex justify-end gap-2"><Button kind="secondary" onClick={() => setEdit(null)}>{t("common.cancel")}</Button><Button type="submit">{t("common.save")}</Button></div></form></Modal>}</section></>;
}

interface Stats { users: number; errors_24h: number; database_bytes: number; ai: { questions: number; failed: number; median_ms: number | null; input_tokens: number; output_tokens: number }; daily: { day: string; signups: number; questions: number; imports: number }[] }
function Health({ d }: View) {
  const { t } = useTranslation(), fmt = useFormat("USD"), when = useWhen(), stats = useRemote(useCallback(() => rpc<Stats>("admin_overview"), [])), box = useRemote(useCallback(() => rpc<Box>("admin_inbox"), [])), s = stats.data;
  if (!s || !box.data) return <Wait failed={stats.failed || box.failed} retry={() => { void stats.refresh(); void box.refresh(); }} />;
  // Counts, not money: the axis must not show a currency.
  const plain = { ...fmt, money: fmt.int, compact: fmt.int };
  return <><Head title={t("ad.health")} /><div className={GRID}><Kpi v={fmt.int(s.errors_24h)} l={t("adm.errors")} /><Kpi v={`${fmt.int(s.database_bytes / 1048576)} MB`} l={t("adm.database")} /><Kpi v={d.shopify?.last_hook ? when(d.shopify.last_hook) : "–"} l="Shopify" /><Kpi v={fmt.int(s.ai.questions)} l={t("adm.aiQuestions")} sub={`${t("adm.aiFailed")}: ${fmt.int(s.ai.failed)}${s.ai.median_ms === null ? "" : `, ${fmt.num(s.ai.median_ms / 1000)} s`}`} /></div>
    <div className="mt-5"><ChartPanel title={t("adm.activity")} fmt={plain} x="day" kind="bar" tick={fmt.day} xLabel={(v) => fmt.date(v)} data={s.daily} series={[{ key: "signups", name: t("adm.signups"), color: "var(--s1)" }, { key: "questions", name: t("adm.questions"), color: "var(--s2)" }, { key: "imports", name: t("adm.imports"), color: "var(--s3)" }]} /></div>
    <div className="mt-5"><Panel title={t("adm.errorLog")}>{box.data.errors.length ? <ul className="divide-y divide-line text-sm">{box.data.errors.map((x) => <li key={x.id} className="py-2"><p className="break-words">{x.message}</p><p className="text-muted">{when(x.created_at)}, {x.source} {Object.values(x.context).join(" ")}</p></li>)}</ul> : <p className="text-sm text-muted">{t("adm.noErrors")}</p>}</Panel></div></>;
}

function ContactInfo() {
  const { t } = useTranslation(), { contact } = useSite(), { attempt } = useFeedback(), [v, setV] = useState<Partial<Contact>>({}), label: Record<string, string> = { company: t("ad.company"), register: t("ad.register"), email: t("foot.email"), phone: t("foot.phone"), whatsapp: "WhatsApp", address: t("foot.address"), hours: t("foot.hours"), instagram: "Instagram (https://…)", linkedin: "LinkedIn (https://…)", x: "X (https://…)" };
  return <><Head title={t("ad.contact")} sub={t("ad.contactP")} /><form noValidate className="panel max-w-3xl p-5" onSubmit={async (e) => { e.preventDefault(); await attempt(() => rpc("admin_save_contact", { p: { ...contact, ...v } }).then(loadSite), t("common.saved")); }}><div className="grid gap-4 sm:grid-cols-2">{CONTACT_FIELDS.map((k) => <Field key={k} label={label[k]}>{(a) => <input {...a} maxLength={300} type={k === "email" ? "email" : k === "phone" || k === "whatsapp" ? "tel" : "text"} value={v[k] ?? contact[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</Field>)}</div><Button type="submit" className="mt-5">{t("common.save")}</Button><p className="mt-3 text-sm text-muted">{t("ad.contactNote")}</p></form></>;
}

function Preferences({ d, refresh }: View) {
  const { t } = useTranslation(), { attempt } = useFeedback(), [max, setMax] = useState(String(d.max_customers)), [pw, setPw] = useState("");
  return <><Head title={t("ad.settings")} /><div className="grid items-start gap-5 md:grid-cols-2">
    <Panel title={t("ad.limitH")} note={t("ad.limitP")}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await attempt(() => rpc("admin_save_limit", { p_max: Math.max(0, Math.round(Number(max) || 0)) }), t("common.saved")); await refresh(); }}><Field label={t("ad.limitMax")}>{(a) => <input {...a} type="number" min={0} max={1000000} value={max} onChange={(e) => setMax(e.target.value)} />}</Field><Button type="submit">{t("common.save")}</Button></form></Panel>
    <Panel title={t("ad.newPw")}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(async () => { if (pw.length < 10) throw new StoreError("auth.short"); const { error } = await db().auth.updateUser({ password: pw }); if (error) throw new StoreError(error.code === "weak_password" || error.code === "same_password" ? "auth.weak" : "err.save"); return true; }, t("common.saved"))) setPw(""); }}><Field label={t("ad.newPw")} hint={t("auth.passwordHint")}>{(a) => <input {...a} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}</Field><Button type="submit">{t("common.save")}</Button></form></Panel>
    <Panel title={t("adm.database")}><p className="text-soft">{t("ad.liveData")}</p><p className="mt-2"><Link className="link" to="/">{t("err.home")}</Link></p></Panel>
  </div></>;
}
