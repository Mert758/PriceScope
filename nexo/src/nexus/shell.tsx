import { Bell, BrainCircuit, ChartNoAxesCombined, ChevronDown, CircleHelp, ClipboardList, Gavel, Landmark, LogOut, Menu, Network, PanelLeftClose, PanelLeftOpen, Radar, Settings, ShieldCheck, X, type LucideIcon } from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { LanguageSelect, ThemeToggle } from "@/components/controls";
import { impactText } from "@/components/rec-card";
import { StatusNotices } from "@/components/shell";
import { TourButton } from "@/components/tour";
import { IconButton, Loading, Logo, cx, useFeedback } from "@/components/ui";
import { supabase, useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "./commander";
import { CommandInput } from "./parts";

const MAIN: [string, string, LucideIcon][] = [["", "command", Radar], ["departments", "departments", Network], ["projects", "projects", ClipboardList], ["financials", "finance", Landmark], ["overview", "analytics", ChartNoAxesCombined], ["analyst", "assistant", BrainCircuit], ["recommendations", "decisions", Gavel], ["settings", "settings", Settings]];
const MORE = ["products", "customers", "cashflow", "reports", "sales", "expenses", "import"];

function Clock() {
  const { i18n } = useTranslation(), [now, set] = useState(() => new Date());
  useEffect(() => { const x = setInterval(() => set(new Date()), 1000); return () => clearInterval(x); }, []);
  return <time dateTime={now.toISOString()} className="hidden text-end text-sm leading-tight tabular-nums md:block"><span className="block font-semibold">{now.toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><span className="text-[12px] text-muted">{now.toLocaleDateString(i18n.language, { weekday: "short", day: "numeric", month: "short" })}</span></time>;
}

function SystemStatus() {
  const { t } = useTranslation(), { busy, open, scanned } = useCommander(), [online, set] = useState(navigator.onLine);
  useEffect(() => { const f = () => set(navigator.onLine); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  const [key, tone] = !online ? ["offline", "bg-neg"] : busy ? ["processing", "bg-accent"] : !scanned ? ["starting", "bg-accent"] : open.length ? ["attention", "bg-[#ff9b42]"] : ["nominal", "bg-pos"];
  return <p role="status" className="flex items-center gap-2 text-[13px] text-soft"><span aria-hidden className={cx("size-2 rounded-full", tone, (busy || !scanned) && "animate-pulse")} />{t(`nx.status.${key}`, { count: open.length })}</p>;
}

function Notifications() {
  const { t } = useTranslation(), { open } = useCommander(), { base, fmt } = useWorkspace(), [show, set] = useState(false), { pathname } = useLocation();
  useEffect(() => set(false), [pathname]);
  return (
    <div className="relative" onKeyDown={(e) => { if (e.key === "Escape") set(false); }}>
      <IconButton label={t("nx.notifications", { count: open.length })} icon={Bell} aria-expanded={show} onClick={() => set(!show)} />{open.length > 0 && <span aria-hidden className="pointer-events-none absolute end-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-[#ff9b42] px-1 text-[11px] font-semibold text-navy">{open.length}</span>}
      {show && <><div className="fixed inset-0 z-30" onClick={() => set(false)} aria-hidden /><div className="panel nx-solid absolute end-0 top-11 z-40 w-80 max-w-[88vw] p-4 max-sm:-end-16"><h2 className="mb-2 text-base">{t("nx.nav.decisions")}</h2>{open.length ? <ul className="divide-y divide-line">{open.slice(0, 5).map((r) => <li key={r.id}><Link className="block py-2.5 text-sm hover:text-link" to={`${base}/recommendations#${encodeURIComponent(r.id)}`}><span className="block font-medium">{t(`rec.${r.type}.title`, fmt.params(r.params))}</span><span className="text-muted">{impactText(r, fmt, t)}</span></Link></li>)}</ul> : <p className="text-sm text-muted">{t("nx.nothingWaiting")}</p>}</div></>}
    </div>
  );
}

const KEY = "nexo.nav";
export function NexusShell({ switcher }: { switcher?: ReactNode }) {
  const { t } = useTranslation(), w = useWorkspace(), { profile } = useSession(), { attempt } = useFeedback(), nav = useNavigate(), path = useLocation().pathname, pathname = path.replace(/\/$/, "");
  const [slim, setSlim] = useState(localStorage.getItem(KEY) === "slim"), [drawer, setDrawer] = useState(false), home = pathname === w.base, analyst = pathname.endsWith("/analyst");
  useEffect(() => { setDrawer(false); window.scrollTo(0, 0); }, [pathname]);
  const { open } = useCommander();
  const link = (to: string, label: string, Icon: LucideIcon | null, extra?: ReactNode) => <NavLink key={to || "home"} to={`${w.base}${to && `/${to}`}`} end={!to} title={slim && !drawer ? label : undefined} className={({ isActive }) => cx("nx-nav", isActive && "nx-active", !Icon && "ps-10 text-sm")}>{Icon && <Icon size={19} aria-hidden className="shrink-0" />}<span className={cx("truncate", slim && !drawer && Icon && "lg:sr-only")}>{label}</span>{extra}</NavLink>;
  return (
    <div className="nx min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-300" style={{ gridTemplateColumns: slim ? "72px minmax(0,1fr)" : "236px minmax(0,1fr)" }}>
      <a href="#main" className="sr-only z-50 rounded-md bg-brand px-4 py-2 text-onbrand focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t("common.skip")}</a>
      {drawer && <div className="fixed inset-0 z-30 bg-navy/70 lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}
      <aside id="sidebar" className={cx("no-print nx-side fixed inset-y-0 start-0 z-40 flex w-[264px] flex-col lg:sticky lg:top-0 lg:h-dvh lg:w-auto", !drawer && "max-lg:hidden")}>
        <div className="flex h-16 items-center justify-between ps-5 pe-3"><Link to="/" aria-label="NEXO">{slim && !drawer ? <Logo className="lg:w-[18px] lg:overflow-hidden" /> : <Logo />}</Link><IconButton label={t("common.close")} icon={X} className="lg:hidden" onClick={() => setDrawer(false)} /></div>
        {switcher && (!slim || drawer) && <div className="px-3 pb-2">{switcher}</div>}
        <nav aria-label={t("common.menu")} className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {MAIN.map(([to, k, I]) => link(to, t(`nx.nav.${k}`), I, k === "decisions" && open.length > 0 && !(slim && !drawer) && <span className="ms-auto text-[13px] text-warn tabular-nums">{open.length}</span>))}
          {(!slim || drawer) && <details className="group pt-3" open={MORE.some((m) => pathname.endsWith(`/${m}`)) || undefined}><summary className="flex min-h-9 list-none items-center gap-2 px-3 text-sm text-soft hover:text-ink [&::-webkit-details-marker]:hidden">{t("nx.nav.more")}<ChevronDown size={15} aria-hidden className="ms-auto transition-transform group-open:rotate-180" /></summary>{MORE.map((m) => link(m, t(`nav.${m}`), null))}</details>}
        </nav>
        <div className="space-y-0.5 border-t border-line px-3 py-3">
          {link("help", t("nav.help"), CircleHelp)}
          {profile?.platform_role === "admin" && w.store.mode === "live" && <NavLink to="/admin" className="nx-nav" title={t("nav.admin")}><ShieldCheck size={19} aria-hidden className="shrink-0" /><span className={slim && !drawer ? "lg:sr-only" : ""}>{t("nav.admin")}</span></NavLink>}
          {w.store.mode === "live" && <button type="button" className="nx-nav w-full" title={t("nav.logout")} onClick={() => void supabase!.auth.signOut().then(() => nav("/login"))}><LogOut size={19} aria-hidden className="shrink-0 rtl:-scale-x-100" /><span className={slim && !drawer ? "lg:sr-only" : ""}>{t("nav.logout")}</span></button>}
          <button type="button" className="nx-nav w-full max-lg:hidden" title={t(slim ? "nx.expand" : "nx.collapse")} onClick={() => { localStorage.setItem(KEY, slim ? "wide" : "slim"); setSlim(!slim); }}>{slim ? <PanelLeftOpen size={19} aria-hidden className="shrink-0 rtl:-scale-x-100" /> : <PanelLeftClose size={19} aria-hidden className="shrink-0 rtl:-scale-x-100" />}<span className={slim ? "sr-only" : ""}>{t(slim ? "nx.expand" : "nx.collapse")}</span></button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="no-print nx-top sticky top-0 z-20 flex h-16 items-center gap-3 px-4 lg:px-6">
          <IconButton label={t("common.menu")} icon={Menu} className="lg:hidden" aria-expanded={drawer} aria-controls="sidebar" onClick={() => setDrawer(true)} />
          <div className="min-w-0 leading-tight"><p className="truncate font-semibold">{w.ds.business.name}</p><SystemStatus /></div>
          {!home && !analyst && <div className="mx-auto hidden w-full max-w-md xl:block"><CommandInput onSent={() => nav(`${w.base}/analyst`)} /></div>}
          <div className="ms-auto flex shrink-0 items-center gap-1"><Clock /><TourButton /><Notifications /><span className="max-sm:hidden"><LanguageSelect /></span><ThemeToggle /><Link to={`${w.base}/settings/profile`} title={t("set.profile")} aria-label={t("set.profile")} className="grid size-9 place-items-center rounded-full border border-line2 text-sm font-semibold hover:border-accent">{(profile?.full_name || w.ds.business.name).trim().slice(0, 1).toLocaleUpperCase()}</Link></div>
        </header>
        {w.resetDemo && <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-1.5 text-[13px] text-soft lg:px-6"><p className="min-w-0 flex-1 max-sm:basis-full">{t("demo.banner")} ({t("demo.asOf", { date: w.fmt.date(w.today) })})</p><button type="button" className="link" onClick={() => void attempt(w.resetDemo!, t("set.demoResetDone"))}>{t("demo.reset")}</button><Link to="/signup" className="link">{t("demo.start")}</Link><span className="sm:hidden"><LanguageSelect /></span></div>}
        <main id="main" key={pathname} className={cx("mx-auto w-full flex-1 animate-[nxpage_0.32s_ease-out] px-4 lg:px-6", home ? "flex max-w-[1800px] flex-col py-4" : "max-w-[1360px] py-6")}><StatusNotices /><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      </div>
    </div>
  );
}
