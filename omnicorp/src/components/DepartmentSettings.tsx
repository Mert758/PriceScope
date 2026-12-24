import { useState } from "react";
import { byId } from "@engine/departments/index.ts";
import { supabase, useAction, useApp } from "../lib/app.tsx";
import type { Config, Priority } from "../lib/types.ts";
import { Connections } from "./Connections.tsx";
import { Button, Field, Form, Toggle } from "./ui.tsx";
export function useSaveConfig() {
  const { company } = useApp();
  return useAction(async (a: { id: number; patch: Partial<Config> }) => { const { error } = await supabase.from("department_configs").update(a.patch).eq("company_id", company.id).eq("department_id", a.id); if (error) throw new Error("The settings could not be saved."); }, { done: "Settings saved" });
}
export function DepartmentSettings({ id }: { id: number }) {
  const { config, isAdmin } = useApp(), c = config[id], save = useSaveConfig(), [instructions, set] = useState(c.instructions), [priority, setPriority] = useState<Priority>(c.default_priority);
  const row = (label: string, text: string, k: "enabled" | "share_findings" | "use_knowledge") => <div className="flex items-center justify-between gap-6 border-b border-line py-3.5"><div><p className="font-medium">{label}</p><p className="max-w-prose text-soft">{text}</p></div><Toggle label={label} checked={c[k]} disabled={!isAdmin || save.isPending} onChange={(v) => save.mutate({ id, patch: { [k]: v } })} /></div>;
  return <div className="max-w-2xl">{!isAdmin && <p className="mb-3 text-soft">Only owners and admins can change these settings.</p>}
    {row("Takes part in commands", "Switched off, the orchestrator plans without this department.", "enabled")}{row("Shares its findings", "Switched off, other departments work without this report and say so.", "share_findings")}{row("Reads company documents", "Switched off, it uses only its register and other departments.", "use_knowledge")}
    <h3 className="mb-2 mt-7 text-lg font-semibold">Own AI account</h3><Connections department={id} />
    <Form className="mt-7 space-y-4" onSubmit={() => save.mutate({ id, patch: { instructions, default_priority: priority } })}><Field label="Default priority"><select className="input max-w-48" disabled={!isAdmin} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select></Field>
      <Field label="Your instructions" hint="Used by the AI model when one is connected. The rule-based calculations do not change."><textarea className="input" rows={4} maxLength={2000} disabled={!isAdmin} value={instructions} onChange={(e) => set(e.target.value)} placeholder="For example: always compare with last year." /></Field>
      <div><p className="font-medium">Built-in profile</p><p className="max-w-prose text-soft">{byId[id].profile}</p></div>{isAdmin && <Button kind="primary" type="submit" busy={save.isPending}>Save settings</Button>}</Form></div>;
}
