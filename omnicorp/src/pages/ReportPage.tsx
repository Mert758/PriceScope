import { Link, useParams } from "react-router-dom";
import { Export, ReportView } from "../components/ReportView.tsx";
import { Empty, Load, Page } from "../components/ui.tsx";
import { supabase, useRows } from "../lib/app.tsx";
import type { Report } from "../lib/types.ts";
export default function ReportPage() {
  const { id = "" } = useParams(), q = useRows<Report | null>(["report", id], () => supabase.from("company_reports").select("*").eq("id", id).maybeSingle());
  return <div><div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8"><Link className="link text-sm" to="/reports">All reports</Link></div><Load q={q} what="the report">{(r) => r ? <Page title={r.title} actions={<>{r.command_id && <Link className="link self-center" to={`/commands/${r.command_id}`}>Open the command</Link>}<Export title={r.title} content={r.content} /></>}><ReportView c={r.content} /></Page> : <Page title="Report"><Empty title="Report not found" /></Page>}</Load></div>;
}
