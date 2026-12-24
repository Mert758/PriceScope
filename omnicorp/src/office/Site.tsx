import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import type { ReportContent } from "@engine/report.ts";
import { configured } from "../lib/configured.ts";
import { SHIRT } from "./draw.ts";
import { BrowserData, useBrowserOffice } from "./browser.tsx";
import { Desk } from "./Desk.tsx";
import { Floor } from "./Floor.tsx";
import { Tour } from "../components/Tour.tsx";
import { planLocal, runLocal } from "./local.ts";
import { type Lang, NAMES, startLang, T } from "./text.ts";

const PublicInfo = lazy(() => import("./PublicInfo.tsx"));
/** The public website. Works without any server: the office lives, and commands run in the visitor's browser. */
export default function Site() {
  const [lang, setLang] = useState<Lang>(startLang), t = T[lang], n = NAMES[lang], [text, setText] = useState(""), [run, setRun] = useState<{ stages: string[][]; report: ReportContent; at: number } | null>(null), out = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null);
  const o = useBrowserOffice(lang), [slug, pick] = useState<string | null>(null), close = useCallback(() => pick(null), []), [tour, setTour] = useState(() => !localStorage.getItem("omnicorp.site.tour"));
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem("omnicorp.lang", lang); document.title = `NEXUS: ${t.title}`; }, [lang, t]);
  const later = useDeferredValue(text), p = useMemo(() => (later.trim().length > 3 ? planLocal(later) : null), [later]), live = !!run && run.at < run.stages.length, now = live ? run!.stages[run!.at] : [];
  useEffect(() => { if (!live) return; const id = setTimeout(() => setRun((r) => r && { ...r, at: r.at + 1 }), 4200); return () => clearTimeout(id); }, [live, run?.at]);
  const done = !!run && !live; useEffect(() => { if (done) out.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }); }, [done]);
  const send = (s: string) => { const q = planLocal(s); if (s.trim().length > 3 && q.tasks.length) setRun({ ...runLocal(s, q), at: 0 }); };
  const line = live ? t.working(now.map((s) => n[s]).join(", ")) : p ? (p.tasks.length ? `${t.will(p.tasks.length)}: ${p.tasks.map((x) => n[x.slug]).join(", ")}` : t.none) : t.lead, r = run?.report;
  return <div data-theme="dark" className="min-h-screen bg-[radial-gradient(70rem_40rem_at_50%_-10rem,#0a2233,transparent_70%),#05080d] text-ink">
    <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8"><p className="text-lg font-semibold">NEXUS <span className="hidden font-normal text-soft sm:inline">by OmniCorp AI</span></p><div className="flex items-center gap-4"><div className="flex text-sm" role="group" aria-label="Language">{(["en", "tr"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`px-2 py-1 ${lang === l ? "text-blue" : "text-soft hover:text-ink"}`}>{l === "en" ? "English" : "Türkçe"}</button>)}</div>{configured ? <a href="#/login" className="bg-blue px-4 py-2 font-medium text-on-blue hover:bg-blue-2">{t.signIn}</a> : <span className="hidden text-sm text-soft sm:inline">{t.soon}</span>}</div></header>
    <main><section aria-label={t.title}><h1 className="mx-auto max-w-4xl px-4 pt-2 text-center text-[2rem] font-semibold leading-tight sm:text-5xl">{t.title}</h1>
      <div className="mt-2 sm:-mt-6"><Floor working={[...new Set([...now, ...o.working])]} lang={lang} selected={slug} onPick={pick} /></div>
      <div className="relative z-10 mx-auto max-w-3xl px-4 sm:-mt-10"><p className="mb-3 min-h-12 text-center text-mist sm:min-h-6" aria-live="polite">{line}</p>
        <form className="holo flex gap-2 p-2 focus-within:shadow-[0_0_34px_-8px_#00c8ff99]" onSubmit={(e) => { e.preventDefault(); send(text); }}><input ref={box} aria-label={t.placeholder} placeholder={t.placeholder} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 py-2 text-lg placeholder:text-soft focus-visible:outline-none" /><button type="submit" disabled={live || !p?.tasks.length} className="bg-blue px-5 font-medium text-on-blue hover:bg-blue-2 disabled:opacity-45">{t.send}</button></form>
        <div className="mt-3 flex flex-wrap justify-center gap-2">{t.samples.map(([l, s]) => <button key={l} type="button" disabled={live} onClick={() => { setText(s); send(s); }} className="border border-navy-3 px-3 py-1.5 text-sm text-mist hover:border-blue hover:text-ink disabled:opacity-45">{l}</button>)}</div>
        {live && <p className="mt-3 text-center text-sm text-soft">{t.slow}</p>}</div></section>
      <div ref={out} className="mx-auto max-w-5xl px-4">{done && r && <section className="holo unfold mt-10 p-5 sm:p-8" aria-label={t.result}><h2 className="text-2xl font-semibold">{t.done}</h2><p className="mt-1 text-sm text-amber">{t.fictional} {t.answerNote}</p><div lang="en" className="mt-5 max-w-prose space-y-2 text-[1.08rem] leading-relaxed">{r.summary.map((s, i) => <p key={i} className={i ? "text-ink/85" : "font-semibold"}>{s}</p>)}</div>
        <div className="mt-7 grid gap-8 md:grid-cols-2">{([[t.recs, r.recommendations.slice(0, 5).map((x) => [x.text, x.departments])], [t.risks, r.risks.slice(0, 5).map((x) => [x.text, [x.department]])]] as [string, [string, string[]][]][]).map(([h, l]) => <div key={h}><h3 className="mb-2 font-semibold text-blue">{h}</h3><ul lang="en" className="space-y-2.5">{l.map(([x, d], i) => <li key={i}>{x} <span className="text-sm text-soft">{d.join(", ")}</span></li>)}</ul></div>)}</div>
        <button type="button" className="link mt-7" onClick={() => { setRun(null); setText(""); box.current?.focus(); }}>{t.again}</button></section>}</div>
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-8"><h2 className="text-3xl font-semibold">{t.how}</h2><ol className="mt-7 grid gap-9 md:grid-cols-3">{t.steps.map(([h, b], i) => <li key={h} className="border-t border-blue/50 pt-4"><h3 className="text-lg font-semibold">{i + 1}. {h}</h3><p className="mt-2 leading-relaxed text-mist">{b}</p></li>)}</ol></section>
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-8"><h2 id="people" className="text-3xl font-semibold">{t.who}</h2><p className="mt-1 text-mist">{t.whoLead}</p><ul className="mt-7 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">{DEPARTMENTS.map((d) => <li key={d.slug} className="border-b border-line"><button type="button" onClick={() => pick(d.slug)} className="flex w-full gap-3 py-3 text-left hover:text-blue"><span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: SHIRT[d.slug] }} /><span><span className="font-semibold">{lang === "en" ? d.name : n[d.slug]}</span><span className="block text-mist">{t.jobs[d.slug]}</span></span></button></li>)}</ul></section>
      <section className="mx-auto my-24 max-w-6xl px-4 sm:px-8"><h2 className="text-3xl font-semibold">{t.limits}</h2><ul className="mt-5 max-w-prose space-y-2.5 text-lg text-mist">{t.limit.map((l) => <li key={l}>{l}</li>)}</ul>{configured && <a href="#/login" className="mt-8 inline-block bg-blue px-5 py-2.5 font-medium text-on-blue hover:bg-blue-2">{t.signUp}</a>}</section></main>
    {configured && <Suspense fallback={null}><PublicInfo tr={lang === "tr"} /></Suspense>}{tour && <Tour tr={lang === "tr"} steps={t.tour} onEnd={() => { localStorage.setItem("omnicorp.site.tour", "1"); setTour(false); }} />}
    <footer className="border-t border-line px-4 py-7 text-center text-sm text-soft">{t.foot} <button type="button" className="link" onClick={() => setTour(true)}>{t.again2}</button></footer>
    {slug && <Desk key={slug} slug={slug} lang={lang} tasks={o.tasks(slug)} onAssign={(a) => o.assign(slug, a)} onClose={close} data={<BrowserData o={o} slug={slug} lang={lang} />} />}</div>;
}
