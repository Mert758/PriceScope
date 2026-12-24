import { forecast } from "@engine";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ButtonLink, Delta, IconButton, cx } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";
import { useCommander } from "@/nexus/commander";
import { AiCore } from "@/nexus/core";
import { DEPARTMENTS } from "@/nexus/departments";
import { DEPT_ICON } from "@/nexus/icons";
import { ActivityStream, CommandInput, DeptName, Execution } from "@/nexus/parts";

export default function CommandCenter() {
  const { t } = useTranslation(), { ledger, today, fmt, base } = useWorkspace(), { run, busy, readings, open, dismissRun, scanned } = useCommander();
  useEffect(() => { document.title = `${t("nx.nav.command")} | RevenueOS`; }, [t]);
  const f = useMemo(() => forecast(ledger, today, 30), [ledger, today]), finance = readings.find((r) => r.id === "finance")?.facts, net = finance?.find((x) => x.label === "metric.netProfit");
  const active = run?.depts.map((d) => d.id) ?? [], show = run && run.opened === undefined;
  const readouts = [
    net && { k: "metric.netProfit", v: fmt.value(net.value), d: net.change ?? null, to: "financials", note: t("nx.lastMonth") },
    ledger.first && { k: "cash.balance", v: fmt.money(ledger.cashBalance(today)), d: null, to: "cashflow", note: fmt.date(today) },
    f.ok && { k: "nx.fact.forecast30", v: fmt.money(f.end.expected), d: null, to: "cashflow", note: t("cash.range", { low: fmt.money(f.end.low), high: fmt.money(f.end.high) }) },
  ].filter((x) => !!x);
  const attention = readings.filter((r) => r.status === "attention");
  return (
    <div className="grid flex-1 gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <h1 className="sr-only">{t("nx.nav.command")}</h1>
      <div className="flex min-w-0 flex-col">
        <div className={cx("grid flex-1 items-center gap-x-8 gap-y-6", show ? "lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]" : "lg:grid-cols-[1fr_auto_1fr]")}>
          {!show && <ul className="order-2 grid grid-cols-2 gap-4 max-lg:pt-2 lg:order-1 lg:grid-cols-1 lg:gap-9 lg:justify-self-end">
            {readouts.map((r) => <li key={r.k} className="nx-readout"><Link to={`${base}/${r.to}`} className="block"><span className="block text-sm text-soft">{t(r.k)}</span><span className="block text-2xl font-semibold tracking-tight xl:text-[2rem]">{r.v}</span>{r.d !== null && <Delta value={r.d} format={(v) => fmt.pct(v, true)} />}<span className="block text-[13px] text-muted">{r.note}</span></Link></li>)}
          </ul>}
          <div className={cx("mx-auto w-full", show ? "order-1 max-w-[250px] sm:max-w-[300px] lg:max-w-[420px]" : "order-1 max-w-[330px] sm:max-w-[440px] lg:order-2 lg:w-[min(58dvh,44vw)] lg:max-w-[680px]")}>
            <AiCore processing={busy || !scanned} readings={readings} running={busy ? active : []} label={t("nx.coreLabel", { active: readings.filter((r) => r.status === "active").length, attention: attention.length, standby: readings.filter((r) => r.status === "standby").length })} />
          </div>
          {show ? <div className="panel order-2 max-h-[64dvh] animate-[nxin_0.35s_ease-out] overflow-y-auto p-5 max-lg:max-h-none"><div className="mb-4 flex items-start gap-3"><h2 className="min-w-0 flex-1 text-lg break-words">{run.question}</h2>{!busy && <IconButton label={t("common.close")} icon={X} onClick={dismissRun} className="-me-2 -mt-1" />}</div><Execution run={run} />{run.content && <div className="mt-5"><ButtonLink size="sm" kind="secondary" to={`${base}/analyst`}>{t("nx.continue")}</ButtonLink></div>}</div>
            : <div className="order-3 max-w-xs lg:justify-self-start">
              {open.length > 0 ? <><h2 className="text-lg">{t("nx.waiting", { count: open.length })}</h2><ul className="mt-2 space-y-1">{open.slice(0, 3).map((r) => <li key={r.id}><Link className="link text-[15px]" to={`${base}/recommendations#${encodeURIComponent(r.id)}`}>{t(`rec.${r.type}.title`, fmt.params(r.params))}</Link></li>)}</ul></> : <h2 className="text-lg">{t(ledger.first ? "nx.nothingWaiting" : "dash.emptyTitle")}</h2>}
              {!ledger.first && <><p className="mt-1 text-sm text-soft">{t("dash.emptyBody")}</p><ButtonLink className="mt-4" size="sm" to={`${base}/import`}>{t("dash.emptyImport")}</ButtonLink></>}
              <ul className="mt-6 flex flex-wrap gap-2">{(attention.length ? attention.filter((r) => r.id !== "ceo") : readings.filter((r) => r.status === "active")).slice(0, 5).map((r) => { const I = DEPT_ICON[r.id]; return <li key={r.id}><Link className="nx-chip" to={`${base}/departments/${r.id}`}><I size={15} aria-hidden /><DeptName id={r.id} /></Link></li>; })}<li><Link className="nx-chip" to={`${base}/departments`}>{t("nx.allDepts")} ({DEPARTMENTS.length})</Link></li></ul>
            </div>}
        </div>
        <div className="sticky bottom-3 z-10 mx-auto mt-5 w-full max-w-3xl"><CommandInput large /><p className="mt-2 text-center text-[13px] text-muted max-sm:hidden">{t("ai.disclaimer")}</p></div>
      </div>
      <aside className="panel max-xl:hidden xl:max-h-[calc(100dvh-7.5rem)] xl:overflow-y-auto"><div className="p-4"><h2 className="mb-3 text-base">{t("nx.activity")}</h2><ActivityStream /></div></aside>
      <details className="group panel xl:hidden"><summary className="flex list-none items-center justify-between p-4 font-medium [&::-webkit-details-marker]:hidden">{t("nx.activity")}<ChevronDown size={18} aria-hidden className="transition-transform group-open:rotate-180" /></summary><div className="px-4 pb-4"><ActivityStream max={15} /></div></details>
    </div>
  );
}
