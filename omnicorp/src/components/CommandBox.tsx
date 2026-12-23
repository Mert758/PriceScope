import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { MARKETS } from "@engine/parse.ts";
import { plan } from "@engine/planner.ts";
import type { Params } from "@engine/types.ts";
import { fmt, money } from "@engine/util.ts";
import { useAction, useApp, useRows, useToast } from "../lib/app.tsx";
import { call, supabase, uploadDocument } from "../lib/supabase.ts";
import type { Project } from "../lib/types.ts";
import { Board } from "./Board.tsx";
import { Button } from "./ui.tsx";

export const MODES = { auto: "Run to the end", review: "Ask me after each department", plan_only: "Only make the plan" } as const;
const NUMBERS: { key: "budget" | "unit_price" | "unit_cost" | "monthly_units" | "timeline_months"; label: string; money?: boolean }[] = [
  { key: "budget", label: "Total budget", money: true }, { key: "unit_price", label: "Selling price per unit", money: true }, { key: "unit_cost", label: "Cost per unit", money: true }, { key: "monthly_units", label: "Units sold a month" }, { key: "timeline_months", label: "Time in months" },
];
/** Numbers and markets the calculations need. */
export function ParamsForm({ value, onChange, only, dark }: { value: Params; onChange: (p: Params) => void; only?: string[]; dark?: boolean }) {
  const { company } = useApp(), cls = dark ? "w-full rounded-md border border-navy-3 bg-navy-2 px-3 py-2 text-white placeholder:text-mist/60" : "input";
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {NUMBERS.filter((n) => !only || only.includes(n.key)).map((n) => <label key={n.key} className="block text-sm"><span className="mb-1 block">{n.label}{n.money ? ` (${company.currency})` : ""}</span><input className={cls} type="number" min="0" step="any" inputMode="decimal" value={value[n.key] ?? ""} onChange={(e) => onChange({ ...value, [n.key]: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>)}
    {(!only || only.includes("product")) && <label className="block text-sm"><span className="mb-1 block">Product or category</span><input className={cls} maxLength={80} value={value.product ?? ""} onChange={(e) => onChange({ ...value, product: e.target.value || undefined })} /></label>}
    {(!only || only.includes("markets")) && <div className="text-sm sm:col-span-2 lg:col-span-3"><label className="block"><span className="mb-1 block">Countries to sell in</span><select className={cls} value="" onChange={(e) => onChange({ ...value, markets: [...(value.markets ?? []), e.target.value] })}><option value="">Add a country…</option>{MARKETS.filter((m) => !value.markets?.includes(m.name)).map((m) => <option key={m.name}>{m.name}</option>)}</select></label>
      {!!value.markets?.length && <div className="mt-2 flex flex-wrap gap-2">{value.markets.map((m) => <button type="button" key={m} aria-label={`Remove ${m}`} className={`rounded px-2 py-1 ${dark ? "bg-navy-3" : "bg-tint text-blue-2"}`} onClick={() => onChange({ ...value, markets: value.markets!.filter((x) => x !== m) })}>{m} ×</button>)}</div>}</div>}
  </div>;
}

interface Template { id: string; company_id: string | null; name: string; command_text: string; department_ids: number[] | null }
/** Everything a command field needs. The light and the dark interface draw it differently. */
export function useCommand(initial = "", o: { fixed?: string[]; sent?: (id: string) => void } = {}) {
  const { company, config, canWrite, departments } = useApp(), nav = useNavigate(), toast = useToast(), area = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial), [own, setOwn] = useState<string[] | null>(o.fixed ?? null), [priority, setPriority] = useState(""), [deadline, setDeadline] = useState(""), [mode, setMode] = useState<keyof typeof MODES>("auto"), [project, setProject] = useState("");
  const [params, setParams] = useState<Params>({}), [more, setMore] = useState(false), [docs, setDocs] = useState<{ id: string; name: string }[]>([]), [uploading, setUploading] = useState(false);
  const projects = useRows<Project[]>(["projects", "open"], (c) => supabaseProjects(c)), templates = useRows<Template[]>(["templates"], (c) => supabaseTemplates(c));
  const later = useDeferredValue(text);
  const disabled = useMemo(() => DEPARTMENTS.filter((d) => config[d.id]?.enabled === false).map((d) => d.slug), [config]);
  // The same rules the server uses, so the preview shows what will really happen.
  const preview = useMemo(() => { const p = plan(later, { currency: company.currency, disabled }); return departments ? { ...p, tasks: p.tasks.filter((t) => departments.includes(DEPARTMENTS.find((d) => d.slug === t.slug)!.id)) } : p; }, [later, company.currency, disabled, departments]);
  const lit = new Set(own ?? (later.trim().length > 3 ? preview.tasks.map((t) => t.slug) : []));
  const toggle = (s: string) => { const now = new Set(own ?? lit); if (!now.delete(s)) now.add(s); setOwn(now.size ? [...now] : null); };
  const p = preview.params, understood = [p.budget && `budget ${money(p.budget, company.currency)}`, p.foreign_budget && `budget ${money(p.foreign_budget.amount, p.foreign_budget.currency)} (not in ${company.currency}, you will be asked)`, p.unit_price && `price ${money(p.unit_price, company.currency)}`, p.monthly_units && `${fmt(p.monthly_units)} units a month`, p.timeline_months && `${p.timeline_months} months`, p.markets?.join(", ")].filter(Boolean);
  const note = own ? `${own.length} ${own.length === 1 ? "department" : "departments"} chosen by you` : later.trim().length <= 3 ? `${DEPARTMENTS.length - disabled.length} departments available. The ones your command needs light up as you type.`
    : lit.size ? `${preview.label}: ${lit.size} ${lit.size === 1 ? "department" : "departments"} will work on this.${understood.length ? ` Understood: ${understood.join("; ")}.` : ""}` : "No department matches yet. Name your goal, or click the departments you want.";
  const send = useAction(() => call<{ command_id: string }>("orchestrator", { action: "submit", company_id: company.id, text, mode, priority: priority || undefined, deadline: deadline || null, project_id: project || null, document_ids: docs.map((d) => d.id), params, departments: own ?? undefined }), { then: (r) => { if (!o.sent) return nav(`/commands/${r.command_id}`); setText(""); setOwn(o.fixed ?? null); setDocs([]); setParams({}); setMore(false); o.sent(r.command_id); } });
  const attach = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    for (const f of [...files]) try { const d = await uploadDocument(company.id, f); setDocs((x) => [...x, d]); } catch (e) { toast(`${f.name}: ${(e as Error).message}`, true); }
    setUploading(false); if (file.current) file.current.value = "";
  };
  const pickTemplate = (t: Template) => { setText(t.command_text); setOwn(t.department_ids?.length ? t.department_ids.map((i) => DEPARTMENTS[i - 1].slug) : null); };
  return { pickTemplate, area, file, text, setText, own, setOwn, priority, setPriority, deadline, setDeadline, mode, setMode, project, setProject, params, setParams, more, setMore, docs, setDocs, uploading, projects, templates, preview, lit, toggle, note, send, attach, canWrite };
}
export type CommandState = ReturnType<typeof useCommand>;
export function CommandOptions({ c }: { c: CommandState }) {
  const { priority, setPriority, deadline, setDeadline, mode, setMode, project, setProject, projects, params, setParams } = c, sel = "rounded-md border border-navy-3 bg-navy px-2.5 py-2 text-white";
  return <div className="mt-3 space-y-4 rounded-lg border border-navy-3 p-4 text-white">
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1">Priority<select className={sel} value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">Each department's default</option><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
          <label className="grid gap-1">Deadline<input type="date" className={`${sel} scheme-dark`} value={deadline} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDeadline(e.target.value)} /></label>
          <label className="grid gap-1">How to run<select className={sel} value={mode} onChange={(e) => setMode(e.target.value as keyof typeof MODES)}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="grid gap-1">Project<select className={sel} value={project} onChange={(e) => setProject(e.target.value)}><option value="">New project</option>{projects.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        </div>
        <div><p className="mb-2 text-sm text-mist">Numbers you already know. Leave the rest empty; the departments will ask.</p><ParamsForm dark value={params} onChange={setParams} /></div>
      </div>;
}
export function CommandBox({ initial = "" }: { initial?: string }) {
  const c = useCommand(initial), { area, file, text, setText, own, setOwn, more, setMore, docs, setDocs, uploading, templates, preview, lit, toggle, note, send, attach, canWrite } = c;
  return <div className="dark-area">
    <form onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <div className="rounded-lg bg-surface text-ink">
        <label htmlFor="command" className="sr-only">Your command</label>
        <textarea id="command" ref={area} rows={3} maxLength={4000} disabled={!canWrite} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) send.mutate(); }} placeholder={canWrite ? "Describe your objective, project or instruction…" : "Your role can read everything but not send commands."} className="block w-full resize-y rounded-t-lg px-4 pb-2 pt-4 text-lg placeholder:text-soft/80 focus-visible:outline-none" />
        {!!docs.length && <ul className="flex flex-wrap gap-2 px-4 pb-2">{docs.map((d) => <li key={d.id}><button type="button" title="Remove from this command. The document stays in Company knowledge." className="rounded bg-tint px-2 py-1 text-sm text-blue-2" onClick={() => setDocs(docs.filter((x) => x.id !== d.id))}>{d.name} ×</button></li>)}</ul>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5">
          <div className="flex flex-wrap gap-1"><Button kind="quiet" busy={uploading} disabled={!canWrite} onClick={() => file.current?.click()}>Attach documents</Button><Button kind="quiet" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Fewer options" : "Options and key numbers"}</Button></div>
          <input ref={file} type="file" multiple hidden accept=".pdf,.docx,.xlsx,.csv,.txt" onChange={(e) => attach(e.target.files)} />
          <Button kind="primary" type="submit" busy={send.isPending} disabled={!canWrite || uploading || text.trim().length < 3}>Send command</Button>
        </div>
      </div>
      {more && <CommandOptions c={c} />}
    </form>
    {canWrite && !!templates.data?.length && <div className="mt-3 flex flex-wrap gap-2">{templates.data.map((t) => <button key={t.id} type="button" className="rounded-md border border-navy-3 px-3 py-1.5 text-sm text-white hover:bg-navy-2" onClick={() => { c.pickTemplate(t); area.current?.focus(); }}>{t.name}</button>)}</div>}
    <div className="mt-6"><Board lit={lit} note={note} reasons={own ? undefined : Object.fromEntries(preview.tasks.map((t) => [t.slug, t.reason]))} onToggle={canWrite ? toggle : undefined} />{own && <button type="button" className="mt-2 text-sm text-mist underline" onClick={() => setOwn(null)}>Let the orchestrator choose again</button>}</div>
  </div>;
}
const supabaseProjects = (c: string) => supabase.from("projects").select("*").eq("company_id", c).in("status", ["active", "on_hold"]).order("created_at", { ascending: false }).limit(100);
const supabaseTemplates = (c: string) => supabase.from("workflow_templates").select("*").or(`company_id.is.null,company_id.eq.${c}`).order("position").order("created_at");
