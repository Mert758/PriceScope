import type { Answer } from "@engine";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AssistantContent, ToolUse } from "@/data/store";
import type { Format } from "@/lib/format";
import { RecCard } from "./rec-card";
import { Badge } from "./ui";

/** An answer of the built-in analyst: sentences, tables, the calculation, and related findings. */
export function BuiltinAnswer({ a, fmt }: { a: Answer; fmt: Format }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {a.blocks.map((b, i) => {
        if (b.t === "say") return <p key={i} className="max-w-prose">{b.forecast && <span className="me-2 align-middle"><Badge tone="info">{t("common.forecastTag")}</Badge></span>}{t(`ans.${b.key}`, fmt.params(b.params))}</p>;
        if (b.t === "rec") return <RecCard key={i} rec={b.rec} fmt={fmt} />;
        if (b.t === "calc") return <p key={i} className="rounded-lg bg-sunken px-3 py-2 text-sm"><span className="text-muted">{t("ai.calculation")}: </span>{t(`calc.${b.key}`, fmt.params(b.params))}</p>;
        return <div key={i} className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-muted"><tr className="border-b border-line">{b.columns.map((c, n) => <th key={c} scope="col" className={`py-1.5 pe-3 align-bottom font-medium ${n ? "text-end" : "text-start"}`}>{t(`col.${c}`)}</th>)}</tr></thead><tbody>{b.rows.map((r, n) => <tr key={n} className="border-b border-line last:border-0">{r.map((v, m) => <td key={m} className={`py-1.5 pe-3 ${m ? "text-end" : "text-start font-medium"}`}>{fmt.value(v)}</td>)}</tr>)}</tbody></table></div>;
      })}
      {a.period && <p className="text-[13px] text-muted">{t("ai.period", { from: fmt.date(a.period.from), to: fmt.date(a.period.to) })}{a.compared && `, ${t("ai.comparedWith", { from: fmt.date(a.compared.from), to: fmt.date(a.compared.to) })}`}</p>}
    </div>
  );
}

const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <strong key={i} className="font-semibold">{x.slice(2, -2)}</strong> : x));
/** The model may only use paragraphs, "- " lists and bold. Everything is rendered as text, never as HTML. */
function ModelText({ text }: { text: string }) {
  return <div className="space-y-3">{text.split(/\n{2,}/).map((p, i) => {
    const lines = p.split("\n").filter((l) => l.trim());
    const parts: { list: boolean; lines: string[] }[] = [];
    for (const l of lines) { const list = /^\s*[-•*]\s+/.test(l), last = parts[parts.length - 1]; if (last?.list === list) last.lines.push(l); else parts.push({ list, lines: [l] }); }
    return parts.map((x, n) => x.list ? <ul key={`${i}-${n}`} className="max-w-prose list-disc space-y-1 ps-5">{x.lines.map((l, k) => <li key={k}>{inline(l.replace(/^\s*[-•*]\s+/, ""))}</li>)}</ul> : <p key={`${i}-${n}`} className="max-w-prose">{x.lines.map((l, k) => <span key={k}>{k > 0 && <br />}{inline(l)}</span>)}</p>);
  })}</div>;
}
const Data = ({ tools }: { tools: ToolUse[] }) => {
  const { t } = useTranslation();
  return <details className="group rounded-lg bg-sunken text-sm"><summary className="flex list-none items-center gap-2 px-3 py-2 font-medium [&::-webkit-details-marker]:hidden"><ChevronDown size={15} aria-hidden className="transition-transform group-open:rotate-180" />{t("ai.dataUsed")} ({tools.length})</summary><div className="space-y-3 px-3 pb-3" dir="ltr">{tools.map((x, i) => <div key={i}><p className="font-medium">{x.name.replace(/^get_/, "").replace(/_/g, " ")} {Object.keys(x.input as object ?? {}).length > 0 && <span className="font-normal text-muted">{Object.values(x.input as object).join(" – ")}</span>}</p><pre className="mt-1 max-h-64 overflow-auto rounded-md bg-surface p-2 text-xs">{JSON.stringify(x.result, null, 2)}</pre></div>)}</div></details>;
};

export function AssistantMessage({ content, fmt }: { content: AssistantContent; fmt: Format }) {
  const { t } = useTranslation();
  if ("answer" in content) return <div><p className="mb-2 text-[13px] text-muted">{t("ai.builtin")}</p><BuiltinAnswer a={content.answer} fmt={fmt} /></div>;
  return <div className="space-y-3"><p className="-mb-1 text-[13px] text-muted">{t("ai.llm")}</p><ModelText text={content.text} />{content.tools.length > 0 && <Data tools={content.tools} />}</div>;
}
