import { INTENTS } from "@engine";
import { ArrowUp, MessageSquarePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AssistantMessage } from "@/components/answer";
import { Button, IconButton, Notice, PageHead, cx, useFeedback } from "@/components/ui";
import { useDark } from "@/lib/theme";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "@/nexus/commander";
import { AiCore } from "@/nexus/core";
import { CommandInput, Execution } from "@/nexus/parts";

export default function Analyst() {
  const { t } = useTranslation(), { fmt } = useWorkspace(), { attempt, confirm } = useFeedback(), dark = useDark();
  const { run, chat, busy, llm, own, quota, list, conversation: id, ask, fresh: reset, load, remove, readings } = useCommander(), [q, setQ] = useState("");
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), failed = run?.error ? { code: run.error, question: run.question } : null;
  useEffect(() => { if (chat.length) end.current?.scrollIntoView({ block: "end" }); }, [chat, busy]);
  const send = async (text: string, builtin = false) => { setQ(""); await ask(text, { builtin }); box.current?.focus(); };
  const fresh = () => { reset(); box.current?.focus(); };
  const suggestions = <ul className="flex flex-wrap gap-2">{INTENTS.slice(0, 8).map((k) => <li key={k}><button type="button" disabled={busy} className="rounded-lg border border-line2 bg-surface px-3 py-1.5 text-start text-sm hover:border-accent hover:text-link" onClick={() => void send(t(`ai.q.${k}`))}>{t(`ai.q.${k}`)}</button></li>)}</ul>;
  const lastAnswer = chat[chat.length - 1], lost = lastAnswer?.role === "assistant" && "answer" in lastAnswer.content && !lastAnswer.content.answer.intent;

  return (
    <>
      <PageHead title={t("ai.title")}><Button kind="secondary" onClick={fresh}><MessageSquarePlus size={17} aria-hidden />{t("ai.newChat")}</Button></PageHead>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section className="panel flex min-h-[66dvh] flex-col">
          <div className="flex-1 space-y-6 p-5" aria-live="polite">
            {!llm && !own && <Notice><strong className="font-semibold">{t("ai.builtin")}.</strong> {t("ai.builtinNote")}</Notice>}
            {!chat.length && <div className="pt-8 pb-4"><h2 className="text-xl">{t("ai.hello")}</h2><p className="mt-1 mb-5 text-muted">{t("ai.helloBody")}</p>{suggestions}</div>}
            {chat.map((m, i) => m.role === "user" ? <p key={i} className="ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-tint px-4 py-2.5 whitespace-pre-wrap">{m.text}</p> : <div key={i} className="text-[15px]"><AssistantMessage content={m.content} fmt={fmt} /></div>)}
            {lost && suggestions}
            {busy && <p role="status" className="animate-[pulse2_1.4s_ease-in-out_infinite] text-muted">{t("ai.thinking")}</p>}
            {failed && <Notice tone="bad" action={<Button size="sm" kind="secondary" onClick={() => void send(failed.question, true)}>{t("ai.useBuiltin")}</Button>}>{t(`ai.err.${failed.code}`, { defaultValue: t(`own.err.${failed.code}`, { defaultValue: t("ai.err.other") }) })}</Notice>}
            <div ref={end} className="scroll-mb-40" />
          </div>
          {dark ? <div className="sticky bottom-0 bg-surface p-4"><CommandInput large />
            <p className="mt-2 text-[13px] text-muted">{t("ai.disclaimer")} {t("ai.noAdvice")}{llm && !own && quota && ` ${t("ai.quota", quota)}.`}</p></div> : <form className="sticky bottom-0 rounded-b-xl border-t border-line bg-surface p-4" onSubmit={(e) => { e.preventDefault(); void send(q); }}>
            <div className="flex items-end gap-2">
              <textarea ref={box} rows={1} maxLength={2000} className="field max-h-40 min-h-11 resize-none py-2.5 [field-sizing:content]" placeholder={t("ai.placeholder")} aria-label={t("ai.placeholder")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(q); } }} />
              <Button type="submit" className="min-h-11" disabled={!q.trim() || busy} aria-label={t("ai.send")}><ArrowUp size={18} aria-hidden /></Button>
            </div>
            <p className="mt-2 text-[13px] text-muted">{t("ai.disclaimer")} {t("ai.noAdvice")}{llm && !own && quota && ` ${t("ai.quota", quota)}.`}</p>
          </form>}
        </section>
        <aside className="space-y-4">{dark && <><AiCore className="mx-auto w-full max-w-[250px]" processing={busy} readings={readings} running={busy ? run?.depts.map((d) => d.id) : []} label={t("nx.core")} />{run && run.opened === undefined && <div className="panel p-4 [&_ol]:!grid-cols-1"><h2 className="mb-3 text-[15px]">{t("nx.execution")}</h2><Execution run={{ ...run, content: undefined, error: undefined }} /></div>}</>}<div className="panel p-4"><h2 className="mb-2 text-[15px]">{t("ai.history")}</h2>{list.length ? <ul className="-mx-2 max-h-[60dvh] space-y-0.5 overflow-y-auto">{list.map((c) => <li key={c.id} className={cx("group flex items-center rounded-lg", c.id === id ? "bg-tint" : "hover:bg-sunken")}><button type="button" className="min-w-0 flex-1 truncate px-2 py-2 text-start text-sm" title={c.title} onClick={async () => { await attempt(() => load(c.id)); }}>{c.title}</button><IconButton label={`${t("common.delete")}: ${c.title}`} icon={Trash2} onClick={async () => { if (await confirm(t("ai.deleteConfirm"), t("common.delete"))) await attempt(() => remove(c.id), t("common.deleted")); }} /></li>)}</ul> : <p className="text-sm text-muted">{t("ai.noHistory")}</p>}</div></aside>
      </div>
    </>
  );
}
