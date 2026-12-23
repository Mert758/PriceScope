import { INTENTS, answer, type Intent } from "@engine";
import { ArrowUp, MessageSquarePlus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AssistantMessage } from "@/components/answer";
import { Button, IconButton, Notice, PageHead, cx, useFeedback } from "@/components/ui";
import type { AssistantContent, ChatMessage, Conversation } from "@/data/store";
import { callFunction } from "@/lib/functions";
import { db } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";

export default function Analyst() {
  const { t, i18n } = useTranslation(), { store, ledger, today, fmt, ds } = useWorkspace(), { attempt, confirm } = useFeedback();
  const [list, setList] = useState<Conversation[]>([]), [id, setId] = useState<string | null>(null), [chat, setChat] = useState<ChatMessage[]>([]), [q, setQ] = useState(""), [busy, setBusy] = useState(false);
  const [llm, setLlm] = useState(false), [quota, setQuota] = useState<{ allowed: number; used: number } | null>(null), [failed, setFailed] = useState<{ code: string; question: string } | null>(null);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const live = store.mode === "live";

  const refresh = useCallback(() => store.conversations().then(setList, () => undefined), [store]);
  const readQuota = useCallback(async () => { const { data } = await db().rpc("ai_quota", { p_business: ds.business.id }); if (data) setQuota(data); }, [ds.business.id]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (live) void callFunction<{ configured: boolean }>("ai-analyst", { action: "status" }).then((r) => { if (r.data?.configured) { setLlm(true); void readQuota(); } }); }, [live, readQuota]);
  useEffect(() => { if (chat.length) end.current?.scrollIntoView({ block: "end" }); }, [chat, busy]);

  const builtin = async (question: string) => {
    const last = [...chat].reverse().find((m): m is { role: "assistant"; content: Extract<AssistantContent, { answer: unknown }> } => m.role === "assistant" && "answer" in m.content);
    const a = answer(ledger, today, question, (last?.content.answer.intent as Intent | undefined) ?? null);
    setChat((c) => [...c, { role: "assistant", content: { answer: a } }]);
    const cid = await attempt(() => store.addTurn(id, question, a));
    if (cid) { setId(cid); void refresh(); }
  };
  const ask = async (text: string, forceBuiltin = false) => {
    const question = text.trim();
    if (!question || busy) return;
    setQ(""); setFailed(null); setBusy(true);
    if (!forceBuiltin) setChat((c) => [...c, { role: "user", text: question }]);
    if (!llm || forceBuiltin) await builtin(question);
    else {
      const r = await callFunction<{ conversation_id: string; content: AssistantContent }>("ai-analyst", { business_id: ds.business.id, conversation_id: id, question, today, locale: i18n.language });
      if (r.data) { setChat((c) => [...c, { role: "assistant", content: r.data!.content }]); setId(r.data.conversation_id); void refresh(); }
      else setFailed({ code: r.error, question });
      void readQuota();
    }
    setBusy(false);
    box.current?.focus();
  };
  const fresh = () => { setId(null); setChat([]); setFailed(null); box.current?.focus(); };
  const suggestions = <ul className="flex flex-wrap gap-2">{INTENTS.slice(0, 8).map((k) => <li key={k}><button type="button" disabled={busy} className="rounded-lg border border-line2 bg-surface px-3 py-1.5 text-start text-sm hover:border-accent hover:text-link" onClick={() => void ask(t(`ai.q.${k}`))}>{t(`ai.q.${k}`)}</button></li>)}</ul>;
  const lastAnswer = chat[chat.length - 1], lost = lastAnswer?.role === "assistant" && "answer" in lastAnswer.content && !lastAnswer.content.answer.intent;

  return (
    <>
      <PageHead title={t("ai.title")}><Button kind="secondary" onClick={fresh}><MessageSquarePlus size={17} aria-hidden />{t("ai.newChat")}</Button></PageHead>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section className="panel flex min-h-[66dvh] flex-col">
          <div className="flex-1 space-y-6 p-5" aria-live="polite">
            {!llm && <Notice><strong className="font-semibold">{t("ai.builtin")}.</strong> {t("ai.builtinNote")}</Notice>}
            {!chat.length && <div className="pt-8 pb-4"><h2 className="text-xl">{t("ai.hello")}</h2><p className="mt-1 mb-5 text-muted">{t("ai.helloBody")}</p>{suggestions}</div>}
            {chat.map((m, i) => m.role === "user" ? <p key={i} className="ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-tint px-4 py-2.5 whitespace-pre-wrap">{m.text}</p> : <div key={i} className="text-[15px]"><AssistantMessage content={m.content} fmt={fmt} /></div>)}
            {lost && suggestions}
            {busy && <p role="status" className="animate-[pulse2_1.4s_ease-in-out_infinite] text-muted">{t("ai.thinking")}</p>}
            {failed && <Notice tone="bad" action={<Button size="sm" kind="secondary" onClick={() => void ask(failed.question, true)}>{t("ai.useBuiltin")}</Button>}>{t(`ai.err.${failed.code}`, { defaultValue: t("ai.err.other") })}</Notice>}
            <div ref={end} className="scroll-mb-40" />
          </div>
          <form className="sticky bottom-0 rounded-b-xl border-t border-line bg-surface p-4" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
            <div className="flex items-end gap-2">
              <textarea ref={box} rows={1} maxLength={2000} className="field max-h-40 min-h-11 resize-none py-2.5 [field-sizing:content]" placeholder={t("ai.placeholder")} aria-label={t("ai.placeholder")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(q); } }} />
              <Button type="submit" className="min-h-11" disabled={!q.trim() || busy} aria-label={t("ai.send")}><ArrowUp size={18} aria-hidden /></Button>
            </div>
            <p className="mt-2 text-[13px] text-muted">{t("ai.disclaimer")} {t("ai.noAdvice")}{llm && quota && ` ${t("ai.quota", quota)}.`}</p>
          </form>
        </section>
        <aside className="panel p-4"><h2 className="mb-2 text-[15px]">{t("ai.history")}</h2>{list.length ? <ul className="-mx-2 max-h-[60dvh] space-y-0.5 overflow-y-auto">{list.map((c) => <li key={c.id} className={cx("group flex items-center rounded-lg", c.id === id ? "bg-tint" : "hover:bg-sunken")}><button type="button" className="min-w-0 flex-1 truncate px-2 py-2 text-start text-sm" title={c.title} onClick={async () => { const m = await attempt(() => store.messages(c.id)); if (m) { setChat(m); setId(c.id); setFailed(null); } }}>{c.title}</button><IconButton label={`${t("common.delete")}: ${c.title}`} icon={Trash2} onClick={async () => { if (await confirm(t("ai.deleteConfirm"), t("common.delete"))) { await attempt(() => store.removeConversation(c.id), t("common.deleted")); if (c.id === id) fresh(); void refresh(); } }} /></li>)}</ul> : <p className="text-sm text-muted">{t("ai.noHistory")}</p>}</aside>
      </div>
    </>
  );
}
