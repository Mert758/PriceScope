import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { byId } from "@engine/departments/index.ts";
import { supabase, useRows } from "../lib/app.tsx";
import type { Task } from "../lib/types.ts";
import { Floor } from "../office/Floor.tsx";
import { startLang } from "../office/text.ts";
/** The same office, driven by the company's real tasks. */
export default function OfficePage() {
  const nav = useNavigate(), [lang] = useState(startLang), q = useRows<Pick<Task, "department_id">[]>(["tasks", "office"], (c) => supabase.from("tasks").select("department_id").eq("company_id", c).in("status", ["analyzing", "in_progress", "under_review"]), { every: 1500 }), on = [...new Set(q.data?.map((t) => byId[t.department_id].slug))];
  return <div className="px-2 py-5 sm:px-6"><h1 className="px-2 text-2xl font-semibold">Office floor</h1><p className="mt-1 px-2 text-soft" aria-live="polite">{q.error ? "The current work cannot be loaded." : on.length ? `${on.length} ${on.length === 1 ? "department is" : "departments are"} working on a command.` : "No command is running, so everybody does as they please."}</p><Floor working={on} lang={lang} onPerson={(s) => nav(`/departments/${s}`)} /></div>;
}
