import { AlertTriangle, ArrowUp, Check, CheckCircle2, CircleDashed, CirclePlus, FileUp, LoaderCircle, MessageSquareText, Mic, MicOff, Plus, ScanLine, Trash2, X, XCircle, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AssistantMessage } from "@/components/answer";
import { Button, Delta, IconButton, cx, useFeedback } from "@/components/ui";
import type { ImportBatch, Task } from "@/data/store";
import { useWorkspace } from "@/lib/workspace";
import { storedActivity, useSessionActivity, type Activity } from "./activity";
import { STAGES, useCommander, type Run } from "./commander";
import { DEPT_IDS, type DeptId, type Fact } from "./departments";
import { DEPT_ICON } from "./icons";

export const DeptName = ({ id }: { id: string }) => { const { t } = useTranslation(); return <>{t(`nx.dept.${id}`)}</>; };

// Voice --------------------------------------------------------------------------------------------
interface Recognition { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const Speech = (window as unknown as Record<string, (new () => Recognition) | undefined>).SpeechRecognition ?? (window as unknown as Record<string, (new () => Recognition) | undefined>).webkitSpeechRecognition;
const VOICE: Record<string, string> = { en: "en-US", tr: "tr-TR", de: "de-DE", es: "es-ES", ar: "ar-SA" };

/** The command line. Text and, where the browser offers it, speech. */
export function CommandInput({ large, dept, onSent, autoFocus }: { large?: boolean; dept?: DeptId; onSent?: () => void; autoFocus?: boolean }) {
  const { t, i18n } = useTranslation(), { ask, busy } = useCommander(), { toast } = useFeedback();
  const [text, setText] = useState(""), [listening, setListening] = useState(false), rec = useRef<Recognition | null>(null), box = useRef<HTMLInputElement>(null);
  useEffect(() => () => rec.current?.stop(), []);
  const send = (v: string) => { if (!v.trim() || busy) return; setText(""); void ask(v, { dept }); onSent?.(); };
  const talk = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = new Speech!();
    rec.current = r; r.lang = VOICE[i18n.language] ?? "en-US"; r.interimResults = true;
    r.onresult = (e) => { const last = e.results[e.results.length - 1]; setText(Array.from(e.results).map((x) => x[0].transcript).join("")); if (last.isFinal) box.current?.focus(); };
    r.onerror = (e) => { setListening(false); if (e.error !== "aborted" && e.error !== "no-speech") toast(t("nx.voiceError"), true); };
    r.onend = () => setListening(false);
    try { r.start(); setListening(true); } catch { toast(t("nx.voiceError"), true); }
  };
  const hour = new Date().getHours(), hello = t(hour < 5 || hour >= 18 ? "nx.evening" : hour < 12 ? "nx.morning" : "nx.afternoon");
  return (
    <form className={cx("nx-command flex w-full items-center gap-2", large ? "min-h-15 px-3" : "min-h-10 px-2", listening && "nx-listening")} onSubmit={(e) => { e.preventDefault(); send(text); }}>
      <ScanLine size={large ? 21 : 17} aria-hidden className="ms-1 shrink-0 text-accent" />
      <input ref={box} autoFocus={autoFocus} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label={t("nx.command")} placeholder={large ? `${hello} ${t("nx.ask")}` : t("nx.command")} className={cx("min-w-0 flex-1 bg-transparent px-1 outline-none placeholder:text-muted", large ? "text-base sm:text-lg" : "text-sm")} />
      <IconButton label={t(!Speech ? "nx.voiceNone" : listening ? "nx.voiceStop" : "nx.voice")} icon={Speech ? Mic : MicOff} disabled={!Speech} aria-pressed={listening} onClick={talk} className={listening ? "text-neg" : ""} />
      <Button type="submit" size={large ? "md" : "sm"} busy={busy} disabled={!text.trim()} aria-label={t("ai.send")}>{!busy && <ArrowUp size={17} aria-hidden />}</Button>
    </form>
  );
}

// Execution ----------------------------------------------------------------------------------------
const Dot = ({ state }: { state: "waiting" | "running" | "done" | "failed" }) => state === "running" ? <LoaderCircle size={16} aria-hidden className="animate-spin text-accent" /> : state === "done" ? <CheckCircle2 size={16} aria-hidden className="text-pos" /> : state === "failed" ? <XCircle size={16} aria-hidden className="text-neg" /> : <CircleDashed size={16} aria-hidden className="text-line2" />;
const took = (ms: number, lang: string) => new Intl.NumberFormat(lang === "ar" ? "en" : lang, { maximumFractionDigits: ms < 10 ? 1 : 0 }).format(ms >= 10_000 ? ms / 1000 : ms) + (ms >= 10_000 ? " s" : " ms");

export function Execution({ run }: { run: Run }) {
  const { t, i18n } = useTranslation(), { fmt, base } = useWorkspace(), [inspect, setInspect] = useState<string | null>(null);
  // With the language model the departments are known after its answer; the order shown follows what really happens.
  const order = run.engine === "llm" ? (["received", "analyzed", "working", "activated", "collected", "reported"] as const) : STAGES;
  const seen = run.depts.find((d) => d.id === inspect)?.reading;
  return (
    <section aria-label={t("nx.execution")}>
      <ol className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">{order.map((id, i) => { const s = run.stages[id]; if (run.opened !== undefined && i > 1) return null; return <li key={id} className="flex items-center gap-2.5"><Dot state={s.state} /><span className={s.state === "waiting" ? "text-muted" : ""}>{t(run.engine === "llm" && id === "working" ? "nx.stage.model" : `nx.stage.${id}`)}</span>{s.ms !== undefined && <span className="ms-auto shrink-0 text-[13px] whitespace-nowrap text-muted tabular-nums" dir="ltr">{took(s.ms, i18n.language)}</span>}</li>; })}</ol>
      {run.depts.length > 0 && <div className="mt-4"><h3 className="mb-2 text-sm text-soft">{t("nx.involved")}</h3><ul className="flex flex-wrap gap-2">{run.depts.map((d) => { const I = DEPT_ICON[d.id]; return <li key={d.id}><button type="button" aria-expanded={inspect === d.id} onClick={() => setInspect(inspect === d.id ? null : d.id)} className={cx("nx-chip", d.state === "running" && "nx-on", inspect === d.id && "border-accent")}><I size={15} aria-hidden /><DeptName id={d.id} /><Dot state={d.state} /></button></li>; })}</ul>
        {inspect && seen && <div className="mt-3 rounded-md border border-line p-3"><Facts facts={seen.facts} /><Link className="link mt-3 inline-block text-sm" to={`${base}/departments/${inspect}`}>{t("nx.openDept")}</Link></div>}</div>}
      {run.error && <p role="alert" className="mt-4 text-neg">{t(`ai.err.${run.error}`, { defaultValue: t(`own.err.${run.error}`, { defaultValue: t("ai.err.other") }) })}</p>}
      {run.content && <div className="mt-5 border-t border-line pt-4 text-[15px]"><AssistantMessage content={run.content} fmt={fmt} /></div>}
    </section>
  );
}

export function Facts({ facts, wide }: { facts: Fact[]; wide?: boolean }) {
  const { t } = useTranslation(), { fmt } = useWorkspace();
  return <dl className={cx("grid gap-x-8 gap-y-4", wide ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2")}>{facts.map((f) => <div key={f.label} className="min-w-0"><dt className="text-[13px] text-soft">{t(f.label)}</dt><dd className={cx("truncate font-semibold", wide ? "text-2xl" : "text-lg")}>{fmt.value(f.value)}</dd>{f.change !== undefined && f.change !== null && <dd><Delta value={f.change} inverse={f.inverse} format={(v) => fmt.pct(v, true)} /></dd>}</div>)}</dl>;
}

// Activity -----------------------------------------------------------------------------------------
const KIND: Record<Activity["kind"], [LucideIcon, string]> = { read: [ScanLine, "text-accent"], question: [MessageSquareText, "text-link"], finding: [AlertTriangle, "text-warn"], task: [CirclePlus, "text-accent"], done: [CheckCircle2, "text-pos"], approved: [Check, "text-pos"], rejected: [X, "text-muted"], import: [FileUp, "text-link"], failed: [XCircle, "text-neg"] };
export function ActivityStream({ only, max = 40 }: { only?: DeptId; max?: number }) {
  const { t, i18n } = useTranslation(), { store, tasks, base, ds } = useWorkspace(), { busy, run, open } = useCommander(), session = useSessionActivity();
  const [imports, setImports] = useState<ImportBatch[]>([]), [filter, setFilter] = useState<DeptId | "">("");
  useEffect(() => { void store.imports().then(setImports, () => undefined); }, [store, ds]);
  const pick = only ?? filter;
  const items = useMemo(() => [...session, ...storedActivity(tasks, imports)].filter((a) => !pick || a.dept === pick).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, max), [session, tasks, imports, pick, max]);
  const when = (s: string) => { const d = new Date(s), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString(i18n.language, today ? { hour: "2-digit", minute: "2-digit", second: "2-digit" } : { day: "numeric", month: "short" }); };
  const working = run?.depts.filter((d) => d.state === "running" && (!pick || d.id === pick)) ?? [];
  return (
    <div>
      {!only && <label className="mb-3 block"><span className="sr-only">{t("nx.filter")}</span><select className="field text-sm" value={filter} onChange={(e) => setFilter(e.target.value as DeptId)}><option value="">{t("nx.allDepts")}</option>{DEPT_IDS.map((d) => <option key={d} value={d}>{t(`nx.dept.${d}`)}</option>)}</select></label>}
      <ul className="space-y-0.5" aria-live="polite">
        {busy && (working.length ? working.map((d) => <li key={d.id} className="flex items-center gap-2.5 py-2 text-sm"><LoaderCircle size={15} aria-hidden className="animate-spin text-accent" /><DeptName id={d.id} />: {t("nx.reading")}</li>) : !pick && <li className="flex items-center gap-2.5 py-2 text-sm"><LoaderCircle size={15} aria-hidden className="animate-spin text-accent" />{t("nx.processing")}</li>)}
        {!only && !filter && open.length > 0 && <li><Link to={`${base}/recommendations`} className="flex items-start gap-2.5 rounded-md py-2 text-sm hover:text-link"><AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" /><span>{t("nx.waiting", { count: open.length })}</span></Link></li>}
        {items.map((a) => { const [I, tone] = KIND[a.kind], body = <><I size={15} aria-hidden className={cx("mt-0.5 shrink-0", tone)} /><span className="min-w-0 flex-1"><span className="block text-[13px] text-soft"><DeptName id={a.dept} /></span><span className="line-clamp-2 break-words">{t(a.key, a.params)}</span></span><time dateTime={a.at} className="shrink-0 text-[12px] text-muted tabular-nums">{when(a.at)}</time></>; return <li key={a.id} className="animate-[nxin_0.35s_ease-out]">{a.to !== undefined ? <Link to={`${base}/${a.to}`} className="-mx-2 flex items-start gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-tint">{body}</Link> : <div className="flex items-start gap-2.5 py-2 text-sm">{body}</div>}</li>; })}
      </ul>
      {!items.length && !busy && <p className="py-2 text-sm text-muted">{t("nx.quiet")}</p>}
    </div>
  );
}

// Tasks --------------------------------------------------------------------------------------------
const NEXT: Record<Task["status"], Task["status"]> = { open: "doing", doing: "done", done: "open" };
export function TaskRow({ task: k, showDept }: { task: Task; showDept?: boolean }) {
  const { t } = useTranslation(), { saveTask, removeTask, canEdit, today, fmt } = useWorkspace(), { attempt, confirm } = useFeedback();
  const move = (status: Task["status"]) => void attempt(() => saveTask({ ...k, status, done_at: status === "done" ? new Date().toISOString() : null }));
  const late = k.status !== "done" && !!k.due_on && k.due_on < today;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-0">
      <div className="min-w-0 flex-1"><p className={cx("break-words", k.status === "done" && "text-muted line-through")}>{k.title}</p><p className="text-[13px] text-muted">{[showDept && t(`nx.dept.${k.department}`), k.due_on && `${t("cash.due")}: ${fmt.date(k.due_on)}`].filter(Boolean).join(", ")}{late && <span className="ms-2 text-warn">{t("cash.overdue")}</span>}</p></div>
      {canEdit && <><Button size="sm" kind="secondary" onClick={() => move(NEXT[k.status])}>{t(`nx.task.to.${NEXT[k.status]}`)}</Button><IconButton label={`${t("common.delete")}: ${k.title}`} icon={Trash2} onClick={async () => { if (await confirm(t("nx.task.confirm"), t("common.delete"))) void attempt(() => removeTask(k.id), t("common.deleted")); }} /></>}
    </li>
  );
}
export function TaskForm({ department }: { department?: DeptId }) {
  const { t } = useTranslation(), { saveTask, canEdit } = useWorkspace(), { attempt } = useFeedback(), [title, setTitle] = useState(""), [due, setDue] = useState(""), [d, setD] = useState<DeptId>(department ?? "pm"), [busy, setBusy] = useState(false);
  if (!canEdit) return null;
  return (
    <form className="flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (!title.trim()) return; setBusy(true); if (await attempt(() => saveTask({ title: title.trim(), department: d, status: "open", due_on: due || null, source_key: null, done_at: null }), t("common.saved"))) { setTitle(""); setDue(""); } setBusy(false); }}>
      <input className="field min-w-48 flex-1" maxLength={200} value={title} aria-label={t("nx.task.title")} placeholder={t("nx.task.title")} onChange={(e) => setTitle(e.target.value)} />
      {!department && <select className="field w-auto" aria-label={t("nx.department")} value={d} onChange={(e) => setD(e.target.value as DeptId)}>{DEPT_IDS.map((x) => <option key={x} value={x}>{t(`nx.dept.${x}`)}</option>)}</select>}
      <input type="date" className="field w-auto" aria-label={t("cash.due")} value={due} onChange={(e) => setDue(e.target.value)} />
      <Button type="submit" busy={busy} disabled={!title.trim()}><Plus size={16} aria-hidden />{t("common.add")}</Button>
    </form>
  );
}
