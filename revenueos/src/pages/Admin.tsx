import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ChartPanel } from "@/components/charts";
import { LanguageSelect, ThemeToggle } from "@/components/controls";
import { Badge, Button, Check, DataTable, Empty, Field, Loading, Logo, Modal, Notice, Panel, SearchBox, Tabs, useFeedback, type Tone } from "@/components/ui";
import { explain } from "@/data/live-store";
import type { Features } from "@/data/store";
import { useFormat } from "@/lib/format";
import { db } from "@/lib/session";

type Tab = "overview" | "accounts" | "plans" | "inbox" | "announcements";
const TABS: Tab[] = ["overview", "accounts", "plans", "inbox", "announcements"];
async function rpc<T>(name: string, args: object = {}): Promise<T> { const { data, error } = await db().rpc(name, args); if (error) throw explain(error); return data as T; }
/** Reads once, and again on request. The database checks the administrator role on every call. */
function useRemote<T>(load: () => Promise<T>) {
  const [data, set] = useState<T | null>(null), [failed, setFailed] = useState(false);
  const refresh = useCallback(() => load().then((x) => { set(x); setFailed(false); }, () => setFailed(true)), [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { data, failed, refresh };
}
const Wait = ({ failed, retry }: { failed: boolean; retry: () => void }) => { const { t } = useTranslation(); return failed ? <Notice tone="bad" action={<Button size="sm" kind="secondary" onClick={retry}>{t("common.retry")}</Button>}>{t("err.load")}</Notice> : <Loading />; };

export default function Admin() {
  const { t } = useTranslation(), [tab, setTab] = useState<Tab>("overview");
  const Page = { overview: Overview, accounts: Accounts, plans: Plans, inbox: Inbox, announcements: Announcements }[tab];
  return <div><title>{`${t("adm.title")} | RevenueOS`}</title><header className="flex h-14 items-center gap-4 border-b border-line bg-surface px-5"><Link to="/app" aria-label="RevenueOS"><Logo /></Link><Badge>{t("adm.title")}</Badge><span className="ms-auto flex items-center gap-1"><LanguageSelect /><ThemeToggle /></span></header>
    <main className="mx-auto max-w-[1280px] px-4 py-6 lg:px-8"><h1 className="sr-only">{t("adm.title")}</h1><div className="mb-5"><Tabs label={t("adm.title")} value={tab} onChange={setTab} options={TABS.map((x) => [x, t(`adm.${x}`)])} /></div><Page /></main></div>;
}

interface Stats { users: number; businesses: number; trials: number; paying: number; mrr_cents: number; open_issues: number; errors_24h: number; database_bytes: number; ai: { questions: number; failed: number; median_ms: number | null; input_tokens: number; output_tokens: number }; daily: { day: string; signups: number; questions: number; imports: number }[] }
function Overview() {
  const { t } = useTranslation(), fmt = useFormat("USD"), { data: d, failed, refresh } = useRemote(useCallback(() => rpc<Stats>("admin_overview"), []));
  if (!d) return <Wait failed={failed} retry={refresh} />;
  const facts = (xs: [string, string][]) => <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-3 xl:grid-cols-5">{xs.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{t(`adm.${k}`)}</dt><dd className="text-2xl font-semibold tracking-tight">{v}</dd></div>)}</dl>;
  // Counts, not money: the axis must not show a currency.
  const plain = { ...fmt, money: fmt.int, compact: fmt.int };
  return <div className="space-y-4">{facts([["users", fmt.int(d.users)], ["businesses", fmt.int(d.businesses)], ["trials", fmt.int(d.trials)], ["paying", fmt.int(d.paying)], ["mrr", fmt.money(d.mrr_cents / 100)]])}
    <ChartPanel title={t("adm.activity")} fmt={plain} x="day" kind="bar" tick={fmt.day} xLabel={(v) => fmt.date(v)} data={d.daily} series={[{ key: "signups", name: t("adm.signups"), color: "var(--s1)" }, { key: "questions", name: t("adm.questions"), color: "var(--s2)" }, { key: "imports", name: t("adm.imports"), color: "var(--s3)" }]} />
    <h2 className="pt-2 text-lg">{t("adm.system")}</h2>{facts([["errors", fmt.int(d.errors_24h)], ["openIssues", fmt.int(d.open_issues)], ["database", `${fmt.int(d.database_bytes / 1048576)} MB`], ["aiQuestions", fmt.int(d.ai.questions)], ["aiFailed", fmt.int(d.ai.failed)], ["aiMedian", d.ai.median_ms === null ? "–" : `${fmt.num(d.ai.median_ms / 1000)} s`], ["tokens", `${fmt.int(d.ai.input_tokens)} / ${fmt.int(d.ai.output_tokens)}`]])}</div>;
}

interface Account { user_id: string; email: string; full_name: string; platform_role: string; created_at: string; last_sign_in_at: string | null; business_id: string | null; business_name: string | null; role: string | null; plan_id: string | null; status: string | null; source: string | null; trial_ends_at: string | null; current_period_end: string | null }
const STATUS: Record<string, Tone> = { trialing: "info", active: "good", past_due: "bad", canceled: "neutral" };
function Accounts() {
  const { t } = useTranslation(), fmt = useFormat(), [q, setQ] = useState(""), [find, setFind] = useState(""), [page, setPage] = useState(0), [edit, setEdit] = useState<Account | null>(null);
  useEffect(() => { const x = setTimeout(() => { setFind(q); setPage(0); }, 300); return () => clearTimeout(x); }, [q]);
  const { data, failed, refresh } = useRemote(useCallback(() => rpc<Account[]>("admin_accounts", { p_search: find.trim(), p_offset: page * 50 }), [find, page]));
  return <section className="panel"><div className="p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("adm.search")} /></div>{!data ? <Wait failed={failed} retry={refresh} /> : <DataTable rows={data.map((a) => ({ ...a, id: `${a.user_id}${a.business_id}` }))} size={50} empty={<Empty title={t("adm.nothing")} />} columns={[
    { key: "u", head: t("adm.users"), cell: (a) => <><span className="font-medium">{a.email}</span> {a.platform_role === "admin" && <Badge tone="info">{t("adm.title")}</Badge>}<span className="block text-muted">{a.full_name}</span></> }, { key: "b", head: t("nav.switchBusiness"), cell: (a) => a.business_name ? <>{a.business_name}<span className="block text-muted">{t(`set.roles.${a.role}`)}</span></> : <span className="text-muted">{t("adm.noBusiness")}</span> },
    { key: "p", head: t("adm.plan"), cell: (a) => a.plan_id && <><span className="me-2">{t(`plan.${a.plan_id}`)}</span><Badge tone={STATUS[a.status!]}>{t(`adm.st.${a.status}`)}</Badge></> }, { key: "e", head: t("adm.until"), hide: "md", cell: (a) => { const d = a.status === "trialing" ? a.trial_ends_at : a.current_period_end; return d ? fmt.date(d.slice(0, 10)) : "–"; } },
    { key: "l", head: t("adm.lastSeen"), hide: "lg", cell: (a) => (a.last_sign_in_at ? fmt.date(a.last_sign_in_at.slice(0, 10)) : "–") }, { key: "x", head: "", num: true, cell: (a) => a.role === "owner" && <Button size="sm" kind="secondary" onClick={() => setEdit(a)}>{t("adm.setPlan")}</Button> },
  ]} />}{(page > 0 || data?.length === 50) && <div className="flex justify-end gap-2 p-3"><Button size="sm" kind="secondary" disabled={!page} onClick={() => setPage(page - 1)}>{t("common.previous")}</Button><Button size="sm" kind="secondary" disabled={data?.length !== 50} onClick={() => setPage(page + 1)}>{t("common.next")}</Button></div>}
    {edit && <SetPlan account={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void refresh(); }} />}</section>;
}
function SetPlan({ account: a, onClose, onDone }: { account: Account; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation(), { attempt } = useFeedback(), [plan, setPlan] = useState(a.plan_id!), [status, setStatus] = useState(a.status === "past_due" ? "active" : a.status!), [until, setUntil] = useState((a.status === "trialing" ? a.trial_ends_at : a.current_period_end)?.slice(0, 10) ?? "");
  const locked = a.source === "stripe" && a.status !== "canceled";
  return <Modal title={`${t("adm.setPlan")}: ${a.business_name}`} onClose={onClose}>{locked ? <Notice>{t("adm.stripeManaged")}</Notice> : <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(async () => { await rpc("admin_set_subscription", { p_business: a.business_id, p_plan: plan, p_status: status, p_until: until ? `${until}T23:59:59Z` : null }); return true; }, t("common.saved"))) onDone(); }}>
    <Field label={t("adm.plan")}>{(p) => <select {...p} value={plan} onChange={(e) => setPlan(e.target.value)}>{["starter", "growth", "professional", "enterprise"].map((x) => <option key={x} value={x}>{t(`plan.${x}`)}</option>)}</select>}</Field><Field label={t("adm.status")}>{(p) => <select {...p} value={status} onChange={(e) => setStatus(e.target.value)}>{["trialing", "active", "canceled"].map((x) => <option key={x} value={x}>{t(`adm.st.${x}`)}</option>)}</select>}</Field>
    {status === "trialing" && <Field label={t("adm.until")}>{(p) => <input {...p} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />}</Field>}<div className="flex justify-end gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit">{t("common.save")}</Button></div></form>}</Modal>;
}

interface PlanRow { id: string; price_cents: number | null; currency: string; features: Features; active: boolean }
function Plans() {
  const { t } = useTranslation(), { data, failed, refresh } = useRemote(useCallback(async () => { const { data, error } = await db().from("plans").select("id, price_cents, currency, features, active").order("sort"); if (error) throw explain(error); return data as PlanRow[]; }, []));
  if (!data) return <Wait failed={failed} retry={refresh} />;
  return <div className="space-y-4"><Notice>{t("adm.priceNote")}</Notice><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{data.map((p) => <PlanForm key={p.id} plan={p} onDone={refresh} />)}</div></div>;
}
function PlanForm({ plan: p, onDone }: { plan: PlanRow; onDone: () => void }) {
  const { t } = useTranslation(), { attempt } = useFeedback(), [price, setPrice] = useState(p.price_cents === null ? "" : String(p.price_cents / 100)), [f, setF] = useState(p.features), [active, setActive] = useState(p.active);
  const n = (k: "ai_questions" | "history_months" | "forecast_days", label: string, max: number) => <Field label={t(`adm.${label}`)}>{(a) => <input {...a} type="number" min={0} max={max} value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.min(max, Math.max(0, Math.round(Number(e.target.value)))) })} />}</Field>;
  return <Panel title={t(`plan.${p.id}`)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await attempt(() => rpc("admin_save_plan", { p_id: p.id, p_price_cents: price === "" ? null : Math.round(Number(price) * 100), p_features: f, p_active: active }), t("common.saved")); onDone(); }}>
    {p.id === "enterprise" ? <p className="text-soft">{t("plan.custom")}</p> : <Field label={`${t("adm.price")} (${p.currency})`}>{(a) => <input {...a} type="number" min="1" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>}{n("ai_questions", "aiPerMonth", 100000)}{n("history_months", "history", 240)}
    <Field label={t("adm.forecastDays")}>{(a) => <select {...a} value={f.forecast_days} onChange={(e) => setF({ ...f, forecast_days: Number(e.target.value), cashflow: Number(e.target.value) > 0 })}>{[0, 30, 60, 90].map((x) => <option key={x}>{x}</option>)}</select>}</Field><Check label={t("adm.visible")} checked={active} onChange={setActive} /><Button type="submit">{t("common.save")}</Button></form></Panel>;
}

interface Box { issues: { id: string; subject: string; body: string; status: string; created_at: string; email: string | null; business: string | null }[]; contacts: { id: string; name: string; email: string; company: string | null; message: string; handled: boolean; created_at: string }[]; errors: { id: number; source: string; message: string; context: object; created_at: string }[] }
function Inbox() {
  const { t, i18n } = useTranslation(), { attempt } = useFeedback(), { data: d, failed, refresh } = useRemote(useCallback(() => rpc<Box>("admin_inbox"), []));
  const when = useMemo(() => (s: string) => new Date(s).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }), [i18n.language]);
  if (!d) return <Wait failed={failed} retry={refresh} />;
  const none = <p className="text-sm text-muted">{t("adm.nothing")}</p>;
  return <div className="space-y-4">
    <Panel title={t("adm.issues")}>{d.issues.length ? <ul className="divide-y divide-line">{d.issues.map((x) => <li key={x.id} className="flex flex-wrap items-start gap-4 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{x.subject}</p><p className="max-w-prose text-[15px] whitespace-pre-wrap text-soft">{x.body}</p><p className="text-sm text-muted">{[x.email, x.business, when(x.created_at)].filter(Boolean).join(", ")}</p></div><select className="field w-auto" aria-label={`${t("adm.status")}: ${x.subject}`} value={x.status} onChange={async (e) => { await attempt(() => rpc("admin_set_issue", { p_id: x.id, p_status: e.target.value }), t("common.saved")); void refresh(); }}>{["open", "in_progress", "resolved"].map((s) => <option key={s} value={s}>{t(`adm.issueSt.${s}`)}</option>)}</select></li>)}</ul> : none}</Panel>
    <Panel title={t("adm.contacts")}>{d.contacts.length ? <ul className="divide-y divide-line">{d.contacts.map((x) => <li key={x.id} className="flex flex-wrap items-start gap-4 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{x.name}{x.company && `, ${x.company}`}</p><p className="max-w-prose text-[15px] whitespace-pre-wrap text-soft">{x.message}</p><p className="text-sm text-muted"><a className="link" href={`mailto:${x.email}`}>{x.email}</a>, {when(x.created_at)}</p></div><Check label={t("adm.handled")} checked={x.handled} onChange={async (v) => { await attempt(() => rpc("admin_set_contact", { p_id: x.id, p_handled: v }), t("common.saved")); void refresh(); }} /></li>)}</ul> : none}</Panel>
    <Panel title={t("adm.errorLog")}>{d.errors.length ? <ul className="divide-y divide-line text-sm">{d.errors.map((x) => <li key={x.id} className="py-2"><p className="break-words">{x.message}</p><p className="text-muted">{when(x.created_at)}, {x.source} {Object.values(x.context).join(" ")}</p></li>)}</ul> : <p className="text-sm text-muted">{t("adm.noErrors")}</p>}</Panel></div>;
}

interface News { id: string | null; title: string; body: string; level: string; active: boolean }
function Announcements() {
  const { t } = useTranslation(), { attempt, confirm } = useFeedback(), [edit, setEdit] = useState<News | null>(null);
  const { data, failed, refresh } = useRemote(useCallback(async () => { const { data, error } = await db().from("announcements").select("id, title, body, level, active").order("created_at", { ascending: false }); if (error) throw explain(error); return data as (News & { id: string })[]; }, []));
  if (!data) return <Wait failed={failed} retry={refresh} />;
  return <Panel title={t("adm.announcements")} action={<Button size="sm" onClick={() => setEdit({ id: null, title: "", body: "", level: "info", active: true })}>{t("adm.newAnn")}</Button>}>{data.length ? <ul className="divide-y divide-line">{data.map((n) => <li key={n.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-medium">{n.title} {n.active && <Badge tone="good">{t("adm.published")}</Badge>}</p><p className="text-soft">{n.body}</p></div><Button size="sm" kind="secondary" onClick={() => setEdit(n)}>{t("common.edit")}</Button><Button size="sm" kind="ghost" onClick={async () => { if (await confirm(n.title, t("common.delete"))) { await attempt(() => rpc("admin_delete_announcement", { p_id: n.id }), t("common.deleted")); void refresh(); } }}>{t("common.delete")}</Button></li>)}</ul> : <p className="text-sm text-muted">{t("adm.nothing")}</p>}
    {edit && <Modal title={t("adm.announcements")} onClose={() => setEdit(null)}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(async () => { await rpc("admin_save_announcement", { p_id: edit.id, p_title: edit.title, p_body: edit.body, p_level: edit.level, p_active: edit.active }); return true; }, t("common.saved"))) { setEdit(null); void refresh(); } }}><Field label={t("adm.annTitle")}>{(a) => <input {...a} required maxLength={160} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field><Field label={t("adm.annBody")}>{(a) => <textarea {...a} rows={4} maxLength={2000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />}</Field><Field label={t("adm.annLevel")}>{(a) => <select {...a} value={edit.level} onChange={(e) => setEdit({ ...edit, level: e.target.value })}><option value="info">{t("adm.info")}</option><option value="warning">{t("adm.warning")}</option></select>}</Field><Check label={t("adm.published")} checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} /><div className="flex justify-end"><Button type="submit">{t("common.save")}</Button></div></form></Modal>}</Panel>;
}
