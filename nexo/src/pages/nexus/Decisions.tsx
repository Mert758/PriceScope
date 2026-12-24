import type { Recommendation } from "@engine";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { RecIcon, impactText } from "@/components/rec-card";
import { Button, Empty, PageHead, Tabs, cx, useFeedback } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";
import { findingOwner, record } from "@/nexus/activity";
import { useCommander } from "@/nexus/commander";

/** Approving writes a task. It never pays, orders, sends or signs anything. */
function useDecide() {
  const { t } = useTranslation(), { saveTask, decide, fmt } = useWorkspace(), { attempt } = useFeedback(), title = (r: Recommendation) => t(`rec.${r.type}.title`, fmt.params(r.params));
  return {
    title,
    approve: (r: Recommendation) => attempt(async () => { await saveTask({ title: title(r), department: findingOwner(r), status: "open", due_on: null, source_key: r.id, done_at: null }); record({ kind: "approved", dept: findingOwner(r), key: "nx.act.approved", params: { title: title(r) }, to: "projects" }); }, t("nx.dec.made")),
    reject: (r: Recommendation) => attempt(async () => { await decide(r, "dismissed"); record({ kind: "rejected", dept: findingOwner(r), key: "nx.act.rejected", params: { title: title(r) }, to: "recommendations" }); }, t("nx.dec.rejectedToast")),
    restore: (r: Recommendation) => attempt(() => decide(r, null)),
  };
}
export function DecisionRow({ rec }: { rec: Recommendation }) {
  const { t } = useTranslation(), { fmt, base, canEdit } = useWorkspace(), d = useDecide();
  return <li className="flex flex-wrap items-center gap-3 py-3"><RecIcon type={rec.type} /><div className="min-w-0 flex-1"><Link className="font-medium hover:text-link" to={`${base}/recommendations#${encodeURIComponent(rec.id)}`}>{d.title(rec)}</Link><p className="text-sm text-muted">{impactText(rec, fmt, t)}</p></div>{canEdit && <><Button size="sm" onClick={() => void d.approve(rec)}>{t("nx.dec.approve")}</Button><Button size="sm" kind="ghost" onClick={() => void d.reject(rec)}>{t("nx.dec.reject")}</Button></>}</li>;
}

type Tab = "open" | "approved" | "done" | "dismissed";
const LEVEL = { high: 3, medium: 2, low: 1 };
export default function Decisions() {
  const { t } = useTranslation(), { fmt, decisions, canEdit, base } = useWorkspace(), { recs } = useCommander(), d = useDecide(), { hash } = useLocation(), [tab, setTab] = useState<Tab>("open"), [id, setId] = useState<string | null>(null);
  const of = (s: Tab) => recs.filter((r) => (decisions[r.id] ?? "open") === s), list = of(tab), r = list.find((x) => x.id === id) ?? list[0];
  useEffect(() => { const h = decodeURIComponent(hash.slice(1)); if (h) { setId(h); setTab((recs.some((x) => x.id === h) && decisions[h]) || "open"); } }, [hash]); // eslint-disable-line
  const s = (k: string) => t(`rec.${r!.type}.${k}`, fmt.params(r!.params));
  return (
    <>
      <PageHead title={t("nx.nav.decisions")} sub={t("nx.dec.note")}><Tabs label={t("cust.status")} value={tab} onChange={(x) => { setTab(x); setId(null); }} options={(["open", "approved", "done", "dismissed"] as Tab[]).map((x) => [x, `${t(`nx.dec.${x}`)} (${of(x).length})`])} /></PageHead>
      {!r ? <div className="panel"><Empty title={t(tab === "open" ? "nx.nothingWaiting" : "adm.nothing")}>{tab === "open" && !recs.length ? t("rec.noneBody") : null}</Empty></div> : (
        <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ul className="panel divide-y divide-line overflow-hidden">{list.map((x) => <li key={x.id}><button type="button" aria-pressed={x === r} onClick={() => setId(x.id)} className={cx("flex w-full items-center gap-3 px-4 py-3 text-start transition-colors", x === r ? "bg-tint" : "hover:bg-tint/50")}><RecIcon type={x.type} /><span className="min-w-0"><span className="block text-[15px] leading-snug font-medium">{d.title(x)}</span><span className="text-[13px] text-muted">{impactText(x, fmt, t)}</span></span></button></li>)}</ul>
          <article key={r.id} className="panel animate-[nxin_0.3s_ease-out] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h2 className="text-2xl">{s("title")}</h2><p className="mt-1 text-soft">{impactText(r, fmt, t)}, <Link className="link" to={`${base}/departments/${findingOwner(r)}`}>{t(`nx.dept.${findingOwner(r)}`)}</Link></p></div>
              <div className="text-sm"><p className="text-muted">{t("rec.confidence")}: <strong className="font-semibold text-ink">{t(`rec.conf.${r.confidence}`)}</strong></p><div className="mt-1.5 flex gap-1" aria-hidden>{[1, 2, 3].map((n) => <span key={n} className={cx("h-1.5 w-12 rounded-full", n <= LEVEL[r.confidence] ? "bg-accent" : "bg-line2")} />)}</div></div></div>
            <div className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">
              <section><h3 className="text-sm text-muted">{t("nx.dec.situation")}</h3><p className="mt-1">{s("what")} {s("why")}</p></section>
              <section><h3 className="text-sm text-muted">{t("nx.dec.evidence")}</h3><dl className="mt-1 text-sm">{r.evidence.map((e, i) => <div key={i} className="flex justify-between gap-4 border-b border-line py-1.5"><dt className="text-soft">{t(`ev.${e.label}`)}</dt><dd className="text-end font-medium tabular-nums">{fmt.value(e.value)}</dd></div>)}</dl></section>
              <section className="border-s-2 border-pos ps-4"><h3 className="text-sm text-muted">{t("nx.dec.opportunity")}</h3><p className="mt-1">{t(`nx.opp.${r.type}`)}</p></section>
              <section className="border-s-2 border-warn ps-4"><h3 className="text-sm text-muted">{t("nx.dec.risk")}</h3><p className="mt-1">{t(`nx.risk.${r.type}`)}</p></section>
            </div>
            <section className="mt-6 rounded-lg bg-tint p-4"><h3 className="text-sm text-link">{t("nx.dec.recommendation")}</h3><p className="mt-1 text-[17px]">{s("action")}</p><p className="mt-2 text-sm text-soft">{t(`rec.confNote.${r.confidence}`)}</p></section>
            {canEdit && <div className="mt-6 flex flex-wrap items-center gap-3">{tab === "open" ? <><Button size="lg" onClick={() => void d.approve(r)}><Check size={18} aria-hidden />{t("nx.dec.approve")}</Button><Button size="lg" kind="secondary" onClick={() => void d.reject(r)}><X size={18} aria-hidden />{t("nx.dec.reject")}</Button><p className="text-sm text-muted">{t("nx.dec.effect")}</p></> : tab === "dismissed" ? <Button kind="secondary" onClick={() => void d.restore(r)}>{t("rec.restore")}</Button> : <Link className="link" to={`${base}/projects`}>{t("nx.dec.seeTask")}</Link>}</div>}
          </article>
        </div>
      )}
    </>
  );
}
