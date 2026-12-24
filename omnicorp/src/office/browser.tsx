// The office on the public website: tasks and entries are kept in this browser only.
import { useEffect, useMemo, useState } from "react";
import { DEMO_COMPANY } from "@engine/demo.ts";
import { sampleRecords } from "./demoTr.ts";
import { bySlug } from "@engine/departments/index.ts";
import { checkField, runDepartment } from "@engine/run.ts";
import type { Rec } from "@engine/types.ts";
import { Button } from "../components/ui.tsx";
import type { Assignment, DeskTask } from "./Desk.tsx";
import { tl } from "./labels.ts";
import type { Lang } from "./text.ts";

interface Saved { slug: string; task: DeskTask; ends: number }
interface Store { mode: "own" | "sample"; name: string; currency: string; records: Record<string, Rec[]>; tasks: Saved[] }
const KEY = "omnicorp.office", CURRENCIES = ["TRY", "EUR", "USD", "GBP", "CHF", "AED", "SAR", "JPY"], today = () => new Date().toISOString().slice(0, 10);
const load = (lang: Lang): Store => { const d: Store = { mode: "own", name: "", currency: lang === "tr" ? "TRY" : "EUR", records: {}, tasks: [] }; try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null"); return s && typeof s === "object" && Array.isArray(s.tasks) && s.records ? { ...d, ...s } : d; } catch { return d; } };

export function useBrowserOffice(lang: Lang) {
  const [s, set] = useState(() => load(lang)), [now, tick] = useState(Date.now), [full, setFull] = useState(false), sample = useMemo(() => sampleRecords(today(), lang), [lang]);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); setFull(false); } catch { setFull(true); } }, [s]);
  const next = Math.min(...s.tasks.filter((t) => t.ends > now).map((t) => t.ends)); useEffect(() => { if (!Number.isFinite(next)) return; const t = setTimeout(() => tick(Date.now()), next - Date.now() + 30); return () => clearTimeout(t); }, [next, now]);
  const records = (slug: string) => (s.mode === "sample" ? sample[slug] : s.records[slug]) ?? [];
  const assign = (slug: string, a: Assignment) => {
    const company = s.mode === "sample" ? { ...DEMO_COMPANY, is_demo: true } : { name: s.name || (lang === "tr" ? "[Şirket adı]" : "[Company name]"), industry: "", size: "1-10", country: "", currency: s.currency };
    const base = { id: crypto.randomUUID(), title: a.text, when: new Intl.DateTimeFormat(lang === "tr" ? "tr" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date()) }; let task: DeskTask;
    try {
      const o = runDepartment(slug, { company, params: a.job ? { job: a.job } : {}, intent: "general", kind: "work", command: a.text, objective: a.text, records: records(slug), reports: {}, missing: [], excerpts: [], today: today() }, base.id);
      task = a.job && !o.document ? { ...base, state: "failed", error: o.unresolved_questions.at(-1)?.text } : { ...base, state: "done", doc: o.document, output: o.document ? undefined : o };
    } catch (e) { console.error(e); task = { ...base, state: "failed", error: lang === "tr" ? "Bu görev tamamlanamadı. Kayıtları kontrol edip yeniden deneyin." : "This task could not be finished. Check the entries and try again." }; }
    // The calculation is immediate; the pause lets the person walk to the desk.
    const t = Date.now(); set((o) => ({ ...o, tasks: [{ slug, task, ends: t + 4500 }, ...o.tasks].slice(0, 60) })); tick(t);
  };
  const live = (t: Saved) => t.ends > now;
  return { s, set, full, records, assign, working: [...new Set(s.tasks.filter(live).map((t) => t.slug))], tasks: (slug: string): DeskTask[] => s.tasks.filter((t) => t.slug === slug).map((t) => (live(t) ? { ...t.task, state: "working" } : t.task)) };
}
export type BrowserOffice = ReturnType<typeof useBrowserOffice>;

export function BrowserData({ o, slug, lang }: { o: BrowserOffice; slug: string; lang: Lang }) {
  const tr = lang === "tr", reg = bySlug[slug].register, own = o.s.mode === "own", rows = o.records(slug), [edit, setEdit] = useState<number | null>(null), [v, setV] = useState<Rec>({}), [bad, setBad] = useState<Record<string, string | null>>({}), [show, setShow] = useState(false);
  useEffect(() => { setEdit(null); setShow(false); }, [slug]);
  const put = (r: Rec[]) => o.set((s) => ({ ...s, records: { ...s.records, [slug]: r } })), open = (i: number) => { setV(i < rows.length ? rows[i] : {}); setBad({}); setEdit(i); };
  const save = () => { const e = Object.fromEntries(reg.fields.map((f) => { const m = checkField(f, v[f.key]); return [f.key, m && tr ? (f.required && (v[f.key] === undefined || v[f.key] === "") ? "Bu alan gerekli." : "Geçerli bir değer girin.") : m]; })); setBad(e); if (Object.values(e).some(Boolean)) return; const c: Rec = Object.fromEntries(reg.fields.filter((f) => v[f.key] !== undefined && v[f.key] !== "").map((f) => [f.key, ["number", "money", "percent"].includes(f.type) ? Number(v[f.key]) : v[f.key]])); const r = [...rows]; r[edit!] = reg.auto ? reg.auto(c) : c; put(r); setEdit(null); setShow(true); };
  return <section><div className="flex items-center justify-between gap-3"><h3 className="font-semibold">{tr ? "Hangi verilerle çalışsın?" : "Which data should it use?"}</h3></div>
    <div className="mt-2 grid grid-cols-2 border border-navy-3 text-sm" role="group">{(["own", "sample"] as const).map((m) => <button key={m} type="button" aria-pressed={o.s.mode === m} onClick={() => o.set((s) => ({ ...s, mode: m }))} className={`px-3 py-2 ${o.s.mode === m ? "bg-tint font-medium text-blue" : "text-mist hover:text-ink"}`}>{m === "own" ? (tr ? "Kendi verilerim" : "My own data") : tr ? "Örnek veri (kurgusal)" : "Sample data (fictional)"}</button>)}</div>
    {own ? <><div className="mt-3 grid grid-cols-[1fr_6rem] gap-2 text-sm"><label><span className="mb-1 block">{tr ? "Şirket adı" : "Company name"}</span><input className="input" maxLength={120} value={o.s.name} onChange={(e) => { const name = e.target.value; o.set((s) => ({ ...s, name })); }} /></label><label><span className="mb-1 block">{tr ? "Para birimi" : "Currency"}</span><select className="input" value={o.s.currency} onChange={(e) => { const currency = e.target.value; o.set((s) => ({ ...s, currency })); }}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
      <div className="mt-3 flex items-center justify-between gap-3"><button type="button" className="text-left hover:text-blue disabled:hover:text-ink" disabled={!rows.length} aria-expanded={show} onClick={() => setShow(!show)}>{tl(reg.title, lang)}: {rows.length} {tr ? "kayıt" : rows.length === 1 ? "entry" : "entries"}{rows.length > 0 && (show ? " ▴" : " ▾")}</button>{edit === null && <Button onClick={() => open(rows.length)}>{tr ? "Kayıt ekle" : "Add entry"}</Button>}</div>
      {edit !== null ? <form noValidate className="unfold mt-3 grid gap-3 border border-navy-3 p-3 text-sm sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>{reg.fields.map((f) => { const p = { className: "input", value: String(v[f.key] ?? ""), onChange: (e: { target: { value: string } }) => setV({ ...v, [f.key]: e.target.value }) }; return <label key={f.key} className={f.type === "text" ? "sm:col-span-2" : ""}><span className="mb-1 block">{tl(f.label, lang)}{!f.required && <span className="text-soft"> ({tr ? "isteğe bağlı" : "optional"})</span>}</span>{f.type === "select" ? <select {...p}><option value="">{tr ? "Seçin…" : "Choose…"}</option>{f.options!.map((k) => <option key={k} value={k}>{tl(k, lang)}</option>)}</select> : <input {...p} type={["date", "month", "text"].includes(f.type) ? f.type : "number"} step="any" maxLength={300} />}{bad[f.key] && <span className="mt-1 block text-red">{bad[f.key]}</span>}</label>; })}<div className="flex gap-2 sm:col-span-2"><Button kind="primary" type="submit">{tr ? "Kaydet" : "Save entry"}</Button><Button onClick={() => setEdit(null)}>{tr ? "Vazgeç" : "Cancel"}</Button></div></form>
        : show && <ul className="mt-2 divide-y divide-line text-sm">{rows.map((r, i) => <li key={i} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{reg.fields.slice(0, 3).map((f) => r[f.key]).filter((x) => x !== undefined).map((x) => tl(String(x), lang)).join(", ")}</span><span className="whitespace-nowrap"><button type="button" className="link" onClick={() => open(i)}>{tr ? "Düzenle" : "Edit"}</button><button type="button" className="ml-3 text-red hover:underline" onClick={() => put(rows.filter((_, k) => k !== i))}>{tr ? "Sil" : "Delete"}</button></span></li>)}</ul>}
      <p className={`mt-3 text-sm ${o.full ? "text-red" : "text-soft"}`}>{o.full ? (tr ? "Tarayıcının depolama alanı dolu; son değişiklik kaydedilmedi." : "The browser storage is full; the last change was not saved.") : tr ? "Yalnızca bu tarayıcıda saklanır, hiçbir yere gönderilmez. Tarayıcı verilerini silerseniz kaybolur." : "Kept in this browser only and sent nowhere. Clearing the browser data deletes it."}</p></>
      : <p className="mt-2 text-sm text-amber">{tr ? "Kurgusal NOVATECH şirketinin uydurma kayıtları kullanılıyor." : "Uses invented entries of the fictional company NOVATECH."}</p>}
  </section>;
}
