import { localToday } from "@engine";
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router";
import { AppShell } from "@/components/shell";
import { CommanderProvider } from "@/nexus/commander";
import { clearActivity } from "@/nexus/activity";
import { NexusShell } from "@/nexus/shell";
import { LANGUAGES } from "@/i18n";
import { useDark } from "@/lib/theme";
import { FormPage, SiteLayout } from "@/components/site";
import { Button, Empty, FeedbackProvider, Loading, Locked, Panel, Skeleton, useFeedback } from "@/components/ui";
import { DemoStore } from "@/data/demo-store";
import { LiveStore, explain } from "@/data/live-store";
import type { Features } from "@/data/store";
import { IS_APP } from "@/lib/app";
import { LiveProvider, useLive } from "@/lib/live";
import { PeriodProvider } from "@/lib/period";
import { DEFAULT_PLANS } from "@/lib/plans";
import { TourProvider } from "@/components/tour";
import { SessionProvider, db, supabase, useSession } from "@/lib/session";
import { WorkspaceProvider, useWorkspace, type Access, type PlanId } from "@/lib/workspace";
import { Forgot, Login, Reset, Signup, Verify } from "@/pages/public/Auth";
import { Contact, NotFound, Privacy, Terms } from "@/pages/public/Info";

const Welcome = lazy(() => import("@/pages/public/Welcome")), Landing = lazy(() => import("@/pages/public/Landing")), Dashboard = lazy(() => import("@/pages/app/Dashboard")), Analyst = lazy(() => import("@/pages/app/Analyst")), Recommendations = lazy(() => import("@/pages/app/Recommendations"));
const Financials = lazy(() => import("@/pages/app/Financials")), Products = lazy(() => import("@/pages/app/Products")), Customers = lazy(() => import("@/pages/app/Customers")), CashFlow = lazy(() => import("@/pages/app/CashFlow"));
const Reports = lazy(() => import("@/pages/app/Reports")), Sales = lazy(() => import("@/pages/app/Sales")), Expenses = lazy(() => import("@/pages/app/Expenses")), Import = lazy(() => import("@/pages/app/Import"));
const CommandCenter = lazy(() => import("@/pages/nexus/CommandCenter")), Departments = lazy(() => import("@/pages/nexus/Departments")), Department = lazy(() => import("@/pages/nexus/Department")), Decisions = lazy(() => import("@/pages/nexus/Decisions")), Projects = lazy(() => import("@/pages/nexus/Projects"));
const Settings = lazy(() => import("@/pages/app/Settings")), Help = lazy(() => import("@/pages/app/Help")), Admin = lazy(() => import("@/pages/Admin"));
const BusinessForm = lazy(() => import("@/pages/app/Settings").then((m) => ({ default: m.BusinessForm })));

export default function App() {
  return (
    <Crash><FeedbackProvider><SessionProvider><BrowserRouter basename={import.meta.env.BASE_URL}>
      <Suspense fallback={<Skeleton />}><Routes>
        {IS_APP && <Route index element={<Welcome />} />}
        <Route element={<SiteLayout />}>{!IS_APP && <Route index element={<Landing />} />}{!IS_APP && Object.keys(LANGUAGES).map((l) => <Route key={l} path={l} element={<Landing />} />)}<Route path="contact" element={<Contact />} /><Route path="privacy" element={<Privacy />} /><Route path="terms" element={<Terms />} /><Route path="*" element={<NotFound />} /></Route>
        <Route path="signup" element={<Signup />} /><Route path="login" element={<Login />} /><Route path="forgot" element={<Forgot />} /><Route path="reset" element={<Reset />} /><Route path="verify" element={<Verify />} />
        <Route path="demo" element={<Demo />}>{pages()}</Route>
        <Route path="app" element={<Live />}>{pages()}</Route>
        <Route path="admin" element={<AdminOnly />} />
      </Routes></Suspense>
    </BrowserRouter></SessionProvider></FeedbackProvider></Crash>
  );
}

const pages = () => <>
  <Route index element={<Home />} /><Route path="overview" element={<Dashboard />} /><Route path="departments" element={<Departments />} /><Route path="departments/:id" element={<Department />} /><Route path="projects" element={<Projects />} /><Route path="analyst" element={<Analyst />} /><Route path="recommendations" element={<DecisionPage />} /><Route path="financials" element={<Financials />} />
  <Route element={<Gate name="products" plan="growth" />}><Route path="products" element={<Products />} /></Route>
  <Route element={<Gate name="customers" plan="growth" />}><Route path="customers" element={<Customers />} /></Route>
  <Route element={<Gate name="cashflow" plan="growth" />}><Route path="cashflow" element={<CashFlow />} /></Route>
  <Route element={<Gate name="reports" plan="professional" />}><Route path="reports" element={<Reports />} /></Route>
  <Route path="sales" element={<Sales />} /><Route path="expenses" element={<Expenses />} /><Route path="import" element={<Import />} /><Route path="settings/:tab?" element={<Settings />} /><Route path="help" element={<Help />} /><Route path="*" element={<Navigate to=".." replace />} />
</>;
/** Dark mode shows the NEXUS command centre, light mode the classic interface. Same data, same pages behind it. */
const Home = () => (useDark() ? <CommandCenter /> : <Dashboard />);
const DecisionPage = () => (useDark() ? <Decisions /> : <Recommendations />);
function Shell({ switcher }: { switcher?: ReactNode }) {
  const dark = useDark(), { ds } = useWorkspace();
  useEffect(() => clearActivity, [ds.business.id]);
  return <CommanderProvider><TourProvider>{dark ? <NexusShell switcher={switcher} /> : <AppShell switcher={switcher} />}</TourProvider></CommanderProvider>;
}
function Gate({ name, plan }: { name: keyof Features; plan: PlanId }) {
  const { t } = useTranslation(), { features } = useWorkspace();
  return features[name] ? <Outlet /> : <Locked feature={t(`nav.${name}`)} plan={t(`plan.${plan}`)} />;
}

const Failed = ({ retry }: { retry: () => void }) => { const { t } = useTranslation(); return <div className="grid min-h-dvh place-items-center"><Empty title={t("err.load")} action={<Button onClick={retry}>{t("common.retry")}</Button>} /></div>; };

const demoStore = new DemoStore();
const demoAccess: Access = { role: "owner", active: true, subscription: null, features: { ...DEFAULT_PLANS[2].features } };
function Demo() {
  return <WorkspaceProvider store={demoStore} base="/demo" access={demoAccess} loading={<Skeleton />} failed={(r) => <Failed retry={r} />}><PeriodProvider><Shell /></PeriodProvider></WorkspaceProvider>;
}

/** The secret of an invitation link survives sign-up and login in this tab. */
const INVITE = "nexo.invite";
function Live() {
  const { ready, session, recovering } = useSession(), { pathname, search } = useLocation(), invite = new URLSearchParams(search).get("invite");
  if (invite && /^[0-9a-f-]{36}$/.test(invite)) sessionStorage.setItem(INVITE, invite);
  if (!ready) return <Loading full />;
  if (!session) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (recovering) return <Navigate to="/reset" replace />;
  return <LiveProvider loading={<Skeleton />} failed={(r) => <Failed retry={r} />}><LiveWorkspace /></LiveProvider>;
}
function LiveWorkspace() {
  const live = useLive()!, b = live.current, [adding, setAdding] = useState(() => !!sessionStorage.getItem(INVITE)), { t } = useTranslation();
  const store = useMemo(() => (b ? new LiveStore(b.id) : null), [b?.id]); // eslint-disable-line
  // Built from its parts, so that a background refresh with the same content does not redraw everything.
  const key = JSON.stringify([b?.role, b?.active, b?.features, b?.subscription]);
  const access = useMemo<Access | null>(() => b && { role: b.role, active: b.active, features: b.features, subscription: b.subscription }, [key]); // eslint-disable-line
  if (!b || !store || !access || adding) return <Onboarding onDone={() => setAdding(false)} cancel={b ? () => setAdding(false) : undefined} />;
  const multi = live.businesses.length > 1 || b.features.multi_business;
  return (
    <WorkspaceProvider key={b.id} store={store} base="/app" access={access} loading={<Skeleton />} failed={(r) => <Failed retry={r} />}><PeriodProvider>
      <Shell switcher={multi ? <select className="field text-sm font-medium" aria-label={t("nav.switchBusiness")} value={b.id} onChange={(e) => (e.target.value === "+" ? setAdding(true) : live.choose(e.target.value))}>{live.businesses.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}{b.features.multi_business && <option value="+">+ {t("nav.newBusiness")}</option>}</select> : undefined} />
    </PeriodProvider></WorkspaceProvider>
  );
}

function Onboarding({ onDone, cancel }: { onDone: () => void; cancel?: () => void }) {
  const { t, i18n } = useTranslation(), live = useLive()!, { attempt } = useFeedback(), nav = useNavigate(), [invites, setInvites] = useState<{ id: string; business_name: string; role: string }[]>([]);
  const load = useCallback(() => db().rpc("my_invitations", { p_id: sessionStorage.getItem(INVITE) }).then(({ data }) => setInvites(data ?? [])), []);
  useEffect(() => { void load(); }, [load]);
  const reply = (id: string, accept: boolean) => attempt(async () => { const { data, error } = await db().rpc("answer_invitation", { p_id: id, p_accept: accept }); if (error) throw explain(error); sessionStorage.removeItem(INVITE); if (data) live.choose(data); await load(); await live.refresh(); if (accept) onDone(); });
  const currency = { tr: "TRY", de: "EUR", es: "EUR", ar: "AED" }[i18n.language] ?? "USD";
  return <FormPage wide title={t("onb.title")} sub={t("onb.sub")}>
    {invites.length > 0 && <Panel title={t("onb.invites")} className="mb-4"><ul className="space-y-3">{invites.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1">{t("onb.inviteText", { business: i.business_name, role: t(`set.roles.${i.role}`) })}</p><Button size="sm" onClick={() => void reply(i.id, true)}>{t("onb.accept")}</Button><Button size="sm" kind="ghost" onClick={() => void reply(i.id, false)}>{t("onb.decline")}</Button></li>)}</ul></Panel>}
    <Suspense fallback={<Loading />}><BusinessForm start={{ name: "", industry: "retail", currency, balance: "", date: `${localToday().slice(0, 4)}-01-01` }} submit={t("onb.submit")} hint={t("onb.balanceHint")} onSubmit={async (v) => {
      const id = await attempt(async () => { const { data, error } = await db().rpc("create_business", { p_name: v.name, p_industry: v.industry, p_currency: v.currency, p_opening_balance: Number(v.balance || 0), p_opening_date: v.date }); if (error) throw explain(error); return data as string; });
      if (id) { live.choose(id); await live.refresh(); onDone(); nav("/app"); }
    }} /></Suspense>
    <div className="mt-4 flex justify-center gap-2">{cancel ? <Button kind="ghost" onClick={() => { sessionStorage.removeItem(INVITE); cancel(); }}>{t("common.cancel")}</Button> : <Button kind="ghost" onClick={() => void supabase!.auth.signOut()}>{t("nav.logout")}</Button>}</div>
  </FormPage>;
}

function AdminOnly() {
  const { ready, session, profile } = useSession(), { t } = useTranslation();
  if (!ready) return <Loading full />;
  if (!session) return <Login admin />;
  if (!profile) return <Loading full />;
  return profile.platform_role === "admin" ? <Admin /> : <div className="grid min-h-dvh place-items-center"><Empty title={t("adm.denied")} /></div>;
}

/** Last resort for errors while drawing a page: says so, and records it for the administrator. */
class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { void supabase?.rpc("log_client_error", { p_message: `${e.name}: ${e.message}`, p_path: window.location.pathname }); }
  render() { return this.state.failed ? <CrashPage /> : this.props.children; }
}
function CrashPage() { const { t } = useTranslation(); return <div className="grid min-h-dvh place-items-center"><Empty title={t("err.title")} action={<Button onClick={() => window.location.reload()}>{t("err.reload")}</Button>}>{t("err.body")}</Empty></div>; }
