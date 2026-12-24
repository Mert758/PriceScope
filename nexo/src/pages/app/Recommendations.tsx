import { recommend } from "@engine";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { RecCard } from "@/components/rec-card";
import { Button, ButtonLink, Empty, PageHead, Tabs, useFeedback } from "@/components/ui";
import type { Decision } from "@/data/store";
import { useWorkspace } from "@/lib/workspace";

export default function Recommendations() {
  const { t } = useTranslation(), { ledger, today, fmt, decisions, decide, canEdit, base } = useWorkspace(), { attempt } = useFeedback(), { hash } = useLocation();
  const [tab, setTab] = useState<"open" | Decision>("open");
  const all = useMemo(() => recommend(ledger, today), [ledger, today]), target = decodeURIComponent(hash.slice(1));
  const list = all.filter((r) => (decisions[r.id] ?? "open") === tab), count = (s: string) => all.filter((r) => (decisions[r.id] ?? "open") === s).length;
  useEffect(() => { if (target) document.getElementById(target)?.scrollIntoView({ block: "center" }); }, [target]);
  return (
    <>
      <PageHead title={t("rec.title")} sub={t("rec.intro")}><Tabs label={t("cust.status")} value={tab} onChange={setTab} options={[["open", `${t("rec.openTab")} (${count("open")})`], ["approved", `${t("nx.dec.approved")} (${count("approved")})`], ["done", `${t("rec.doneTab")} (${count("done")})`], ["dismissed", `${t("rec.dismissedTab")} (${count("dismissed")})`]]} /></PageHead>
      {list.length ? <ul className="space-y-3">{list.map((r, i) => (
        <li key={r.id} id={r.id}><RecCard rec={r} fmt={fmt} open={target ? r.id === target : i === 0} actions={<>
          {canEdit && (tab === "open" ? <><Button size="sm" kind="secondary" onClick={() => void attempt(() => decide(r, "done"))}>{t("rec.done")}</Button><Button size="sm" kind="ghost" onClick={() => void attempt(() => decide(r, "dismissed"))}>{t("rec.dismiss")}</Button></> : <Button size="sm" kind="secondary" onClick={() => void attempt(() => decide(r, null))}>{t("rec.restore")}</Button>)}
          <ButtonLink size="sm" kind="ghost" to={`${base}/analyst`}>{t("rec.ask")}</ButtonLink></>} /></li>
      ))}</ul> : <div className="panel"><Empty title={t("rec.none")}>{t(tab === "open" ? "rec.noneBody" : "adm.nothing")}</Empty></div>}
    </>
  );
}
