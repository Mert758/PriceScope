import { type Doc } from "@engine/jobs.ts";
import { useEffect, useState } from "react";
import { useApp, useToast } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import { useConnections } from "./Connections.tsx";
import { Button } from "./ui.tsx";
/** Turns a finished text into a recording with the department's own ElevenLabs account. Shown only when one is connected. */
export function Voice({ doc, department }: { doc: Doc; department: number }) {
  const { company, canWrite } = useApp(), q = useConnections(), toast = useToast(), [url, setUrl] = useState(""), [busy, setBusy] = useState(false); useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!q.data?.some((c) => c.kind === "voice" && (c.department_id === department || c.department_id === null)) || !canWrite) return null;
  const text = doc.lines.flatMap((l) => ("p" in l ? [l.p] : "h" in l ? [l.h] : [])).join("\n\n");
  const make = async () => { setBusy(true); try { const r = await call<{ audio: string }>("connections", { action: "speak", company_id: company.id, department_id: department, text }); setUrl(URL.createObjectURL(new Blob([Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0))], { type: "audio/mpeg" }))); } catch (e) { toast((e as Error).message, true); } setBusy(false); };
  return <div className="mt-3">{url ? <><audio controls src={url} className="w-full" /><a className="link text-sm" href={url} download={`${doc.title.slice(0, 50)}.mp3`}>Download MP3</a></> : <Button busy={busy} disabled={text.length > 2500} title={text.length > 2500 ? "A recording can have up to 2,500 characters" : undefined} onClick={make}>Make a voice recording</Button>}</div>;
}
