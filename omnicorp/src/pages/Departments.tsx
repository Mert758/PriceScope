import { Link } from "react-router-dom";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { Page, Status } from "../components/ui.tsx";
import { supabase, useApp, useRows } from "../lib/app.tsx";
export default function Departments() {
  const { config, departments } = useApp(), q = useRows<{ department_id: number; status: string }[]>(["tasks", "by-department"], (c) => supabase.from("tasks").select("department_id, status").eq("company_id", c).order("created_at", { ascending: false }).limit(1000), { every: 10000 });
  return <Page title="Departments" intro="Each department keeps its own register, uses its own method and shares its findings with the others."><ul className="grid gap-x-12 md:grid-cols-2">{DEPARTMENTS.map((d) => {
    const mine = q.data?.filter((t) => t.department_id === d.id) ?? [], work = mine.filter((t) => ["analyzing", "in_progress", "under_review"].includes(t.status)).length, wait = mine.filter((t) => t.status === "needs_approval").length, no = departments && !departments.includes(d.id);
    return <li key={d.id} className="border-b border-line py-4"><div className="flex items-baseline justify-between gap-4">{no ? <span className="text-lg font-semibold text-soft">{d.name}</span> : <Link to={`/departments/${d.slug}`} className="text-lg font-semibold hover:text-blue">{d.name}</Link>}{no ? <span className="text-sm text-soft">No access</span> : <Status value={!config[d.id]?.enabled ? "off" : work ? "in_progress" : wait ? "needs_approval" : "ready"} />}</div><p className="mt-1 max-w-prose text-soft">{d.mission}</p></li>;
  })}</ul></Page>;
}
