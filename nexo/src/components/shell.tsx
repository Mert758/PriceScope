import { BarChart3, Boxes, CircleHelp, FileText, FlaskConical, LayoutDashboard, Lightbulb, LogOut, Menu, MessageSquareText, Receipt, Settings, ShieldCheck, ShoppingCart, Upload, Users, Wallet, X, type LucideIcon } from "lucide-react";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { recommend } from "@engine";
import { IS_MOBILE_APP } from "@/lib/app";
import { db, supabase, useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { LanguageSelect, ThemeToggle } from "./controls";
import { TourButton } from "./tour";
import { Button, ButtonLink, IconButton, Loading, Logo, Notice, cx, useFeedback } from "./ui";

const NAV: [string, [string, string, LucideIcon][]][] = [
  ["", [["", "dashboard", LayoutDashboard], ["analyst", "analyst", MessageSquareText], ["recommendations", "recommendations", Lightbulb]]],
  ["analyse", [["financials", "financials", BarChart3], ["products", "products", Boxes], ["customers", "customers", Users], ["cashflow", "cashflow", Wallet], ["reports", "reports", FileText]]],
  ["records", [["sales", "sales", ShoppingCart], ["expenses", "expenses", Receipt], ["import", "import", Upload]]],
];

export function AppShell({ switcher }: { switcher?: ReactNode }) {
  const { t } = useTranslation(), w = useWorkspace(), { profile } = useSession(), { attempt } = useFeedback(), nav = useNavigate(), { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  const count = useMemo(() => recommend(w.ledger, w.today).filter((r) => !w.decisions[r.id]).length, [w.ledger, w.today, w.decisions]);
  const item = (to: string, key: string, Icon: LucideIcon, extra?: ReactNode) => (
    <NavLink key={key} to={`${w.base}${to && `/${to}`}`} end={!to} className={({ isActive }) => cx("flex min-h-9 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors", isActive ? "bg-tint font-medium text-link" : "text-soft hover:bg-sunken hover:text-ink")}>
      <Icon size={18} aria-hidden />{t(`nav.${key}`)}{extra}
    </NavLink>
  );
  return (
    <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-onbrand focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t("common.skip")}</a>
      {open && <div className="fixed inset-0 z-30 bg-navy/50 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside id="sidebar" className={cx("no-print fixed inset-y-0 start-0 z-40 flex w-[264px] flex-col border-e border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:w-auto", !open && "max-lg:hidden")}>
        <div className="flex h-14 items-center justify-between ps-6 pe-3"><NavLink to="/" aria-label="NEXO"><Logo /></NavLink><IconButton label={t("common.close")} icon={X} className="lg:hidden" onClick={() => setOpen(false)} /></div>
        <div className="px-3 pb-2">{switcher ?? <p className="truncate rounded-lg bg-sunken px-3 py-2 text-sm font-medium">{w.ds.business.name}</p>}</div>
        <nav aria-label={t("common.menu")} className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
          {NAV.map(([group, items]) => (
            <div key={group} className="space-y-0.5">{group && <p className="px-3 pb-1 text-[13px] text-muted">{t(`nav.${group}`)}</p>}
              {items.map(([to, key, Icon]) => item(to, key, Icon, key === "recommendations" && count > 0 && <span className="ms-auto rounded-md bg-sunken px-1.5 text-[13px] font-medium text-soft tabular-nums">{count}</span>))}
            </div>
          ))}
        </nav>
        <div className="space-y-0.5 border-t border-line px-3 py-3">
          {item("settings", "settings", Settings)}{item("help", "help", CircleHelp)}
          {profile?.platform_role === "admin" && w.store.mode === "live" && <NavLink to="/admin" className="flex min-h-9 items-center gap-3 rounded-lg px-3 text-[15px] text-soft hover:bg-sunken"><ShieldCheck size={18} aria-hidden />{t("nav.admin")}</NavLink>}
          {w.store.mode === "live" && <button type="button" className="flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-[15px] text-soft hover:bg-sunken hover:text-ink" onClick={() => void supabase!.auth.signOut().then(() => nav("/login"))}><LogOut size={18} aria-hidden className="rtl:-scale-x-100" />{t("nav.logout")}</button>}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-bg px-4 lg:px-8">
          <IconButton label={t("common.menu")} icon={Menu} className="lg:hidden" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(true)} />
          <span className="lg:hidden"><Logo /></span>
          <div className="ms-auto flex items-center gap-1"><TourButton /><LanguageSelect /><ThemeToggle /></div>
        </header>
        {w.resetDemo && (
          <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-navy px-4 py-2 text-sm text-white lg:px-8">
            <FlaskConical size={16} aria-hidden className="max-sm:hidden" /><p className="min-w-0 flex-1 max-sm:basis-full">{t("demo.banner")} <span className="opacity-75">({t("demo.asOf", { date: w.fmt.date(w.today) })})</span></p>
            <button type="button" className="underline underline-offset-2" onClick={() => void attempt(w.resetDemo!, t("set.demoResetDone"))}>{t("demo.reset")}</button><NavLink to="/signup" className="font-medium underline underline-offset-2">{t("demo.start")}</NavLink>
          </div>
        )}
        <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 lg:px-8"><StatusNotices /><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      </div>
    </div>
  );
}

export function StatusNotices() {
  const { t, i18n } = useTranslation(), w = useWorkspace();
  const [news, setNews] = useState<{ id: string; title: string; body: string; level: string }[]>([]);
  const [hidden, hide] = useState<string[]>(() => JSON.parse(localStorage.getItem("nexo.news") ?? "[]"));
  useEffect(() => { if (w.store.mode === "live") void db().from("announcements").select("id, title, body, level").eq("active", true).order("created_at", { ascending: false }).limit(3).then(({ data }) => setNews(data ?? [])); }, [w.store]);
  const s = w.subscription, plans = !IS_MOBILE_APP && <ButtonLink to={`${w.base}/settings/billing`} size="sm">{t("bill.see")}</ButtonLink>;
  return (
    <div className="no-print space-y-3 not-empty:mb-5">
      {news.filter((n) => !hidden.includes(n.id)).map((n) => <Notice key={n.id} tone={n.level === "warning" ? "warn" : "info"} action={<Button size="sm" kind="ghost" onClick={() => { const x = [...hidden, n.id].slice(-50); hide(x); localStorage.setItem("nexo.news", JSON.stringify(x)); }}>{t("common.close")}</Button>}><strong className="font-semibold">{n.title}</strong> {n.body}</Notice>)}
      {s && !w.active && <Notice tone="warn" action={plans}>{t(s.suspended ? "more.suspended" : IS_MOBILE_APP ? "app.ended" : s.status === "trialing" ? "bill.expired" : "bill.canceled")}</Notice>}
      {s?.status === "past_due" && w.active && <Notice tone="bad" action={plans}>{t(IS_MOBILE_APP ? "app.ended" : "bill.pastDue")}</Notice>}
      {s?.status === "trialing" && w.active && s.trial_ends_at && Date.parse(s.trial_ends_at) - Date.now() < 5 * 864e5 && <Notice action={plans}>{t("bill.trialUntil", { date: new Date(s.trial_ends_at).toLocaleDateString(i18n.language) })}</Notice>}
    </div>
  );
}
