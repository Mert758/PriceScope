import { CalendarClock, ExternalLink, ImagePlus, Plug, RefreshCw, Send, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { explain } from "@/data/live-store";
import { callFunction } from "@/lib/functions";
import { db } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "@/nexus/commander";
import { Badge, Button, Check, Field, IconButton, Modal, Notice, Panel, useFeedback, type Tone } from "./ui";

interface Channel { id: string; network: string; name: string; kind: string; ready: boolean }
interface Connection { id: string; provider: "buffer" | "telegram"; name: string; hint: string; channels: Channel[] }
interface Post { id: string; network: string; channel: string; body: string; status: "accepted" | "scheduled" | "sent" | "failed"; error: string | null; link: string | null; due_at: string | null; created_at: string }
const NETWORK: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", linkedin: "LinkedIn", twitter: "X", threads: "Threads", bluesky: "Bluesky", mastodon: "Mastodon", youtube: "YouTube", pinterest: "Pinterest", googlebusiness: "Google Business", google: "Google Business", google_business: "Google Business", startpage: "Start Page", telegram: "Telegram" };
/** Characters a network accepts. The person is told before sending, not by an error afterwards. */
const LIMIT: Record<string, number> = { twitter: 280, bluesky: 300, threads: 500, mastodon: 500, instagram: 2200, tiktok: 2200, linkedin: 3000, telegram: 4096 };
const NEEDS_IMAGE = ["instagram", "tiktok"];
const CODES = ["social_key", "social_channel", "social_down", "social_refused", "social_empty", "social_image", "social_later", "social_long", "social_when", "subscription_required", "rate_limited", "not_allowed"];
const useSay = () => { const { t } = useTranslation(); return (code: string) => { const [c, ...more] = code.split(": "); return CODES.includes(c) ? [t(c.startsWith("social_") ? `social.err.${c.slice(7)}` : `own.err.${c}`), more.join(": ")].filter(Boolean).join(" ") : t("err.save"); }; };

interface Social { connections: Connection[]; posts: Post[]; refresh: () => Promise<void> }
const Ctx = createContext<Social>({ connections: [], posts: [], refresh: async () => {} });
export function SocialProvider({ children }: { children: ReactNode }) {
  const { store, ds } = useWorkspace(), id = ds.business.id, [connections, setConnections] = useState<Connection[]>([]), [posts, setPosts] = useState<Post[]>([]);
  const refresh = useCallback(async () => {
    if (store.mode !== "live") return;
    const [a, b] = await Promise.all([db().from("social_connections").select("id, provider, name, hint, channels").eq("business_id", id).order("name"), db().from("social_posts").select("id, network, channel, body, status, error, link, due_at, created_at").eq("business_id", id).order("created_at", { ascending: false }).limit(50)]);
    if (a.data) setConnections(a.data as Connection[]);
    if (b.data) setPosts(b.data as Post[]);
  }, [store.mode, id]);
  useEffect(() => { void refresh(); }, [refresh]);
  return <Ctx.Provider value={useMemo(() => ({ connections, posts, refresh }), [connections, posts, refresh])}>{children}</Ctx.Provider>;
}

function ConnectForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(), { ds } = useWorkspace(), { refresh } = useContext(Ctx), { toast } = useFeedback(), say = useSay(), [provider, setProvider] = useState<Connection["provider"]>("buffer"), [key, setKey] = useState(""), [channel, setChannel] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), buffer = provider === "buffer";
  const send = async () => {
    setBusy(true); setError(null);
    const r = await callFunction<{ channels: number }>("social", { action: "connect", business_id: ds.business.id, provider, key: key.trim(), channel: channel.trim() });
    setBusy(false);
    if (!r.data) return setError(r.error);
    await refresh(); toast(t("social.connected", { n: r.data.channels })); onClose();
  };
  return <Modal title={t("social.connect")} onClose={onClose}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
    <Field label={t("social.where")}>{(a) => <select {...a} value={provider} onChange={(e) => { setProvider(e.target.value as Connection["provider"]); setKey(""); setError(null); }}><option value="buffer">Instagram, Facebook, TikTok, LinkedIn, X, Threads (Buffer)</option><option value="telegram">Telegram</option></select>}</Field>
    <ol className="list-decimal space-y-1.5 ps-5 text-[15px] text-soft">{[1, 2, 3].map((n) => <li key={n}>{t(`social.${provider}${n}`)}</li>)}</ol>
    <p className="text-sm"><a className="link" href={buffer ? "https://publish.buffer.com/settings/api" : "https://t.me/BotFather"} target="_blank" rel="noopener noreferrer">{buffer ? "publish.buffer.com" : "@BotFather"}</a></p>
    <Field label={t(buffer ? "own.key" : "social.token")}>{(a) => <input {...a} dir="ltr" type="password" autoComplete="off" spellCheck={false} maxLength={400} value={key} onChange={(e) => { setKey(e.target.value); setError(null); }} />}</Field>
    {!buffer && <Field label={t("social.channel")}>{(a) => <input {...a} dir="ltr" placeholder="@kanal" maxLength={80} value={channel} onChange={(e) => { setChannel(e.target.value); setError(null); }} />}</Field>}
    {error && <Notice tone="bad">{say(error)}</Notice>}
    <div className="flex justify-end gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy} disabled={!key.trim() || (!buffer && !channel.trim())}>{t("own.save")}</Button></div>
  </form></Modal>;
}

/** The connected accounts, and the way to connect one. */
export function SocialAccounts() {
  const { t } = useTranslation(), { store, role, active, ds, canEdit } = useWorkspace(), { connections, refresh } = useContext(Ctx), { attempt, confirm, toast } = useFeedback(), say = useSay(), [adding, setAdding] = useState(false), [busy, setBusy] = useState("");
  const live = store.mode === "live", can = live && active && (role === "owner" || role === "admin");
  const reload = async (id: string) => { setBusy(id); const r = await callFunction<{ refreshed: boolean }>("social", { action: "refresh", business_id: ds.business.id, id }); setBusy(""); if (!r.data) return toast(say(r.error), true); await refresh(); toast(t("common.saved")); };
  return <Panel title={t("social.accounts")} note={t("social.note")} action={can && <Button size="sm" onClick={() => setAdding(true)}><Plug size={16} aria-hidden />{t("social.connect")}</Button>}>
    {!live ? <Notice>{t("social.demo")}</Notice> : !can && <Notice>{t("own.managers")}</Notice>}
    {connections.length ? <ul className="divide-y divide-line">{connections.map((c) => <li key={c.id} className="py-3"><div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 font-medium">{c.provider === "buffer" ? "Buffer" : "Telegram"}, {c.name} <span dir="ltr" className="text-sm font-normal text-muted">(…{c.hint})</span></p>
      {c.provider === "buffer" && canEdit && <IconButton label={t("social.refresh")} icon={RefreshCw} disabled={busy === c.id} onClick={() => void reload(c.id)} />}{can && <Button size="sm" kind="ghost" onClick={async () => { if (await confirm(t("own.removeQ"), t("own.remove"))) { await attempt(async () => { const { error } = await db().rpc("social_remove", { p_id: c.id }); if (error) throw explain(error); }, t("common.deleted")); await refresh(); } }}>{t("own.remove")}</Button>}</div>
      <ul className="mt-2 flex flex-wrap gap-2">{c.channels.map((x) => <li key={x.id} className="inline-flex items-center gap-2 rounded-lg border border-line2 px-2.5 py-1 text-sm"><strong className="font-semibold">{NETWORK[x.network] ?? x.network}</strong><span className="max-w-44 truncate">{x.name}</span>{!x.ready && <Badge tone="warn">{t("social.notReady")}</Badge>}</li>)}</ul></li>)}</ul> : live && <p className={can ? "text-muted" : "mt-3 text-muted"}>{t("own.none")}</p>}
    {adding && <ConnectForm onClose={() => setAdding(false)} />}
  </Panel>;
}

/** Writes one post for several accounts. It leaves only after the person confirms the list of accounts. */
export function SocialComposer() {
  const { t } = useTranslation(), { ds, canEdit } = useWorkspace(), { chat } = useCommander(), { connections, refresh } = useContext(Ctx), { confirm, attempt, toast } = useFeedback(), say = useSay();
  const [text, setText] = useState(""), [picked, setPicked] = useState<string[]>([]), [image, setImage] = useState<{ file: File; url: string } | null>(null), [when, setWhen] = useState(""), [busy, setBusy] = useState(false), [result, setResult] = useState<{ network: string; channel: string; status: Post["status"]; error?: string }[] | null>(null);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  const all = connections.flatMap((c) => c.channels.filter((x) => x.ready).map((x) => ({ ...x, key: `${c.id}|${x.id}`, connection: c.id, telegram: c.provider === "telegram" })));
  if (!all.length || !canEdit) return null;
  const last = [...chat].reverse().find((m) => m.role === "assistant" && "text" in m.content), answer = last?.role === "assistant" && "text" in last.content ? last.content.text.replace(/\*\*/g, "") : "";
  const problem = (c: (typeof all)[number]): string | null => { const max = c.telegram && image ? 1024 : LIMIT[c.network]; return NEEDS_IMAGE.includes(c.network) && !image ? t("social.err.image") : when && c.telegram ? t("social.err.later") : max && text.length > max ? t("social.tooLong", { n: text.length, max }) : null; };
  const chosen = all.filter((c) => picked.includes(c.key)), blocked = chosen.some((c) => problem(c));
  const publish = async () => {
    const names = chosen.map((c) => `${NETWORK[c.network] ?? c.network} (${c.name})`).join(", ");
    if (!(await confirm(t(when ? "social.askLater" : "social.askNow", { names }), t(when ? "social.schedule" : "social.publish")))) return;
    setBusy(true); setResult(null);
    const path = image ? await attempt(async () => { const p = `${ds.business.id}/${crypto.randomUUID()}.${image.file.type === "image/png" ? "png" : "jpg"}`, { error } = await db().storage.from("social").upload(p, image.file, { contentType: image.file.type }); if (error) throw explain(error); return p; }) : null;
    if (image && !path) { setBusy(false); return; }
    const r = await callFunction<{ results: NonNullable<typeof result> }>("social", { action: "publish", business_id: ds.business.id, text: text.trim(), image: path, due_at: when ? new Date(when).toISOString() : null, targets: chosen.map((c) => ({ connection: c.connection, channel: c.id })) });
    setBusy(false); await refresh();
    if (!r.data) return toast(say(r.error), true);
    setResult(r.data.results);
    if (r.data.results.every((x) => x.status !== "failed")) { setText(""); setImage(null); setWhen(""); }
  };
  return <Panel title={t("social.write")} note={t("social.writeNote")}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void publish(); }}>
    <Field label={t("social.text")} hint={String(text.length)}>{(a) => <textarea {...a} rows={5} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
    <div className="flex flex-wrap items-center gap-2">
      {answer && <Button size="sm" kind="secondary" onClick={() => setText(answer.slice(0, 5000))}>{t("own.studioUse")}</Button>}
      <label className="inline-flex min-h-8 items-center gap-2 rounded-lg border border-line2 px-3 text-sm font-medium focus-within:outline-2 focus-within:outline-accent hover:bg-sunken"><ImagePlus size={16} aria-hidden />{t("social.image")}<input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (!["image/jpeg", "image/png"].includes(f.type) || f.size > 5_242_880) return toast(t("social.imageBad"), true); setImage({ file: f, url: URL.createObjectURL(f) }); }} /></label>
      {image && <span className="relative"><img src={image.url} alt={image.file.name} className="size-16 rounded-lg border border-line object-cover" /><IconButton label={`${t("common.delete")}: ${image.file.name}`} icon={X} className="absolute -end-2 -top-2 size-6! rounded-full border border-line2 bg-surface" onClick={() => setImage(null)} /></span>}
    </div>
    <fieldset><legend className="mb-1 text-sm font-medium">{t("social.targets")}</legend><ul className="space-y-1">{all.map((c) => { const on = picked.includes(c.key), p = on ? problem(c) : null; return <li key={c.key}><Check checked={on} onChange={(v) => setPicked(v ? [...picked, c.key] : picked.filter((x) => x !== c.key))} label={<><strong className="font-semibold">{NETWORK[c.network] ?? c.network}</strong> {c.name}{p && <span className="block text-neg">{p}</span>}</>} /></li>; })}</ul></fieldset>
    <Field label={`${t("social.when")} (${t("common.optional")})`} className="max-w-xs">{(a) => <input {...a} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
    <Button type="submit" busy={busy} disabled={!text.trim() || !chosen.length || blocked}>{when ? <CalendarClock size={17} aria-hidden /> : <Send size={17} aria-hidden />}{t(when ? "social.schedule" : "social.publish")}</Button>
    {result && <ul role="status" className="space-y-2">{result.map((r, i) => <li key={i} className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={TONE[r.status]}>{t(`social.st.${r.status}`)}</Badge><span>{NETWORK[r.network] ?? r.network}, {r.channel}</span>{r.error && <span className="basis-full text-neg">{say(r.error)}</span>}</li>)}</ul>}
  </form></Panel>;
}
const TONE: Record<Post["status"], Tone> = { accepted: "info", scheduled: "info", sent: "good", failed: "bad" };

export function SocialPosts() {
  const { t, i18n } = useTranslation(), { posts } = useContext(Ctx), say = useSay(), date = (s: string) => new Date(s).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  if (!posts.length) return null;
  return <Panel title={t("social.history")}><ul className="divide-y divide-line">{posts.map((p) => <li key={p.id} className="py-3"><div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={TONE[p.status]}>{t(`social.st.${p.status}`)}</Badge><strong className="font-semibold">{NETWORK[p.network] ?? p.network}</strong><span>{p.channel}</span><span className="ms-auto text-muted">{date(p.due_at ?? p.created_at)}</span></div><p className="mt-1 line-clamp-3 max-w-prose break-words whitespace-pre-wrap">{p.body}</p>{p.error && <p className="mt-1 text-sm break-words text-neg">{say(p.error)}</p>}{p.link && <a className="link mt-1 inline-flex items-center gap-1.5 text-sm" href={p.link} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden />{t("social.open")}</a>}</li>)}</ul></Panel>;
}
