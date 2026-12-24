import { answer, detectIntent, recommend, type Intent, type Recommendation } from "@engine";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { AssistantContent, ChatMessage, Conversation } from "@/data/store";
import { explain } from "@/data/live-store";
import { callFunction } from "@/lib/functions";
import { db } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { record } from "./activity";
import { DEPARTMENTS, DEPT_IDS, TOOL_DEPT, dept, forIntent, readDepartment, type Context, type DeptId, type Reading } from "./departments";

export type StageId = "received" | "analyzed" | "activated" | "working" | "collected" | "reported";
export const STAGES: StageId[] = ["received", "analyzed", "activated", "working", "collected", "reported"];
export interface Stage { state: "waiting" | "running" | "done" | "failed"; ms?: number }
/** The true state of one command. A stage turns "done" only after its work returned; the times are measured. */
export interface Run { question: string; stages: Record<StageId, Stage>; depts: { id: DeptId; state: "waiting" | "running" | "done"; reading?: Reading }[]; engine: "builtin" | "llm"; content?: AssistantContent; opened?: string; error?: string }

/** An AI account the business connected. The key itself never reaches the browser. */
export interface Connection { id: string; department: string; kind: "text" | "voice"; provider: "anthropic" | "openai" | "google" | "elevenlabs"; model: string; model_name: string; hint: string }

interface Commander {
  connections: Connection[]; accountOf: (dept: string, kind: Connection["kind"]) => Connection | undefined; refreshConnections: () => Promise<void>; removeConnection: (id: string) => Promise<void>; /** The general command line works with the CEO assistant's account. */ own: boolean;
  run: Run | null; busy: boolean; chat: ChatMessage[]; conversation: string | null; list: Conversation[]; llm: boolean; quota: { allowed: number; used: number } | null;
  recs: Recommendation[]; open: Recommendation[]; readings: Reading[]; scanned: boolean;
  ask: (text: string, o?: { builtin?: boolean; dept?: DeptId }) => Promise<void>; dismissRun: () => void; fresh: () => void; load: (id: string) => Promise<void>; remove: (id: string) => Promise<void>;
}
const Ctx = createContext<Commander | null>(null);
export const useCommander = () => useContext(Ctx)!;

/** Lets the browser draw the stage before the next piece of work starts. */
const paint = () => new Promise<void>((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))));
const norm = (s: string) => s.toLocaleLowerCase().replace(/[?!.…"']/g, " ").replace(/\s+/g, " ").trim();
const OPEN = /(^|\s)(open|show|go to|aç|göster|git|öffne|öffnen|zeig|zeige|gehe zu|abre|abrir|muestra|ir a|افتح|اعرض|اذهب إلى)(\s|$)/;
const PAGES: [string, string][] = [["financials", "financials"], ["products", "products"], ["customers", "customers"], ["cashflow", "cashflow"], ["sales", "sales"], ["expenses", "expenses"], ["import", "import"], ["reports", "reports"], ["settings", "settings"], ["help", "help"], ["recommendations", "recommendations"]];

export function CommanderProvider({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation(), w = useWorkspace(), nav = useNavigate(), { store, ledger, today, tasks, ds, base, decisions } = w;
  const [run, setRun] = useState<Run | null>(null), [chat, setChat] = useState<ChatMessage[]>([]), [conversation, setConversation] = useState<string | null>(null), [list, setList] = useState<Conversation[]>([]);
  const [llm, setLlm] = useState(false), [quota, setQuota] = useState<Commander["quota"]>(null), busy = useRef(false), [isBusy, setBusy] = useState(false);
  const recs = useMemo(() => recommend(ledger, today), [ledger, today]), open = useMemo(() => recs.filter((r) => !decisions[r.id]), [recs, decisions]);
  const ctx = useMemo<Context>(() => ({ ledger, today, tasks, recs: open }), [ledger, today, tasks, open]);

  // Reads every department once, and again when records change. This is what the core and the map display.
  const [readings, setReadings] = useState<Reading[]>([]), [scanned, setScanned] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      const out: Reading[] = [];
      for (const d of DEPARTMENTS) { await paint(); if (!live) return; out.push(readDepartment(d, ctx)); setReadings((old) => (out.length > old.length ? [...out] : old.map((r) => out.find((x) => x.id === r.id) ?? r))); }
      setScanned(true);
    })();
    return () => { live = false; };
  }, [ctx]);
  // One entry per department on the first pass; later passes only refresh the figures.
  const logged = useRef(false);
  useEffect(() => {
    if (!scanned || logged.current) return;
    logged.current = true;
    for (const r of readings) if (r.status !== "standby") record({ kind: "read", dept: r.id, key: r.findings.length ? "nx.act.readFound" : "nx.act.read", params: { figures: r.facts.length, findings: r.findings.length }, to: `departments/${r.id}` });
  }, [scanned, readings]);

  const [connections, setConnections] = useState<Connection[]>([]);
  const refreshConnections = useCallback(async () => {
    if (store.mode !== "live") return;
    const { data } = await db().from("ai_connections").select("id, department, kind, provider, model, model_name, hint").eq("business_id", ds.business.id).order("department");
    if (data) setConnections(data as Connection[]);
  }, [store.mode, ds.business.id]);
  useEffect(() => { void refreshConnections(); }, [refreshConnections]);
  const removeConnection = useCallback(async (id: string) => { const { error } = await db().rpc("connection_remove", { p_id: id }); if (error) throw explain(error); await refreshConnections(); }, [refreshConnections]);
  const accountOf = useCallback((d: string, kind: Connection["kind"]) => connections.find((c) => c.kind === kind && c.department === d) ?? connections.find((c) => c.kind === kind && c.department === "all"), [connections]);

  const refresh = useCallback(() => store.conversations().then(setList, () => undefined), [store]);
  const readQuota = useCallback(async () => { const { data } = await db().rpc("ai_quota", { p_business: ds.business.id }); if (data) setQuota(data); }, [ds.business.id]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (store.mode === "live") void callFunction<{ configured: boolean }>("ai-analyst", { action: "status" }).then((r) => { if (r.data?.configured) { setLlm(true); void readQuota(); } }); }, [store.mode, readQuota]);

  /** "open finance", "finans aç", or simply the name of a department or page. */
  const target = useCallback((text: string) => {
    const q = norm(text), bare = norm(q.replace(OPEN, " ")), verb = bare !== q;
    const names: [string, string][] = [...DEPT_IDS.map((id): [string, string] => [norm(t(`nx.dept.${id}`)), `departments/${id}`]), ...PAGES.map(([k, to]): [string, string] => [norm(t(`nav.${k}`)), to]), [norm(t("nx.nav.projects")), "projects"], [norm(t("nx.nav.departments")), "departments"], [norm(t("nx.nav.decisions")), "recommendations"]];
    return names.find(([n]) => bare === n)?.[1] ?? (verb ? names.filter(([n]) => bare.includes(n)).sort((a, b) => b[0].length - a[0].length)[0]?.[1] : undefined) ?? null;
  }, [t]);

  const ask = useCallback<Commander["ask"]>(async (text, o = {}) => {
    const question = text.trim();
    if (!question || busy.current) return;
    busy.current = true; setBusy(true);
    const useLlm = (llm || !!accountOf(o.dept ?? "ceo", "text")) && !o.builtin;
    let state: Run = { question, engine: useLlm ? "llm" : "builtin", depts: [], stages: Object.fromEntries(STAGES.map((s) => [s, { state: "waiting" }])) as Run["stages"] };
    const show = (p: Partial<Run>) => { state = { ...state, ...p }; setRun(state); };
    const stage = async <T,>(id: StageId, work: () => T | Promise<T>): Promise<T> => {
      show({ stages: { ...state.stages, [id]: { state: "running" } } });
      await paint();
      const from = performance.now();
      try { const r = await work(); show({ stages: { ...state.stages, [id]: { state: "done", ms: performance.now() - from } } }); return r; }
      catch (e) { show({ stages: { ...state.stages, [id]: { state: "failed", ms: performance.now() - from } } }); throw e; }
    };
    const read = async (ids: DeptId[]) => {
      for (const id of ids) {
        show({ depts: state.depts.map((d) => (d.id === id ? { ...d, state: "running" } : d)) });
        await paint();
        const reading = readDepartment(dept(id)!, ctx);
        show({ depts: state.depts.map((d) => (d.id === id ? { id, state: "done", reading } : d)) });
      }
    };
    try {
      await stage("received", () => undefined);
      const to = await stage("analyzed", () => target(question));
      if (to !== null) { show({ opened: to }); record({ kind: "question", dept: "ceo", key: "nx.act.opened", params: { question }, to }); nav(`${base}/${to}`); return; }
      if (!o.builtin) setChat((c) => [...c, { role: "user", text: question }]);

      let content: AssistantContent;
      if (useLlm) {
        // Which figures are needed is the model's choice, so the departments are known once it has answered.
        const r = await stage("working", () => callFunction<{ conversation_id: string; content: AssistantContent }>("ai-analyst", { business_id: ds.business.id, conversation_id: conversation, question: o.dept ? `[${t(`nx.dept.${o.dept}`)}] ${question}` : question, department: o.dept ?? "ceo", today, locale: i18n.language }));
        if (llm) void readQuota();
        if (!r.data) throw new Error(r.error);
        content = r.data.content;
        const used = [...new Set([...(o.dept ? [o.dept] : []), ...("tools" in content ? content.tools.map((x) => TOOL_DEPT[x.name]).filter(Boolean) : [])])];
        await stage("activated", () => show({ depts: used.map((id) => ({ id, state: "waiting" })) }));
        await stage("collected", () => read(used));
        setConversation(r.data.conversation_id);
      } else {
        const last = [...chat].reverse().find((m) => m.role === "assistant" && "answer" in m.content), before = last?.role === "assistant" && "answer" in last.content ? last.content.answer.intent : null;
        const intent = (detectIntent(question) ?? before) as Intent | null;
        const involved = await stage("activated", () => { const x = [...new Set([...(o.dept ? [o.dept] : []), ...(intent ? forIntent(intent).map((d) => d.id) : [])])]; show({ depts: x.map((id) => ({ id, state: "waiting" })) }); return x; });
        await stage("working", () => read(involved));
        content = await stage("collected", () => ({ answer: answer(ledger, today, question, before) }));
      }
      await stage("reported", async () => {
        setChat((c) => [...c, { role: "assistant", content }]);
        show({ content });
        if ("answer" in content) setConversation(await store.addTurn(conversation, question, content.answer));
      });
      record({ kind: "question", dept: state.depts[0]?.id ?? "ceo", key: "nx.act.answered", params: { question }, to: "analyst" });
      void refresh();
    } catch (e) {
      const code = e instanceof Error ? e.message : "other";
      show({ error: code });
      record({ kind: "failed", dept: "ceo", key: "nx.act.failed", params: { question } });
    } finally { busy.current = false; setBusy(false); }
  }, [llm, target, nav, base, ds.business.id, conversation, today, i18n.language, readQuota, chat, ctx, ledger, store, refresh, t, accountOf]);

  const fresh = useCallback(() => { setConversation(null); setChat([]); setRun(null); }, []);
  const load = useCallback(async (id: string) => { const m = await store.messages(id); setChat(m); setConversation(id); setRun(null); }, [store]);
  const remove = useCallback(async (id: string) => { await store.removeConversation(id); if (id === conversation) fresh(); await refresh(); }, [store, conversation, fresh, refresh]);
  const value = useMemo<Commander>(() => ({ connections, accountOf, refreshConnections, removeConnection, own: !!accountOf("ceo", "text"), run, busy: isBusy, chat, conversation, list, llm, quota, recs, open, readings, scanned, ask, dismissRun: () => setRun(null), fresh, load, remove }), [run, isBusy, chat, conversation, list, llm, quota, recs, open, readings, scanned, ask, fresh, load, remove, connections, accountOf, refreshConnections, removeConnection]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
