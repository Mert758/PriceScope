import { AudioLines, BrainCircuit, Download, KeyRound, Plug } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { callFunction } from "@/lib/functions";
import { useWorkspace } from "@/lib/workspace";
import { useCommander, type Connection } from "@/nexus/commander";
import { DEPT_IDS } from "@/nexus/departments";
import { Badge, Button, Field, Loading, Modal, Notice, Panel, useFeedback } from "./ui";

type Provider = Connection["provider"];
const PROVIDERS: [Provider, string, string][] = [["elevenlabs", "ElevenLabs", "elevenlabs.io"], ["anthropic", "Anthropic (Claude)", "platform.claude.com"], ["openai", "OpenAI (GPT)", "platform.openai.com"], ["google", "Google (Gemini)", "aistudio.google.com"]];
const providerName = (p: Provider) => PROVIDERS.find((x) => x[0] === p)![1];
const kindOf = (p: Provider): Connection["kind"] => (p === "elevenlabs" ? "voice" : "text");
const CODES = ["own_key", "own_quota", "own_model", "own_busy", "own_down", "key_required", "not_connected", "subscription_required", "rate_limited", "not_allowed"];
const useExplain = () => { const { t } = useTranslation(); return (code: string) => t(CODES.includes(code) ? `own.err.${code}` : "err.save"); };
const useDeptName = () => { const { t } = useTranslation(); return (d: string) => t(d === "all" ? "own.all" : `nx.dept.${d}`); };

/** Key first: the provider confirms it and names the models or voices it may use. Only then can one be chosen. */
function ConnectForm({ start, onClose }: { start: { department: string; provider: Provider; current?: Connection }; onClose: () => void }) {
  const { t } = useTranslation(), { ds } = useWorkspace(), { refreshConnections, connections } = useCommander(), { toast } = useFeedback(), explain = useExplain(), name = useDeptName();
  const [department, setDepartment] = useState(start.department), [provider, setProvider] = useState(start.provider), [key, setKey] = useState(""), [list, setList] = useState<{ id: string; name: string; preview?: string }[] | null>(null), [model, setModel] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const kept = connections.find((c) => c.department === department && c.provider === provider), info = PROVIDERS.find((p) => p[0] === provider)!, chosen = list?.find((x) => x.id === model);
  const send = async (action: "check" | "connect") => {
    setBusy(true); setError(null);
    const r = await callFunction<{ options: { id: string; name: string; preview?: string }[] }>("connections", { action, business_id: ds.business.id, department, provider, key: key.trim(), model });
    setBusy(false);
    if (!r.data) return setError(r.error);
    if (action === "connect") { await refreshConnections(); toast(t("own.connected")); return onClose(); }
    setList(r.data.options); setModel(r.data.options.find((o) => o.id === kept?.model)?.id ?? r.data.options[0]?.id ?? "");
    if (!r.data.options.length) setError("own_model");
  };
  const again = () => { setList(null); setModel(""); setError(null); };
  return <Modal title={t("own.connect")} onClose={onClose}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(list ? "connect" : "check"); }}>
    <Field label={t("nx.department")}>{(a) => <select {...a} value={department} onChange={(e) => { setDepartment(e.target.value); again(); }}>{["all", ...DEPT_IDS].map((d) => <option key={d} value={d}>{name(d)}</option>)}</select>}</Field>
    <Field label={t("own.provider")} hint={t(provider === "elevenlabs" ? "own.aEleven" : "own.aText")}>{(a) => <select {...a} value={provider} onChange={(e) => { setProvider(e.target.value as Provider); setKey(""); again(); }}>{PROVIDERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>
    <Field label={t("own.key")} hint={kept ? t("own.keyKept", { hint: kept.hint }) : t("own.keyHint", { provider: info[2] })}>{(a) => <input {...a} dir="ltr" type="password" autoComplete="off" spellCheck={false} maxLength={400} value={key} onChange={(e) => { setKey(e.target.value); again(); }} />}</Field>
    {list && list.length > 0 && <Field label={t(kindOf(provider) === "voice" ? "own.pickVoice" : "own.model")}>{(a) => <select {...a} value={model} onChange={(e) => setModel(e.target.value)}>{list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</Field>}
    {chosen?.preview && <audio key={chosen.id} controls preload="none" src={chosen.preview} className="h-10 w-full" />}
    {error && <Notice tone="bad">{explain(error)}</Notice>}
    <div className="flex justify-end gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy} disabled={list ? !model : !key.trim() && !kept}>{t(list ? "own.save" : "own.check")}</Button></div>
  </form></Modal>;
}

const useManage = () => { const { store, role, active } = useWorkspace(); return store.mode === "live" && active && (role === "owner" || role === "admin"); };

/** Settings: every connected account of the business. */
export function ConnectionSettings() {
  const { t } = useTranslation(), { store } = useWorkspace(), { connections, removeConnection } = useCommander(), { attempt, confirm } = useFeedback(), can = useManage(), name = useDeptName(), [edit, setEdit] = useState<Parameters<typeof ConnectForm>[0]["start"] | null>(null);
  return <><Panel title={t("own.title")} note={t("own.note")} action={can && <Button size="sm" onClick={() => setEdit({ department: "marketing", provider: "elevenlabs" })}><Plug size={16} aria-hidden />{t("own.connect")}</Button>}>
    {store.mode === "demo" ? <Notice>{t("own.demo")}</Notice> : !can && <Notice>{t("own.managers")}</Notice>}
    {connections.length ? <ul className="divide-y divide-line">{connections.map((c) => { const I = c.kind === "voice" ? AudioLines : BrainCircuit; return <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><I size={20} aria-hidden className="text-accent" /><div className="min-w-0 flex-1"><p className="font-medium">{name(c.department)}</p><p className="text-sm break-words text-soft">{providerName(c.provider)}, {c.model_name} <span dir="ltr" className="text-muted">(…{c.hint})</span></p></div><Badge tone="good">{t(`own.${c.kind}`)}</Badge>
      {can && <span className="flex gap-1"><Button size="sm" kind="secondary" onClick={() => setEdit({ department: c.department, provider: c.provider, current: c })}>{t("own.change")}</Button><Button size="sm" kind="ghost" onClick={async () => { if (await confirm(t("own.removeQ"), t("own.remove"))) await attempt(() => removeConnection(c.id), t("common.deleted")); }}>{t("own.remove")}</Button></span>}</li>; })}</ul> : store.mode === "live" && <p className={can ? "text-muted" : "mt-3 text-muted"}>{t("own.none")}</p>}
  </Panel>{edit && <ConnectForm start={edit} onClose={() => setEdit(null)} />}</>;
}

/** Inside a department: which accounts it works with, and the way to connect one. */
export function DepartmentAccounts({ dept }: { dept: string }) {
  const { t } = useTranslation(), { store } = useWorkspace(), { accountOf } = useCommander(), can = useManage(), [edit, setEdit] = useState<Provider | null>(null);
  return <Panel title={t("own.ownLabel")}>
    <ul className="space-y-4">{(["text", "voice"] as const).map((k) => { const c = accountOf(dept, k), I = k === "voice" ? AudioLines : BrainCircuit; return <li key={k} className="flex gap-3"><I size={19} aria-hidden className="mt-0.5 shrink-0 text-accent" /><div className="min-w-0"><p className="font-medium">{t(`own.${k}`)}</p><p className="text-sm break-words text-soft">{c ? <>{providerName(c.provider)}, {c.model_name}{c.department === "all" && <span className="text-muted"> ({t("own.viaAll")})</span>}</> : t(k === "voice" ? "own.noVoice" : "own.noText")}</p>
      {can && <Button size="sm" kind="secondary" className="mt-2" onClick={() => setEdit(k === "voice" ? "elevenlabs" : c?.provider ?? "anthropic")}><KeyRound size={15} aria-hidden />{t(c?.department === dept ? "own.change" : "own.connect")}</Button>}</div></li>; })}</ul>
    {store.mode === "demo" && <p className="mt-4 text-sm text-muted">{t("own.demo")}</p>}
    {edit && <ConnectForm start={{ department: dept, provider: edit }} onClose={() => setEdit(null)} />}
  </Panel>;
}

/** Turns a text into speech with the department's own voice. Shown only when one is connected. */
export function VoiceStudio({ dept }: { dept: string }) {
  const { t } = useTranslation(), { ds, canEdit } = useWorkspace(), { accountOf, chat } = useCommander(), explain = useExplain(), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [sound, setSound] = useState<string | null>(null);
  useEffect(() => () => { if (sound) URL.revokeObjectURL(sound); }, [sound]);
  const voice = accountOf(dept, "voice"), last = [...chat].reverse().find((m) => m.role === "assistant" && "text" in m.content), answer = last?.role === "assistant" && "text" in last.content ? last.content.text.replace(/\*\*/g, "") : "";
  if (!voice || !canEdit) return null;
  const create = async () => {
    setBusy(true); setError(null);
    const r = await callFunction<{ audio: string }>("connections", { action: "speak", business_id: ds.business.id, department: dept, text: text.trim() });
    setBusy(false);
    if (r.data) setSound(URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data.audio), (c) => c.charCodeAt(0))], { type: "audio/mpeg" }))); else setError(r.error);
  };
  return <Panel title={t("own.studio")} note={t("own.studioNote")}><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
    <Field label={t("own.studioText")} hint={t("own.count", { n: text.length })}>{(a) => <textarea {...a} rows={4} maxLength={2500} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
    <div className="flex flex-wrap items-center gap-2"><Button type="submit" busy={busy} disabled={!text.trim()}><AudioLines size={17} aria-hidden />{t("own.speak")}</Button>{answer && <Button kind="secondary" onClick={() => setText(answer.slice(0, 2500))}>{t("own.studioUse")}</Button>}</div>
    {error && <Notice tone="bad">{explain(error)}</Notice>}{busy && <Loading />}
    {sound && !busy && <div className="flex flex-wrap items-center gap-3"><audio controls src={sound} className="h-10 min-w-0 flex-1" /><a href={sound} download={`${dept}.mp3`} className="link inline-flex items-center gap-1.5"><Download size={16} aria-hidden />{t("own.download")}</a></div>}
  </form></Panel>;
}
