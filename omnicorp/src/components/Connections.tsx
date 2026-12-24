import { useState } from "react";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { supabase, useAction, useApp, useRows } from "../lib/app.tsx";
import { call } from "../lib/supabase.ts";
import { Button, Confirm, deptName, Field, Form, Load, Modal } from "./ui.tsx";
export interface Connection { id: string; department_id: number | null; kind: "text" | "voice"; provider: string; model: string; model_name: string; hint: string }
const NAME: Record<string, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI (ChatGPT)", google: "Google (Gemini)", elevenlabs: "ElevenLabs (voices)" };
const WHERE: Record<string, string> = { anthropic: "https://platform.claude.com/settings/keys", openai: "https://platform.openai.com/api-keys", google: "https://aistudio.google.com/apikey", elevenlabs: "https://elevenlabs.io/app/settings/api-keys" };
export const useConnections = () => useRows<Connection[]>(["connections"], (c) => supabase.from("ai_connections").select("id, department_id, kind, provider, model, model_name, hint").eq("company_id", c).order("department_id", { nullsFirst: true }));
/** Own AI accounts. `department` narrows the list to one department. */
export function Connections({ department }: { department?: number }) {
  const { isAdmin, canWrite } = useApp(), q = useConnections(), [edit, setEdit] = useState<Connection | "new" | null>(null), [drop, setDrop] = useState<Connection | null>(null);
  const remove = useAction(async () => { const { error } = await supabase.from("ai_connections").delete().eq("id", drop!.id); if (error) throw new Error("The account could not be removed."); }, { done: "Account removed. The key was deleted", then: () => setDrop(null) });
  return <div><p className="max-w-prose text-soft">Text accounts write analysis and finished work. An ElevenLabs account turns a finished text into a voice recording. You pay the service directly; a department's own account comes before one for all departments.</p>
    <Load q={q} what="the accounts">{(all) => { const list = all.filter((c) => department === undefined || c.department_id === department || c.department_id === null); return list.length ? <ul className="mt-4 divide-y divide-line border-y border-line">{list.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{c.department_id ? deptName(c.department_id) : "All departments"}: {NAME[c.provider]}</p><p className="text-sm text-soft">{c.model_name}, key ending in {c.hint}</p></div>{isAdmin && <span><button type="button" className="link" onClick={() => setEdit(c)}>Change</button><button type="button" className="ml-4 text-red hover:underline" onClick={() => setDrop(c)}>Remove</button></span>}</li>)}</ul> : <p className="mt-4">No own account is connected.</p>; }}</Load>
    {isAdmin ? <Button className="mt-4" disabled={!canWrite} onClick={() => setEdit("new")}>Connect an account</Button> : <p className="mt-3 text-sm text-soft">Owners and admins can connect accounts.</p>}
    {edit && <Connect old={edit === "new" ? null : edit} department={department} onClose={() => setEdit(null)} />}
    {drop && <Confirm title="Remove this account?" text="The stored key is deleted. The department works with the next available account, or with fixed rules." action="Remove account" busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setDrop(null)} />}</div>;
}
function Connect({ old, department, onClose }: { old: Connection | null; department?: number; onClose: () => void }) {
  const { company } = useApp(), [provider, setProvider] = useState(old?.provider ?? "anthropic"), [dept, setDept] = useState(String(old ? old.department_id ?? "" : department ?? "")), [key, setKey] = useState(""), [list, setList] = useState<{ id: string; name: string }[] | null>(null), [model, setModel] = useState(old?.model ?? ""), voice = provider === "elevenlabs";
  const body = { company_id: company.id, department_id: dept ? Number(dept) : null, provider, key }, check = useAction(() => call<{ options: { id: string; name: string }[] }>("connections", { action: "check", ...body }), { then: (r) => { setList(r.options); setModel(r.options.some((o) => o.id === model) ? model : r.options[0].id); } });
  const save = useAction(() => call("connections", { action: "connect", ...body, model }), { done: "Account connected", then: onClose }), reset = () => setList(null);
  return <Modal title={old ? "Change account" : "Connect your own account"} onClose={onClose}><Form className="space-y-4" onSubmit={() => (list ? save : check).mutate()}>
    <Field label="Service"><select className="input" value={provider} disabled={!!old} onChange={(e) => { setProvider(e.target.value); reset(); }}>{Object.entries(NAME).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
    <Field label="For"><select className="input" value={dept} disabled={!!old} onChange={(e) => { setDept(e.target.value); reset(); }}><option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
    <Field label="Your key" hint={old ? `Leave empty to keep the key ending in ${old.hint}.` : "Checked with the service, then stored encrypted. Nobody can read it again, not even you."}><input className="input" type="password" autoComplete="off" value={key} onChange={(e) => { setKey(e.target.value.trim()); reset(); }} /></Field>
    <p className="text-sm"><a className="link" href={WHERE[provider]} target="_blank" rel="noreferrer">Create a key at {NAME[provider].split(" ")[0]}</a></p>
    {list && <Field label={voice ? "Voice" : "Model"}><select className="input" value={model} onChange={(e) => setModel(e.target.value)}>{list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
    <div className="flex justify-end"><Button kind="primary" type="submit" busy={check.isPending || save.isPending} disabled={!list && !key && !old}>{list ? "Save account" : "Check the key"}</Button></div></Form></Modal>;
}
