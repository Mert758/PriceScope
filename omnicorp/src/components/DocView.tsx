import { type Doc, docText } from "@engine/jobs.ts";
import { type ReactNode, useState } from "react";
import { Button } from "./ui.tsx";
/** A finished piece of work: read it, copy it, or save it. */
export function DocView({ doc, tr, children }: { doc: Doc; tr?: boolean; children?: ReactNode }) {
  const [copied, setCopied] = useState(false), text = docText(doc);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { save(); } };
  const save = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" })); a.download = `${doc.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 60)}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return <article lang={doc.lang} className="border border-line bg-surface p-4 sm:p-5"><h4 className="text-lg font-semibold">{doc.title}</h4>{doc.by === "ai" && <p className="mt-1 text-sm text-amber">{tr ? "AI modeli yazdı. Kullanmadan önce kontrol edin." : "Written by the AI model. Check it before use."}</p>}
    <div className="mt-3 space-y-2.5">{doc.lines.map((l, i) => "h" in l ? <h5 key={i} className="pt-2 font-semibold">{l.h}</h5> : "p" in l ? <p key={i} className="whitespace-pre-line leading-relaxed">{l.p}</p> : "li" in l ? <p key={i} className="border-l-2 border-blue/50 pl-3">{l.li}</p> : "todo" in l ? <p key={i} className="flex gap-2.5"><span aria-hidden className="mt-1 size-3.5 shrink-0 border border-soft" />{l.todo}</p> : <div key={i} className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-soft">{l.table.head.map((h, k) => <th key={k} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr></thead><tbody>{l.table.rows.map((r, k) => <tr key={k} className="border-b border-line">{r.map((c, m) => <td key={m} className="py-1.5 pr-3 align-top">{c}</td>)}</tr>)}</tbody></table></div>)}</div>
    <div className="mt-4 flex gap-2"><Button onClick={copy}>{copied ? (tr ? "Kopyalandı" : "Copied") : tr ? "Kopyala" : "Copy"}</Button><Button onClick={save}>{tr ? "Dosya olarak indir" : "Download"}</Button></div>{children}</article>;
}
