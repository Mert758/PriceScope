import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router";
import { DepartmentAccounts, VoiceStudio } from "@/components/connections";
import { SocialAccounts, SocialComposer, SocialPosts, SocialProvider } from "@/components/social";
import { Badge, ButtonLink, PageHead, Panel } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "@/nexus/commander";
import { dept, type DeptId } from "@/nexus/departments";
import { DEPT_ICON } from "@/nexus/icons";
import { ActivityStream, CommandInput, Execution, Facts, TaskForm, TaskRow } from "@/nexus/parts";
import { DecisionRow } from "./Decisions";
import { STATUS } from "./Departments";

/** One workspace for every department. What fills it depends on the records it can read. */
export default function Department() {
  const { t } = useTranslation(), { id = "" } = useParams(), { base, tasks } = useWorkspace(), { readings, run, ask, busy, open } = useCommander(), d = dept(id);
  if (!d) return <Navigate to={`${base}/departments`} replace />;
  const r = readings.find((x) => x.id === d.id), I = DEPT_ICON[d.id], mine = tasks.filter((k) => k.department === d.id), active = mine.filter((k) => k.status !== "done"), done = mine.filter((k) => k.status === "done"), findings = open.filter((x) => d.recs.includes(x.type));
  return (
    <>
      <PageHead title={t(`nx.dept.${d.id}`)} sub={t(`nx.about.${d.id}`)}>{r && <Badge tone={STATUS[r.status]}>{t(`nx.state.${r.status}`)}</Badge>}{d.page !== null && d.page !== "projects" && <ButtonLink kind="secondary" to={`${base}/${d.page}`}>{t("nx.report")}<ArrowUpRight size={16} aria-hidden className="rtl:-scale-x-100" /></ButtonLink>}</PageHead>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Panel title={<span className="flex items-center gap-2.5"><I size={19} aria-hidden className="text-accent" />{t("nx.overview")}</span>} note={d.read ? t("nx.lastMonth") : undefined}>{r?.facts.length ? <Facts wide facts={r.facts} /> : <p className="max-w-prose text-soft">{t(d.read ? "ans.no_data" : `nx.missing.${d.id}`)}</p>}</Panel>
          <Panel title={t("nx.talk", { dept: t(`nx.dept.${d.id}`) })}>
            <CommandInput dept={d.id as DeptId} />
            {d.intents.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{d.intents.map((k) => <li key={k}><button type="button" className="nx-chip" disabled={busy} onClick={() => void ask(t(`ai.q.${k}`), { dept: d.id })}>{t(`ai.q.${k}`)}</button></li>)}</ul>}
            {run && run.opened === undefined && run.depts.some((x) => x.id === d.id) && <div className="mt-5 border-t border-line pt-4"><p className="mb-3 font-medium">{run.question}</p><Execution run={run} /></div>}
          </Panel>
          {d.id === "social" && <SocialProvider><SocialAccounts /><SocialComposer /><SocialPosts /></SocialProvider>}
          <VoiceStudio dept={d.id} />
          <Panel title={`${t("nx.pending")} (${findings.length})`}>{findings.length ? <ul className="divide-y divide-line">{findings.map((x) => <DecisionRow key={x.id} rec={x} />)}</ul> : <p className="text-sm text-muted">{t("nx.nothingWaiting")}</p>}</Panel>
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title={`${t("nx.activeTasks")} (${active.length})`}><TaskForm department={d.id as DeptId} />{active.length > 0 ? <ul className="mt-3">{active.map((k) => <TaskRow key={k.id} task={k} />)}</ul> : <p className="mt-3 text-sm text-muted">{t("nx.noTasks")}</p>}</Panel>
            <Panel title={`${t("nx.doneTasks")} (${done.length})`}>{done.length ? <ul>{done.slice(0, 20).map((k) => <TaskRow key={k.id} task={k} />)}</ul> : <p className="text-sm text-muted">{t("nx.noDone")}</p>}</Panel>
          </div>
        </div>
        <div className="space-y-5"><DepartmentAccounts dept={d.id} /><Panel title={t("nx.activity")}><ActivityStream only={d.id} max={15} /></Panel><Panel title={t("nx.connected")}><ul className="flex flex-wrap gap-2">{d.links.map((l) => { const L = DEPT_ICON[l]; return <li key={l}><Link className="nx-chip" to={`${base}/departments/${l}`}><L size={15} aria-hidden />{t(`nx.dept.${l}`)}</Link></li>; })}</ul></Panel></div>
      </div>
    </>
  );
}
