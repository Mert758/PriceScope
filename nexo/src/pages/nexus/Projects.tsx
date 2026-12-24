import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Empty, PageHead, Panel, SearchBox } from "@/components/ui";
import type { Task } from "@/data/store";
import { useWorkspace } from "@/lib/workspace";
import { DEPT_IDS, type DeptId } from "@/nexus/departments";
import { TaskForm, TaskRow } from "@/nexus/parts";

export default function Projects() {
  const { t } = useTranslation(), { tasks } = useWorkspace(), [q, setQ] = useState(""), [d, setD] = useState<DeptId | "">("");
  const list = tasks.filter((k) => (!d || k.department === d) && k.title.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const by = (s: Task["status"]) => list.filter((k) => k.status === s).sort((a, b) => (s === "done" ? ((a.done_at ?? "") < (b.done_at ?? "") ? 1 : -1) : (a.due_on ?? "9") < (b.due_on ?? "9") ? -1 : 1));
  return (
    <>
      <PageHead title={t("nx.nav.projects")} sub={t("nx.projectsNote")} />
      <div className="space-y-5">
        <Panel><TaskForm /></Panel>
        {!tasks.length ? <div className="panel"><Empty title={t("nx.noTasks")}>{t("nx.noTasksBody")}</Empty></div> : <>
          <div className="flex flex-wrap gap-3"><SearchBox value={q} onChange={setQ} label={t("nx.searchTask")} /><select className="field w-auto" aria-label={t("nx.filter")} value={d} onChange={(e) => setD(e.target.value as DeptId)}><option value="">{t("nx.allDepts")}</option>{DEPT_IDS.map((x) => <option key={x} value={x}>{t(`nx.dept.${x}`)}</option>)}</select></div>
          <div className="grid items-start gap-5 lg:grid-cols-3">{(["open", "doing", "done"] as const).map((s) => <Panel key={s} title={`${t(`nx.task.${s}`)} (${by(s).length})`}>{by(s).length ? <ul>{by(s).slice(0, 100).map((k) => <TaskRow key={k.id} task={k} showDept />)}</ul> : <p className="text-sm text-muted">{t("adm.nothing")}</p>}</Panel>)}</div></>}
      </div>
    </>
  );
}
