import { CASH_KINDS, EXPENSE_CATEGORIES, forecast, openInvoices, type CashKind, type CashTransaction, type ExpenseCategory, type Invoice, type ScheduledItem } from "@engine";
import { AlertTriangle, Check as CheckIcon, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartPanel } from "@/components/charts";
import { Badge, Button, ButtonLink, DataTable, Empty, Field, IconButton, Modal, Notice, PageHead, Panel, Tabs, cx, useFeedback } from "@/components/ui";
import { orNull, rules, useForm } from "@/lib/form";
import { useWorkspace } from "@/lib/workspace";

export default function CashFlow() {
  const { t } = useTranslation(), { ledger: l, ds, today, fmt, canEdit, save, remove, features, base } = useWorkspace(), { confirm, attempt } = useFeedback();
  const [days, setDays] = useState<30 | 60 | 90>(30), [invoice, setInvoice] = useState<Invoice | "new" | null>(null), [move, setMove] = useState<CashTransaction | "new" | null>(null);
  const horizon = Math.min(days, features.forecast_days || 30) as 30 | 60 | 90;
  const f = useMemo(() => forecast(l, today, horizon), [l, today, horizon]), open = useMemo(() => openInvoices(l, today), [l, today]);
  const label = (s: ScheduledItem) => (s.label.startsWith("@") ? t(`cash.kind.${s.label.slice(1)}`) : s.label || (s.category ? t(`cat.${s.category}`) : ""));
  const del = (table: "invoices" | "cash", id: string, name: string) => async () => { if (await confirm(`${t("common.delete")}: ${name}?`, t("common.delete"))) void attempt(() => remove(table, id), t("common.deleted")); };
  return (
    <>
      <PageHead title={t("cash.title")} sub={t("cash.notGuaranteed")}><Tabs label={t("cash.horizon")} value={String(horizon)} onChange={(v) => setDays(Number(v) as 30)} options={(["30", "60", "90"] as const).map((n) => [n, t("cash.days", { days: n })])} /></PageHead>
      <div className="space-y-4">
        {days > horizon && <Notice action={<ButtonLink size="sm" to={`${base}/settings/billing`}>{t("bill.see")}</ButtonLink>}>{t("bill.horizonLocked")}</Notice>}
        <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5 p-5 lg:grid-cols-[1fr_1fr_1fr_1.6fr]">
          {([["balance", l.cashBalance(today)], ["receivable", open.receivable], ["payable", open.payable]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{t(`cash.${k}`)}</dt><dd className={cx("mt-0.5 text-2xl font-semibold tracking-tight", v < 0 && "text-neg")}>{fmt.money(v)}</dd></div>)}
          {f.ok && <div><dt className="flex items-center gap-2 text-sm text-soft">{t("cash.expected", { days: horizon })}<Badge tone="info">{t("common.forecastTag")}</Badge></dt><dd className={cx("mt-0.5 text-2xl font-semibold tracking-tight", f.end.expected < 0 && "text-neg")}>{fmt.money(f.end.expected)}</dd><dd className="text-[13px] text-muted">{t("cash.range", { low: fmt.money(f.end.low), high: fmt.money(f.end.high) })}</dd></div>}
        </dl>
        {!f.ok ? <div className="panel"><Empty title={t("cash.chart")}>{t("cash.short", { needed: f.needed, days: f.historyDays })}</Empty></div> : <>
          <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <ChartPanel title={t("cash.chart")} fmt={fmt} x="date" height={380} zero band="band" xLabel={(v) => fmt.date(v)} tick={fmt.day} data={f.days.map((d) => ({ ...d, band: [d.low, d.high] }))}
              series={[{ key: "expected", name: t("cash.expectedLine"), color: "var(--s1)" }, { key: "low", name: t("cash.low"), color: "var(--s2)", dash: true }, { key: "high", name: t("cash.high"), color: "var(--s3)", dash: true }]} />
            <Panel title={t("cash.risks")}>{f.risks.length ? <ul className="space-y-3">{f.risks.map((r) => <li key={r.type} className="flex gap-3 text-[15px]"><AlertTriangle size={18} aria-hidden className={cx("mt-0.5 shrink-0", r.type === "negative_expected" ? "text-neg" : "text-warn")} />{t(`cash.risk.${r.type}`, { amount: fmt.money(r.amount), date: r.date ? fmt.date(r.date) : "" })}</li>)}</ul> : <p className="text-sm text-muted">{t("cash.noRisks")}</p>}
              <h3 className="mt-6 mb-2 text-[15px]">{t("cash.how")}</h3><ul className="list-disc space-y-1.5 ps-5 text-sm text-soft"><li>{t("cash.a1")}</li><li>{t("cash.a2")}</li><li>{t("cash.a3", { amount: fmt.money(f.dailyVariable) })}</li><li>{t("cash.a4")}</li>{f.backtestError !== null && <li>{t("cash.backtest", { error: fmt.pct(f.backtestError) })}</li>}</ul></Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-[1fr_1.7fr]">
            <Panel title={t("cash.expected", { days: horizon })}>
              {([["in", [["fromSales", f.inflow.sales], ["fromInvoices", f.inflow.invoices]]], ["out", [["recurring", f.outflow.recurring], ["bills", f.outflow.bills], ["variable", f.outflow.variable]]]] as const).map(([k, xs]) => <table key={k} className="mb-4 w-full text-[15px]"><thead><tr className="border-b border-line2"><th scope="col" className="py-1.5 text-start font-medium">{t(`cash.${k}`)}</th><td className="text-end font-semibold">{fmt.money(xs.reduce((s, x) => s + x[1], 0))}</td></tr></thead><tbody>{xs.map(([n, v]) => <tr key={n} className="border-b border-line last:border-0"><th scope="row" className="py-1.5 text-start font-normal text-soft">{t(`cash.${n}`)}</th><td className="text-end">{fmt.money(v)}</td></tr>)}</tbody></table>)}
            </Panel>
            <Panel title={t("cash.upcoming")} flush><DataTable size={8} empty={<Empty title={t("adm.nothing")} />} rows={f.scheduled.map((s, i) => ({ ...s, id: String(i) }))} columns={[{ key: "on", head: t("cash.date"), cell: (s) => <span className="whitespace-nowrap">{fmt.date(s.on)}</span> }, { key: "l", head: t("cash.note"), cell: (s) => <>{label(s)} {s.overdue && <Badge tone="bad">{t("cash.overdue")}</Badge>}</> }, { key: "k", head: t("cash.direction"), hide: "sm", cell: (s) => t(`cash.${s.kind === "invoice_in" ? "fromInvoices" : s.kind === "bill_out" ? "bills" : "recurring"}`) }, { key: "a", head: t("cash.amount"), num: true, cell: (s) => <span className="font-medium">{fmt.money(s.amount)}</span> }]} /></Panel>
          </div>
        </>}
        <Panel title={t("cash.invoices")} note={t("cash.double")} flush action={canEdit && <Button size="sm" kind="secondary" onClick={() => setInvoice("new")}><Plus size={15} aria-hidden />{t("cash.addInvoice")}</Button>}>
          <DataTable rows={ds.invoices} initial={{ key: "due", desc: true }} size={10} empty={<Empty title={t("cash.noInvoices")} />} columns={[
            { key: "p", head: t("cash.party"), sort: (v) => v.party, cell: (v) => <><span className="font-medium">{v.party}</span><span className="block text-muted">{v.number}, {t(v.direction === "receivable" ? "cash.receivableOne" : "cash.payableOne")}</span></> },
            { key: "i", head: t("cash.issued"), hide: "md", sort: (v) => v.issued_on, cell: (v) => fmt.date(v.issued_on) }, { key: "due", head: t("cash.due"), hide: "sm", sort: (v) => v.due_on, cell: (v) => fmt.date(v.due_on) },
            { key: "s", head: t("cust.status"), sort: (v) => (v.paid_on ? 2 : v.due_on < today ? 0 : 1), cell: (v) => <Badge tone={v.paid_on ? "good" : v.due_on < today ? "bad" : "neutral"}>{t(v.paid_on ? "cash.paidTag" : v.due_on < today ? "cash.overdue" : "cash.open")}</Badge> },
            { key: "a", head: t("cash.amount"), num: true, sort: (v) => v.amount, cell: (v) => <span className="font-medium">{fmt.money(v.amount, true)}</span> },
            ...(canEdit ? [{ key: "x", head: "", num: true, cell: (v: Invoice) => <span className="inline-flex"><IconButton label={t(v.paid_on ? "cash.markOpen" : "cash.markPaid")} icon={v.paid_on ? Undo2 : CheckIcon} onClick={() => void attempt(() => save("invoices", { ...v, paid_on: v.paid_on ? null : today }), t("common.saved"))} /><IconButton label={`${t("common.edit")}: ${v.number}`} icon={Pencil} onClick={() => setInvoice(v)} /><IconButton label={`${t("common.delete")}: ${v.number}`} icon={Trash2} onClick={del("invoices", v.id, v.number)} /></span> }] : []),
          ]} />
        </Panel>
        <Panel title={t("cash.moves")} note={t("cash.movesNote")} flush action={canEdit && <Button size="sm" kind="secondary" onClick={() => setMove("new")}><Plus size={15} aria-hidden />{t("cash.addMove")}</Button>}>
          <DataTable rows={ds.cash} initial={{ key: "d", desc: true }} size={8} empty={<Empty title={t("cash.noMoves")} />} columns={[
            { key: "d", head: t("cash.date"), sort: (c) => c.occurred_on, cell: (c) => fmt.date(c.occurred_on) }, { key: "k", head: t("cash.direction"), sort: (c) => c.kind, cell: (c) => <>{t(`cash.kind.${c.kind}`)}{c.note && <span className="block text-muted">{c.note}</span>}</> },
            { key: "a", head: t("cash.amount"), num: true, sort: (c) => c.amount, cell: (c) => <span className="font-medium">{fmt.money(c.amount, true)}</span> },
            ...(canEdit ? [{ key: "x", head: "", num: true, cell: (c: CashTransaction) => <span className="inline-flex"><IconButton label={t("common.edit")} icon={Pencil} onClick={() => setMove(c)} /><IconButton label={t("common.delete")} icon={Trash2} onClick={del("cash", c.id, t(`cash.kind.${c.kind}`))} /></span> }] : []),
          ]} />
        </Panel>
      </div>
      {invoice && <InvoiceModal invoice={invoice === "new" ? null : invoice} onClose={() => setInvoice(null)} />}
      {move && <MoveModal move={move === "new" ? null : move} onClose={() => setMove(null)} />}
    </>
  );
}

function InvoiceModal({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { t } = useTranslation(), { save } = useWorkspace(), { attempt } = useFeedback();
  return <Modal title={invoice ? invoice.number : t("cash.addInvoice")} onClose={onClose}><InvoiceForm start={invoice ?? {}} submitLabel={t("common.save")} onCancel={onClose} onSubmit={async (v) => { if (await attempt(() => save("invoices", { ...v, id: invoice?.id }), t("common.saved"))) onClose(); }} /></Modal>;
}

/** Also used by the PDF import, where empty fields show that nothing was found. */
export function InvoiceForm({ start, onSubmit, onCancel, submitLabel, hints }: { start: Partial<Invoice>; onSubmit: (v: Omit<Invoice, "id">) => Promise<void>; onCancel: () => void; submitLabel: string; hints?: boolean }) {
  const { t } = useTranslation(), [busy, setBusy] = useState(false), [direction, setDirection] = useState<Invoice["direction"]>(start.direction ?? "receivable");
  const f = useForm({ number: start.number ?? "", party: start.party ?? "", issued_on: start.issued_on ?? "", due_on: start.due_on ?? "", amount: start.amount ? String(start.amount) : "", direct_cost: start.direct_cost ? String(start.direct_cost) : "", category: start.category ?? "other", paid_on: start.paid_on ?? "" },
    { number: [rules.required, rules.max(80)], party: [rules.required, rules.max(160)], issued_on: [rules.date], due_on: [rules.date], amount: [rules.positive], direct_cost: [rules.nonNegative], paid_on: [rules.dateOptional] });
  const v = f.values;
  const submit = async () => {
    if (!f.valid()) return;
    if (v.due_on < v.issued_on) return f.setErrors({ due_on: "cash.dueBefore" });
    setBusy(true);
    await onSubmit({ direction, number: v.number.trim(), party: v.party.trim(), category: v.category as ExpenseCategory, issued_on: v.issued_on, due_on: v.due_on, amount: Math.round(Number(v.amount) * 100) / 100, direct_cost: direction === "receivable" ? Number(v.direct_cost || 0) : 0, paid_on: orNull(v.paid_on) });
    setBusy(false);
  };
  const input = (k: "number" | "party" | "issued_on" | "due_on" | "amount" | "paid_on", label: string, type = "text") => <Field label={k === "paid_on" ? `${t(`cash.${label}`)} (${t("common.optional")})` : t(`cash.${label}`)} error={f.errors[k] && t(f.errors[k])} hint={hints && !start[k] && !v[k] && k !== "paid_on" ? <span className="text-warn">{t("imp.unsure")}</span> : undefined}>{(a) => <input {...a} {...f.bind(k)} type={type} step={type === "number" ? "0.01" : undefined} />}</Field>;
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="sm:col-span-2"><Tabs label={t("cash.direction")} value={direction} onChange={setDirection} options={[["receivable", t("cash.receivableOne")], ["payable", t("cash.payableOne")]]} /></div>
      {input("party", "party")}{input("number", "number")}{input("issued_on", "issued", "date")}{input("due_on", "due", "date")}{input("amount", "amount", "number")}
      {direction === "receivable" ? <Field label={`${t("cash.directCost")} (${t("common.optional")})`} hint={t("cash.directCostHint")} error={f.errors.direct_cost && t(f.errors.direct_cost)}>{(a) => <input {...a} {...f.bind("direct_cost")} type="number" step="0.01" />}</Field>
        : <Field label={t("exp.category")}>{(a) => <select {...a} {...f.bind("category")}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select>}</Field>}
      {input("paid_on", "paid", "date")}
      <div className="flex items-end justify-end gap-2 sm:col-span-2"><Button kind="secondary" onClick={onCancel}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{submitLabel}</Button></div>
    </form>
  );
}

function MoveModal({ move: m, onClose }: { move: CashTransaction | null; onClose: () => void }) {
  const { t } = useTranslation(), { save, today } = useWorkspace(), { attempt } = useFeedback(), [busy, setBusy] = useState(false);
  const f = useForm({ occurred_on: m?.occurred_on ?? today, amount: m ? String(Math.abs(m.amount)) : "", kind: m?.kind ?? "owner_draw", sign: (m?.amount ?? -1) < 0 ? "out" : "in", note: m?.note ?? "" }, { occurred_on: [rules.date], amount: [rules.positive], note: [rules.max(300)] });
  const fixed: Partial<Record<CashKind, "in" | "out">> = { owner_contribution: "in", loan_received: "in", owner_draw: "out", loan_repayment: "out" }, sign = fixed[f.values.kind as CashKind] ?? f.values.sign;
  return <Modal title={t("cash.addMove")} onClose={onClose}><form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
    e.preventDefault();
    if (!f.valid()) return;
    setBusy(true);
    const ok = await attempt(() => save("cash", { id: m?.id, occurred_on: f.values.occurred_on, kind: f.values.kind as CashKind, amount: Math.round(Number(f.values.amount) * 100) / 100 * (sign === "in" ? 1 : -1), note: orNull(f.values.note) }), t("common.saved"));
    setBusy(false);
    if (ok) onClose();
  }}>
    <Field label={t("cash.direction")}>{(a) => <select {...a} {...f.bind("kind")}>{CASH_KINDS.map((k) => <option key={k} value={k}>{t(`cash.kind.${k}`)}</option>)}</select>}</Field>
    <Field label={t("cash.moveDir")}>{(a) => <select {...a} {...f.bind("sign")} value={sign} disabled={!!fixed[f.values.kind as CashKind]}><option value="in">{t("cash.moveIn")}</option><option value="out">{t("cash.moveOut")}</option></select>}</Field>
    <Field label={t("cash.amount")} error={f.errors.amount && t(f.errors.amount)}>{(a) => <input {...a} {...f.bind("amount")} type="number" step="0.01" min="0" />}</Field>
    <Field label={t("cash.date")} error={f.errors.occurred_on && t(f.errors.occurred_on)}>{(a) => <input {...a} {...f.bind("occurred_on")} type="date" />}</Field>
    <Field className="sm:col-span-2" label={`${t("cash.note")} (${t("common.optional")})`} error={f.errors.note && t(f.errors.note)}>{(a) => <input {...a} {...f.bind("note")} />}</Field>
    <div className="flex justify-end gap-2 sm:col-span-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{t("common.save")}</Button></div></form></Modal>;
}
