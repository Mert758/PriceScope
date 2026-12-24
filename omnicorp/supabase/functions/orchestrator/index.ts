import { DEMO_COMMAND, DEMO_COMPANY, DEMO_DOCUMENTS, DEMO_PARAMS, demoRecords } from "../_shared/engine/demo.ts";
import { checkInputs, jobById, type JobRequest } from "../_shared/engine/jobs.ts";
import { byId, bySlug } from "../_shared/engine/departments/index.ts";
import { MARKETS, parseParams } from "../_shared/engine/parse.ts";
import { REPORT_TYPES, type ReportType } from "../_shared/engine/report.ts";
import { showFigure } from "../_shared/engine/run.ts";
import { isDay } from "../_shared/engine/util.ts";
import type { Params } from "../_shared/engine/types.ts";
import { removeDocument, store } from "../_shared/documents.ts";
import { blocked, type Caller, db, log, member, ok, seesDepartment, serve, UserError, uuid } from "../_shared/server.ts";
import { advance, requeue, submit, writeReport } from "../_shared/workflow.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

/** Works in the background after the reply. If time runs out, hands over to a fresh call of this function. */
function work(command: string) {
  EdgeRuntime.waitUntil(advance(command).then(async ({ again }) => {
    if (again) await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/orchestrator`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "run", command_id: command }) });
  }).catch((e) => console.error("advance", command, e)));
}

const PRIORITY = ["low", "normal", "high", "urgent"], MODES = ["auto", "review", "plan_only"];
const date = (v: unknown) => { if (v === undefined || v === null || v === "") return null; if (typeof v !== "string" || !isDay(v)) throw new UserError("The date is not valid."); return v; };
const text = (v: unknown, min: number, max: number, what: string) => { const s = typeof v === "string" ? v.trim() : ""; if (s.length < min || s.length > max) throw new UserError(`${what} must have ${min} to ${max} characters.`); return s; };

function cleanParams(v: any): Params {
  const p: Params = {};
  for (const k of ["budget", "unit_price", "unit_cost", "monthly_units", "timeline_months"] as const) {
    if (v?.[k] === undefined || v[k] === null || v[k] === "") continue;
    const n = Number(v[k]);
    if (!Number.isFinite(n) || n <= 0 || n > 1e13) throw new UserError(`${k.replace(/_/g, " ")} must be a number above 0.`);
    p[k] = k === "timeline_months" ? Math.max(1, Math.min(120, Math.round(n))) : n;
  }
  if (Array.isArray(v?.markets)) { const m = v.markets.filter((x: unknown) => MARKETS.some((k) => k.name === x)); if (m.length) p.markets = m; }
  if (typeof v?.product === "string" && v.product.trim()) p.product = v.product.trim().slice(0, 80);
  return p;
}
/** A concrete job: only known jobs, only their own fields, only valid values. */
function cleanJob(v: any): JobRequest | undefined {
  if (v === undefined || v === null) return undefined;
  const j = jobById(String(v.id)), lang = v.lang === "tr" ? "tr" : "en"; if (!j) throw new UserError("Unknown job.");
  const inputs = Object.fromEntries(j.inputs.map((f) => [f.key, String(v.inputs?.[f.key] ?? "").slice(0, f.type === "lines" ? 4000 : 500)])), bad = Object.values(checkInputs(j, inputs, lang));
  if (bad.length) throw new UserError(bad[0]);
  return { id: j.id, lang, inputs };
}
async function commandFor(caller: Caller, id: unknown, need: "write" | "manage" = "write", shared = false) {
  const { data } = await db.from("commands").select("*").eq("id", uuid(id)).maybeSingle();
  if (!data) throw new UserError("Command not found.", 404);
  const me = await member(caller, data.company_id, need);
  if (!caller.internal && me.role === "member" && data.created_by !== caller.id && !shared) throw new UserError("Only the person who sent this command, or a manager, can change it.", 403);
  return { command: data, me };
}
async function taskFor(caller: Caller, id: unknown) {
  const { data } = await db.from("tasks").select("*, commands(*)").eq("id", uuid(id)).maybeSingle();
  if (!data) throw new UserError("Task not found.", 404);
  const me = await member(caller, data.company_id, "write");
  if (!seesDepartment(me, data.department_id)) throw new UserError("Task not found.", 404);
  return { task: data, command: data.commands, me };
}
const EDITABLE = ["pending", "waiting", "needs_approval", "failed"];
const tid = (t: any) => `T-${t.number}`;

const actions: Record<string, (b: any, c: Caller) => Promise<unknown>> = {
  async submit(b, c) {
    const company_id = uuid(b.company_id), me = await member(c, company_id, "write");
    if (await blocked(company_id, true) === "limit") throw new UserError("This month's commands are used up. A larger plan includes more.", 402);
    const hour = new Date(Date.now() - 36e5).toISOString();
    const { count } = await db.from("commands").select("id", { count: "exact", head: true }).eq("company_id", company_id).gte("created_at", hour);
    if ((count ?? 0) >= 60) throw new UserError("This company sent 60 commands in the last hour. Wait a little.", 429);
    const job = cleanJob(b.job), only = job ? [jobById(job.id)!.slug] : Array.isArray(b.departments) ? b.departments.filter((s: string) => bySlug[s]) : undefined;
    const r = await submit({
      company_id, user_id: c.id, text: job ? jobById(job.id)!.label[job.lang === "tr" ? 1 : 0] : text(b.text, 3, 4000, "The command"), priority: PRIORITY.includes(b.priority) ? b.priority : undefined, deadline: date(b.deadline), mode: MODES.includes(b.mode) ? b.mode : "auto",
      project_id: b.project_id ? uuid(b.project_id) : null, document_ids: (Array.isArray(b.document_ids) ? b.document_ids : []).slice(0, 20).map(uuid), params: { ...cleanParams(b.params), ...(job ? { job } : {}) }, only, allowed: me.department_ids,
    });
    work(r.command_id);
    return r;
  },
  async run(b, c) { const { command } = await commandFor(c, b.command_id, "write", true); if (command.status === "running") work(command.id); },
  async start(b, c) {
    const { command } = await commandFor(c, b.command_id);
    if (command.status !== "planned") throw new UserError("This plan was already started.", 409);
    ok(await db.from("commands").update({ status: "running" }).eq("id", command.id).select("id"));
    await log(command.company_id, c.id, "started", "command", command.id, `Started the plan: ${command.text.slice(0, 160)}`);
    work(command.id);
  },
  async cancel_command(b, c) {
    const { command } = await commandFor(c, b.command_id);
    if (!["planned", "running"].includes(command.status)) throw new UserError("This command has already ended.", 409);
    await db.from("commands").update({ status: "cancelled", completed_at: new Date().toISOString() }).eq("id", command.id);
    await db.from("tasks").update({ status: "cancelled", lease_until: null }).eq("command_id", command.id).not("status", "in", "(completed,failed)");
    await db.from("approvals").delete().eq("command_id", command.id).eq("status", "pending");
    await log(command.company_id, c.id, "cancelled", "command", command.id, `Cancelled: ${command.text.slice(0, 160)}`);
  },
  /** New numbers change the results, so every department works again. Unchanged AI prompts come from the cache. */
  async answer(b, c) {
    const { command } = await commandFor(c, b.command_id), p = cleanParams(b.params);
    if (!Object.keys(p).length) throw new UserError("Fill in at least one answer.");
    if (command.status === "cancelled") throw new UserError("This command was cancelled.", 409);
    const params = { ...command.params, ...p };
    if (p.budget) delete params.foreign_budget;
    if (command.status !== "planned") await requeue(command, "all");
    ok(await db.from("commands").update({ params }).eq("id", command.id).select("id"));
    await log(command.company_id, c.id, "answered", "command", command.id, `Added ${Object.keys(p).map((k) => k.replace(/_/g, " ")).join(", ")}`);
    if (command.status !== "planned") work(command.id);
  },
  async decide_conflict(b, c) {
    const { data: x } = await db.from("conflicts").select("*").eq("id", uuid(b.conflict_id)).maybeSingle();
    if (!x) throw new UserError("Contradiction not found.", 404);
    const { command } = await commandFor(c, x.command_id, "manage"), value = Number(b.value);
    if (!Number.isFinite(value) || value <= 0) throw new UserError("Enter a number above 0.");
    const { data: co } = await db.from("companies").select("currency").eq("id", x.company_id).single();
    const resolution = `Decided by a person: ${showFigure(value, x.positions[0].unit, co!.currency)}.`;
    ok(await db.from("conflicts").update({ status: "resolved", resolution }).eq("id", x.id).select("id"));
    await requeue(command, "all");
    const params = x.figure === "marketing_budget" ? { ...command.params, decisions: { ...command.params.decisions, marketing_budget: value } } : { ...command.params, [x.figure]: value };
    ok(await db.from("commands").update({ params }).eq("id", command.id).select("id"));
    await log(x.company_id, c.id, "decided", "command", command.id, `${x.label}: ${resolution}`);
    work(command.id);
  },
  async task_update(b, c) {
    const { task } = await taskFor(c, b.task_id);
    if (!EDITABLE.includes(task.status)) throw new UserError(`A task that is ${task.status.replace("_", " ")} cannot be edited.`, 409);
    const patch: Record<string, unknown> = {};
    if (b.title !== undefined) patch.title = text(b.title, 1, 200, "The title");
    if (b.description !== undefined) patch.description = text(b.description, 0, 4000, "The description");
    if (b.priority !== undefined) { if (!PRIORITY.includes(b.priority)) throw new UserError("Unknown priority."); patch.priority = b.priority; }
    if (b.deadline !== undefined) patch.deadline = date(b.deadline);
    ok(await db.from("tasks").update(patch).eq("id", task.id).in("status", EDITABLE).select("id"));
    await log(task.company_id, c.id, "updated", "task", task.id, `Edited ${tid(task)}: ${task.title}`, task.department_id);
  },
  async task_cancel(b, c) {
    const { task, command } = await taskFor(c, b.task_id);
    if (["completed", "failed", "cancelled"].includes(task.status)) throw new UserError("This task has already ended.", 409);
    ok(await db.from("tasks").update({ status: "cancelled", lease_until: null }).eq("id", task.id).select("id"));
    await db.from("approvals").delete().eq("task_id", task.id).eq("status", "pending");
    await log(task.company_id, c.id, "cancelled", "task", task.id, `Cancelled ${tid(task)}: ${task.title}`, task.department_id);
    if (command.status === "running") work(command.id);
  },
  async task_retry(b, c) {
    const { task, command } = await taskFor(c, b.task_id);
    if (task.kind !== "work") throw new UserError("This task is created automatically. Run one of the departments involved again.", 409);
    if (!["completed", "failed", "cancelled", "needs_approval"].includes(task.status)) throw new UserError("This task has not finished yet.", 409);
    const note = b.note ? text(b.note, 1, 1000, "The note") : "";
    await requeue(command, [task.id]);
    ok(await db.from("tasks").update({ revision_note: note }).eq("id", task.id).select("id"));
    if (note) {
      const { data: co } = await db.from("companies").select("currency").eq("id", task.company_id).single();
      const found = parseParams(note, co!.currency); delete found.product;
      if (Object.keys(found).length) ok(await db.from("commands").update({ params: { ...command.params, ...found } }).eq("id", command.id).select("id"));
      ok(await db.from("shared_items").insert({ company_id: task.company_id, command_id: command.id, source_task_id: task.id, from_department: 1, to_department: task.department_id, kind: "correction", content: note.slice(0, 500) }).select("id"));
    }
    await log(task.company_id, c.id, "sent back", "task", task.id, `${tid(task)} runs again${note ? `: ${note}` : ""}`, task.department_id);
    work(command.id);
  },
  async task_reassign(b, c) {
    const { task, command, me } = await taskFor(c, b.task_id), d = byId[Number(b.department_id)];
    if (!d) throw new UserError("Unknown department.");
    if (!seesDepartment(me, d.id)) throw new UserError("You have no access to that department.", 403);
    if (!EDITABLE.includes(task.status) || task.kind !== "work") throw new UserError("Only tasks that wait, need approval or failed can move to another department.", 409);
    const { data: conf } = await db.from("department_configs").select("enabled").eq("company_id", task.company_id).eq("department_id", d.id).single();
    if (!conf?.enabled) throw new UserError(`${d.name} is switched off.`);
    const { count } = await db.from("tasks").select("id", { count: "exact", head: true }).eq("command_id", command.id).eq("department_id", d.id);
    if (count) throw new UserError(`${d.name} already has a task in this command.`, 409);
    const started = !["pending", "waiting"].includes(task.status);
    if (started) await requeue(command, [task.id]);
    ok(await db.from("tasks").update({ department_id: d.id }).eq("id", task.id).select("id"));
    await log(task.company_id, c.id, "reassigned", "task", task.id, `${tid(task)} moved from ${byId[task.department_id].name} to ${d.name}`, d.id);
    if (command.status === "running" || started) work(command.id);
  },
  async decide_approval(b, c) {
    const { data: a } = await db.from("approvals").select("*").eq("id", uuid(b.approval_id)).maybeSingle();
    if (!a) throw new UserError("Approval request not found.", 404);
    const me = await member(c, a.company_id, "manage");
    if (!seesDepartment(me, a.department_id)) throw new UserError("Approval request not found.", 404);
    if (typeof b.approve !== "boolean") throw new UserError("Choose approve or reject.");
    const status = b.approve ? "approved" : "rejected";
    let outcome = "";
    if (a.kind === "delete_data" && a.payload.document_id) { if (!["owner", "admin"].includes(me.role)) throw new UserError("Only owners and admins can approve a deletion.", 403); outcome = b.approve ? "The document was deleted." : "The document was kept."; }
    else if (a.kind === "task_output") outcome = b.approve ? "The result was accepted." : "The result was rejected.";
    else outcome = b.approve ? "Approved. Nothing was executed: OmniCorp AI has no connection to outside services, so carry out this step yourself." : "Rejected. Nothing was executed.";
    // The status check in the update means a request can be decided only once.
    const won = ok(await db.from("approvals").update({ status, outcome, decision_note: typeof b.note === "string" ? b.note.slice(0, 1000) : "", decided_by: c.id, decided_at: new Date().toISOString() }).eq("id", a.id).eq("status", "pending").select("id")) as any[];
    if (!won.length) throw new UserError("This request was already decided.", 409);
    if (a.kind === "delete_data" && a.payload.document_id && b.approve) await removeDocument(a.payload.document_id, a.company_id);
    if (a.kind === "task_output") {
      ok(await db.from("tasks").update({ status: b.approve ? "completed" : "cancelled", review_status: status, completed_at: new Date().toISOString() }).eq("id", a.task_id).eq("status", "needs_approval").select("id"));
      work(a.command_id);
    }
    await log(a.company_id, c.id, status, "approval", a.id, `${b.approve ? "Approved" : "Rejected"}: ${a.title}`, a.department_id);
    return { outcome };
  },
  async report(b, c) {
    const type = b.type as ReportType;
    if (!REPORT_TYPES[type]) throw new UserError("Unknown report type.");
    let command = null, company_id: string;
    if (b.command_id) { const r = await commandFor(c, b.command_id, "write", true); command = r.command; company_id = command.company_id; } else company_id = uuid(b.company_id);
    const me = await member(c, company_id, "write");
    if (me.department_ids) throw new UserError("Reports combine several departments. Ask someone with access to all of them.", 403);
    return { report_id: await writeReport({ company_id, command, type, user: c.id, withAi: true }) };
  },
  async demo(_b, c) {
    const { data: old } = await db.from("companies").select("id, company_members!inner(user_id)").eq("is_demo", true).eq("company_members.user_id", c.id).limit(1);
    if (old?.length) return { company_id: old[0].id };
    const d = DEMO_COMPANY;
    const company_id = ok(await c.client.rpc("create_company", { p_name: d.name, p_industry: d.industry, p_size: d.size, p_country: d.country, p_currency: d.currency, p_time_zone: d.time_zone })) as string;
    try {
      ok(await db.from("companies").update({ is_demo: true }).eq("id", company_id).select("id"));
      const start = Date.now();
      const rows = Object.entries(demoRecords(new Date().toISOString().slice(0, 10))).flatMap(([slug, rs]) => rs.map((data, i) => ({ company_id, department_id: bySlug[slug].id, data, is_demo: true, created_by: c.id, created_at: new Date(start + i).toISOString() })));
      ok(await db.from("business_records").insert(rows).select("id"));
      for (const x of DEMO_DOCUMENTS) await store(company_id, c.id, x);
    } catch (e) { await db.from("companies").delete().eq("id", company_id); throw e; }
    return { company_id };
  },
  async demo_command(b, c) {
    const company_id = uuid(b.company_id); await member(c, company_id, "write");
    const r = await submit({ company_id, user_id: c.id, text: DEMO_COMMAND, mode: "auto", params: DEMO_PARAMS, priority: "high", allowed: null });
    work(r.command_id);
    return r;
  },
};

serve(async (b, c) => {
  const f = Object.hasOwn(actions, b.action) ? actions[b.action] : null;
  if (!f) throw new UserError("Unknown action.");
  if (c.internal && b.action !== "run") throw new UserError("Unknown action.");
  return await f(b, c);
});
