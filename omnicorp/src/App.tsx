import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Demo, Loading, Problem } from "./components/ui.tsx";
import { AppProvider, useApp, useRows } from "./lib/app.tsx";
import { ThemeButton, useTheme } from "./lib/theme.tsx";
import { NexusHome } from "./nexus/Home.tsx";
import { NexusShell } from "./nexus/Shell.tsx";
import { configured, get, supabase } from "./lib/supabase.ts";
import type { AiConfigRow, CompanyRow, Config, Role } from "./lib/types.ts";
import { Auth, NewPassword } from "./pages/Auth.tsx";
import { CommandCenter, CommandDetail } from "./pages/Commands.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
import { Overview } from "./pages/Overview.tsx";
const Departments = lazy(() => import("./pages/Departments.tsx")), Department = lazy(() => import("./pages/Department.tsx")), Tasks = lazy(() => import("./pages/Tasks.tsx")), Projects = lazy(() => import("./pages/Projects.tsx"));
const CompanyMap = lazy(() => import("./nexus/CompanyMap.tsx")), DecisionCenter = lazy(() => import("./nexus/DecisionCenter.tsx")), Intelligence = lazy(() => import("./nexus/Intelligence.tsx")), Assistant = lazy(() => import("./nexus/Assistant.tsx"));
const Knowledge = lazy(() => import("./pages/Knowledge.tsx")), Reports = lazy(() => import("./pages/Reports.tsx")), ReportPage = lazy(() => import("./pages/ReportPage.tsx")), Approvals = lazy(() => import("./pages/Approvals.tsx"));
const Activity = lazy(() => import("./pages/Activity.tsx")), AiSettings = lazy(() => import("./pages/AiSettings.tsx")), CompanySettings = lazy(() => import("./pages/CompanySettings.tsx"));

export function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined), [recovery, setRecovery] = useState(false), q = useQueryClient();
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === "PASSWORD_RECOVERY") setRecovery(true); if (e === "SIGNED_OUT") q.clear(); });
    return () => data.subscription.unsubscribe();
  }, [q]);
  if (!configured) return <div className="mx-auto max-w-xl p-10"><h1 className="text-xl font-semibold">Connect the database first</h1><p className="mt-2">Copy <code>.env.example</code> to <code>.env.local</code>, fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then start the app again. The steps are in README.md.</p></div>;
  if (session === undefined) return <div className="p-10"><Loading what="your account" /></div>;
  if (!session) return <Auth />;
  if (recovery) return <NewPassword done={() => setRecovery(false)} />;
  return <Companies session={session} />;
}

function Companies({ session }: { session: Session }) {
  const { dark } = useTheme(), uid = session.user.id, [chosen, choose] = useState(() => localStorage.getItem("omnicorp.company"));
  const q = useQuery({ queryKey: ["me", uid], queryFn: async () => {
    const [members, me] = await Promise.all([get<{ role: Role; department_ids: number[] | null; companies: CompanyRow }[]>(supabase.from("company_members").select("role, department_ids, companies(*)").eq("user_id", uid)), get<{ full_name: string; email: string }>(supabase.from("users").select("full_name, email").eq("id", uid).single())]);
    return { members, me };
  } });
  const open = (id: string) => { localStorage.setItem("omnicorp.company", id); choose(id); };
  const location = useLocation(), current = q.data?.members.find((m) => m.companies.id === chosen) ?? q.data?.members[0], id = current?.companies.id;
  const settings = useQuery({ queryKey: [id, "settings"], enabled: !!id, queryFn: async () => { const [configs, ai] = await Promise.all([get<Config[]>(supabase.from("department_configs").select("*").eq("company_id", id!)), get<AiConfigRow>(supabase.from("ai_model_configs").select("*").eq("company_id", id!).single())]); return { configs, ai }; } });
  const value = useMemo(() => current && settings.data && { user: { id: uid, email: q.data!.me.email, name: q.data!.me.full_name }, company: current.companies, companies: q.data!.members.map((m) => m.companies), role: current.role, departments: ["owner", "admin"].includes(current.role) ? null : current.department_ids, switchCompany: open, ...settings.data }, [current, settings.data, q.data, uid]);
  const error = q.error ?? settings.error;
  if (error) return <div className="mx-auto max-w-xl p-10"><Problem error={error} retry={() => { void q.refetch(); void settings.refetch(); }} /></div>;
  if (!q.data) return <div className="p-10"><Loading what="your companies" /></div>;
  if (!current || location.pathname === "/new-company") return <Onboarding hasCompany={!!current} onOpen={async (c) => { open(c); await q.refetch(); }} />;
  if (!value) return <div className="p-10"><Loading what="the company" /></div>;
  return <AppProvider value={value} key={id}><Routes><Route element={dark ? <NexusShell /> : <Shell />}>
    <Route index element={dark ? <NexusHome /> : <Overview />} /><Route path="assistant" element={dark ? <Assistant /> : <Navigate to="/command" replace />} /><Route path="analytics" element={dark ? <Intelligence /> : <Navigate to="/" replace />} /><Route path="command" element={<CommandCenter />} /><Route path="commands/:id" element={<CommandDetail />} /><Route path="departments" element={dark ? <CompanyMap /> : <Departments />} /><Route path="departments/:slug" element={<Department />} />
    <Route path="tasks" element={<Tasks />} /><Route path="tasks/:id" element={<Tasks />} /><Route path="projects" element={<Projects />} /><Route path="projects/:id" element={<Projects />} /><Route path="knowledge" element={<Knowledge />} /><Route path="reports" element={<Reports />} /><Route path="reports/:id" element={<ReportPage />} />
    <Route path="approvals" element={dark ? <DecisionCenter /> : <Approvals />} /><Route path="activity" element={<Activity />} /><Route path="ai" element={<AiSettings />} /><Route path="settings" element={<CompanySettings />} /><Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></AppProvider>;
}

const NAV = [["/", "Overview"], ["/command", "Command center"], ["/departments", "Departments"], ["/tasks", "Tasks"], ["/projects", "Projects"], ["/knowledge", "Company knowledge"], ["/reports", "Reports"], ["/approvals", "Approvals"], ["/activity", "Activity logs"], ["/ai", "AI settings"], ["/settings", "Company settings"]];
function Shell() {
  const { company, companies, switchCompany, user, role } = useApp(), [open, setOpen] = useState(false), loc = useLocation();
  const pending = useRows<{ id: string }[]>(["approvals", "count"], (c) => supabase.from("approvals").select("id").eq("company_id", c).eq("status", "pending"), { every: 15000 });
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  return <div className="lg:flex">
    <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
    <div className="dark-area sticky top-0 z-30 bg-navy text-white lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto">
      <div className="flex items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2.5 text-[1.05rem] font-semibold"><img src="./icon.svg" alt="" className="size-7 rounded-md ring-1 ring-navy-3" />OmniCorp AI</Link><button type="button" className="rounded-md border border-navy-3 px-3 py-1.5 text-sm lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button></div>
      <div className={`${open ? "block max-h-[calc(100vh-4rem)] overflow-y-auto" : "hidden"} px-3 pb-5 lg:flex lg:min-h-[calc(100vh-4rem)] lg:flex-col`}>
        <label className="mb-4 block px-2"><span className="sr-only">Company</span><select className="w-full rounded-md border border-navy-3 bg-navy-2 px-2.5 py-2 text-white" value={company.id} onChange={(e) => e.target.value === "+" ? (window.location.hash = "#/new-company") : switchCompany(e.target.value)}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="+">Add a company…</option></select></label>
        <nav aria-label="Main"><ul className="space-y-0.5">{NAV.map(([to, label]) => <li key={to}><NavLink to={to} end={to === "/"} className={({ isActive }) => `flex items-center justify-between rounded-md px-3 py-2 ${isActive || (to === "/command" && loc.pathname.startsWith("/commands")) ? "bg-navy-2 font-medium text-white" : "text-mist hover:bg-navy-2/60 hover:text-white"}`}>{label}{to === "/approvals" && !!pending.data?.length && <span className="rounded bg-amber-tint px-1.5 text-sm font-semibold text-amber" aria-label={`${pending.data.length} waiting`}>{pending.data.length}</span>}</NavLink></li>)}</ul></nav>
        <div className="mt-6 border-t border-navy-2 px-3 pt-4 text-sm text-mist lg:mt-auto"><p className="truncate text-white">{user.name || user.email}</p><p>{role[0].toUpperCase() + role.slice(1)}</p><ThemeButton className="mt-2 block underline hover:text-white" /><button type="button" className="mt-2 underline hover:text-white" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
      </div>
    </div>
    <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">{company.is_demo && <div className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm sm:px-8"><Demo /><span className="text-soft">NOVATECH does not exist. Every figure here is invented.</span></div>}<Suspense fallback={<div className="p-8"><Loading what="the page" /></div>}><Outlet /></Suspense></main>
  </div>;
}
