import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge, PageHead, SearchBox, Tabs, cx, type Tone } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "@/nexus/commander";
import { AiCore } from "@/nexus/core";
import { DEPARTMENTS, dept, type DeptId, type Reading } from "@/nexus/departments";
import { DEPT_ICON } from "@/nexus/icons";
import { OfficeFloor } from "@/nexus/office-floor";
import { Facts } from "@/nexus/parts";

export const STATUS: Record<Reading["status"], Tone> = { attention: "warn", active: "good", standby: "neutral" };
// Two orbits around the core. Neighbours that exchange figures sit close to each other.
const INNER: DeptId[] = ["ceo", "finance", "bi", "strategy", "operations", "product", "sales", "marketing"];
const OUTER: DeptId[] = ["hr", "pm", "data", "it", "security", "legal", "research", "procurement", "logistics", "quality", "support", "pr", "social"];
const place = (list: DeptId[], rx: number, ry: number, turn: number) => list.map((id, i): [DeptId, { x: number; y: number }] => { const a = ((i / list.length) * 360 + turn) * (Math.PI / 180); return [id, { x: 50 + Math.cos(a) * rx, y: 50 + Math.sin(a) * ry }]; });
const AT = Object.fromEntries([...place(INNER, 25, 29, -90), ...place(OUTER, 43, 45, -75)]) as Record<DeptId, { x: number; y: number }>;

const VIEW = "nexo.departments";
export default function Departments() {
  const { t } = useTranslation(), { base } = useWorkspace(), { readings, busy, run } = useCommander(), [q, setQ] = useState(""), [focus, setFocus] = useState<DeptId | null>(null), [view, setView] = useState<"office" | "map">(localStorage.getItem(VIEW) === "map" ? "map" : "office");
  const find = q.trim().toLocaleLowerCase(), match = (id: DeptId) => !find || `${t(`nx.dept.${id}`)} ${t(`nx.about.${id}`)}`.toLocaleLowerCase().includes(find), of = (id: DeptId) => readings.find((r) => r.id === id);
  const near = (id: DeptId) => !!focus && (focus === id || dept(focus)!.links.includes(id) || dept(id)!.links.includes(focus)), running = busy ? run?.depts.filter((d) => d.state !== "waiting").map((d) => d.id) ?? [] : [], seen = focus && of(focus);
  const shown = DEPARTMENTS.filter((d) => match(d.id));
  return (
    <>
      <PageHead title={t("nx.nav.departments")} sub={t(view === "map" ? "nx.mapNote" : "nx.office.sub")}><Tabs label={t("nx.office.view")} value={view} onChange={(v) => { localStorage.setItem(VIEW, v); setView(v); }} options={[["office", t("nx.office.floor")], ["map", t("nx.office.map")]]} /><SearchBox value={q} onChange={setQ} label={t("nx.searchDept")} /></PageHead>
      {view === "office" ? <div className="mb-5"><OfficeFloor base={base} readings={readings} running={running} match={match} /></div> : <div className="hidden grid-cols-1 gap-5 lg:grid xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="relative aspect-[16/11] w-full xl:min-h-[560px]" onPointerLeave={() => setFocus(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
            {DEPARTMENTS.map((d) => { const a = AT[d.id], on = focus === d.id || running.includes(d.id); return <line key={d.id} x1="50" y1="50" x2={a.x} y2={a.y} vectorEffect="non-scaling-stroke" className={cx("nx-link", on && "nx-flow")} strokeOpacity={on ? 0.9 : of(d.id)?.status === "standby" ? 0.08 : 0.2} />; })}
            {DEPARTMENTS.flatMap((d) => d.links.map((l) => <line key={`${d.id}-${l}`} x1={AT[d.id].x} y1={AT[d.id].y} x2={AT[l].x} y2={AT[l].y} vectorEffect="non-scaling-stroke" className="nx-link nx-side-link" strokeOpacity={focus === d.id || focus === l ? 0.85 : 0.1} />))}
          </svg>
          <div className="absolute top-1/2 left-1/2 w-[27%] -translate-x-1/2 -translate-y-1/2"><AiCore processing={busy} readings={readings} running={running} label={t("nx.core")} /></div>
          <ul>{DEPARTMENTS.map((d) => { const I = DEPT_ICON[d.id], a = AT[d.id], r = of(d.id); return (
            <li key={d.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${a.x}%`, top: `${a.y}%` }}>
              <Link to={`${base}/departments/${d.id}`} onPointerEnter={() => setFocus(d.id)} onFocus={() => setFocus(d.id)} className={cx("nx-node group", r && `nx-is-${r.status}`, (near(d.id) || running.includes(d.id)) && "nx-on", (!match(d.id) || (focus && !near(d.id))) && "opacity-35")}>
                <span className="nx-orb"><I size={20} aria-hidden /></span><span className="mt-1.5 max-w-28 text-center text-[13px] leading-tight">{t(`nx.dept.${d.id}`)}</span><span className="sr-only">{r && t(`nx.state.${r.status}`)}</span>
              </Link></li>); })}</ul>
        </div>
        <aside className="panel self-center p-5 max-xl:hidden" aria-live="polite">{seen ? <div key={focus} className="animate-[nxin_0.25s_ease-out]"><h2 className="text-lg">{t(`nx.dept.${focus}`)}</h2><p className="mt-1 mb-3 text-sm text-soft">{t(`nx.about.${focus}`)}</p><Badge tone={STATUS[seen.status]}>{t(`nx.state.${seen.status}`)}</Badge>{seen.facts.length > 0 ? <div className="mt-4"><Facts facts={seen.facts} /></div> : <p className="mt-4 text-sm text-muted">{t(dept(focus)!.read ? "ans.no_data" : `nx.missing.${focus}`)}</p>}</div>
          : <><h2 className="text-lg">{t("nx.legend")}</h2><ul className="mt-3 space-y-3 text-sm">{(["attention", "active", "standby"] as const).map((s) => <li key={s}><Badge tone={STATUS[s]}>{t(`nx.state.${s}`)}</Badge> <span className="tabular-nums">{readings.filter((r) => r.status === s).length}</span><p className="mt-1 text-soft">{t(`nx.stateNote.${s}`)}</p></li>)}</ul></>}</aside>
      </div>}
      <ul className={cx("grid gap-3 sm:grid-cols-2", view === "map" ? "lg:hidden" : "lg:grid-cols-3")}>{shown.map((d) => { const I = DEPT_ICON[d.id], r = of(d.id); return <li key={d.id}><Link to={`${base}/departments/${d.id}`} className="panel flex items-center gap-3 p-4"><I size={20} aria-hidden className={cx("shrink-0", r?.status === "attention" ? "text-warn" : r?.status === "active" ? "text-accent" : "text-muted")} /><span className="min-w-0 flex-1"><span className="block font-medium">{t(`nx.dept.${d.id}`)}</span><span className="line-clamp-1 text-sm text-muted">{t(`nx.about.${d.id}`)}</span></span>{r && <Badge tone={STATUS[r.status]}>{t(`nx.state.${r.status}`)}</Badge>}</Link></li>; })}</ul>
      {!shown.length && <p className="py-8 text-center text-muted">{t("nx.noDept")}</p>}
    </>
  );
}
