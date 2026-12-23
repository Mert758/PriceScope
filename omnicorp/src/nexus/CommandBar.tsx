import { useEffect, useState } from "react";
import { type CommandState, CommandOptions } from "../components/CommandBox.tsx";
import { Button } from "../components/ui.tsx";
import { useToast } from "../lib/app.tsx";
import { useVoice } from "./exchange.tsx";

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const tool = "grid size-10 shrink-0 place-items-center rounded text-mist transition-colors hover:bg-navy-2 hover:text-blue disabled:opacity-40";
/** The universal command input of the dark interface. */
export function CommandBar({ c, placeholder, onMood, templates }: { c: CommandState; placeholder: string; onMood?: (listening: boolean) => void; templates?: boolean }) {
  const toast = useToast(), [voice, setVoice] = useState(false), v = useVoice(c.setText, (t) => toast(t, true), voice, setVoice), go = () => { if (c.text.trim().length >= 3 && !c.send.isPending) c.send.mutate(); };
  useEffect(() => onMood?.(voice || c.text.length > 0), [voice, c.text, onMood]);
  useEffect(() => { const e = c.area.current; if (e) { e.style.height = "auto"; e.style.height = `${Math.min(e.scrollHeight, 160)}px`; } }, [c.text, c.area]);
  return <form className="w-full" onSubmit={(e) => { e.preventDefault(); go(); }}>
    {c.more && <div className="unfold mb-3 max-h-[50vh] overflow-y-auto bg-[#05080dee]"><CommandOptions c={c} /></div>}
    {templates && !c.text && !!c.templates.data?.length && c.canWrite && <div className="rail mb-2.5 flex gap-2 overflow-x-auto sm:justify-center">{c.templates.data.slice(0, 6).map((t) => <button key={t.id} type="button" className="whitespace-nowrap rounded border border-navy-3 px-3 py-1 text-sm text-mist hover:border-blue hover:text-ink" onClick={() => { c.pickTemplate(t); c.area.current?.focus(); }}>{t.name}</button>)}</div>}
    {!!c.docs.length && <ul className="mb-2 flex flex-wrap gap-2">{c.docs.map((d) => <li key={d.id}><button type="button" title="Remove from this command. The document stays in Company knowledge." className="rounded bg-tint px-2 py-1 text-sm text-blue" onClick={() => c.setDocs(c.docs.filter((x) => x.id !== d.id))}>{d.name} ×</button></li>)}</ul>}
    <div className="holo flex items-end gap-1 p-2 transition-shadow focus-within:shadow-[0_0_34px_-8px_#00c8ff99]">
      <button type="button" className={tool} disabled={!c.canWrite || c.uploading} aria-label={c.uploading ? "Reading documents" : "Attach documents"} title="Attach documents" onClick={() => c.file.current?.click()}><span className={c.uploading ? "working" : ""}><Icon d="M20 11.5 12 19.4a5 5 0 0 1-7-7l8.4-8.4a3.4 3.4 0 0 1 4.8 4.8L9.9 17a1.7 1.7 0 0 1-2.4-2.4l7.5-7.5" /></span></button>
      <button type="button" className={tool} aria-expanded={c.more} aria-label="Options and key numbers" title="Options and key numbers" onClick={() => c.setMore(!c.more)}><Icon d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" /></button>
      <textarea ref={c.area} rows={1} aria-label="Your command" maxLength={4000} disabled={!c.canWrite} value={c.text} onChange={(e) => c.setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} placeholder={c.canWrite ? placeholder : "Your role can read everything but not send commands."} className="min-w-0 flex-1 resize-none self-center bg-transparent px-2 py-2 text-base placeholder:whitespace-nowrap placeholder:text-soft sm:text-lg focus-visible:outline-none" />
      <button type="button" className={`${tool} ${voice ? "working !text-blue-2" : ""}`} disabled={!c.canWrite || !v.available} aria-pressed={voice} aria-label="Voice input" title={v.available ? "Voice input. Your browser's speech service turns it into text" : "This browser has no voice input. Chrome, Edge and Safari do"} onClick={v.toggle}><Icon d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></button>
      <Button kind="primary" type="submit" className="min-h-10" busy={c.send.isPending} disabled={!c.canWrite || c.uploading || c.text.trim().length < 3}>Send</Button>
    </div>
    <input ref={c.file} type="file" multiple hidden accept=".pdf,.docx,.xlsx,.csv,.txt" onChange={(e) => c.attach(e.target.files)} />
  </form>;
}
