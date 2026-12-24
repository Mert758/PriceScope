import { EXPENSE_CATEGORIES, categorize, inRange, type Expense, type ExpenseCategory } from "@engine";
import { Check as CheckIcon, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CategoryBars } from "@/components/marks";
import { Badge, Button, ButtonLink, Check, DataTable, Empty, Field, IconButton, Modal, PageHead, Panel, SearchBox, useFeedback } from "@/components/ui";
import { orNull, rules, useForm } from "@/lib/form";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export default function Expenses() {
  const { t } = useTranslation(), { ledger, ds, today, fmt, canEdit, remove, save, store, base } = useWorkspace(), { range, prev } = usePeriod(), { confirm, attempt } = useFeedback();
  const [q, setQ] = useState(""), [cat, setCat] = useState<ExpenseCategory | "">(""), [edit, setEdit] = useState<Expense | "new" | null>(null);
  const { cats, before } = useMemo(() => ({ cats: ledger.expensesByCategory(range, true), before: new Map(ledger.expensesByCategory(prev, true).map((x) => [x.category, x.amount])) }), [ledger, range, prev]);
  const rows = ds.expenses.filter((e) => inRange(e.spent_on, range) && (!cat || e.category === cat) && `${e.vendor ?? ""} ${e.description ?? ""}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const had = ledger.hasData(prev);
  return (
    <>
      <PageHead title={t("exp.title")}><PeriodPicker />{canEdit && <Button onClick={() => setEdit("new")}><Plus size={17} aria-hidden />{t("exp.add")}</Button>}</PageHead>
      {!ds.expenses.length ? <div className="panel"><Empty title={t("exp.empty")} action={<ButtonLink kind="secondary" to={`${base}/import`}>{t("nav.import")}</ButtonLink>}>{t("exp.emptyBody")}</Empty></div> : <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="panel min-w-0">
          <div className="flex flex-wrap items-center gap-3 p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("exp.search")} />
            <select className="field w-auto" aria-label={t("exp.category")} value={cat} onChange={(e) => setCat(e.target.value as ExpenseCategory)}><option value="">{t("common.all")}</option>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select>
            <p className="ms-auto text-sm text-soft">{t("exp.total")}: <strong className="font-semibold text-ink tabular-nums">{fmt.money(rows.reduce((s, e) => s + Math.round(e.amount * 100), 0) / 100)}</strong></p></div>
          <DataTable rows={rows} initial={{ key: "date", desc: true }} size={20} empty={<Empty title={t("exp.noMatch")} />} columns={[
            { key: "date", head: t("exp.date"), sort: (e) => e.spent_on, cell: (e) => <span className="whitespace-nowrap">{fmt.date(e.spent_on)}</span> },
            { key: "vendor", head: t("exp.vendor"), sort: (e) => e.vendor ?? "", cell: (e) => <><span className="font-medium">{e.vendor ?? e.description ?? "–"}</span>{e.vendor && e.description && <span className="block text-muted">{e.description}</span>}{!e.paid_on && <Badge tone={e.due_on && e.due_on < today ? "bad" : "warn"}>{t("exp.unpaid")}{e.due_on && `, ${t("cash.due").toLocaleLowerCase()} ${fmt.day(e.due_on)}`}</Badge>}</> },
            { key: "cat", head: t("exp.category"), hide: "sm", sort: (e) => t(`cat.${e.category}`), cell: (e) => t(`cat.${e.category}`) },
            { key: "amount", head: t("exp.amount"), num: true, sort: (e) => e.amount, cell: (e) => <span className="font-medium">{fmt.money(e.amount, true)}</span> },
            { key: "x", head: "", num: true, cell: (e) => <span className="inline-flex">
              {e.receipt_path && <IconButton label={t("exp.viewReceipt")} icon={Paperclip} onClick={async () => { const tab = window.open("", "_blank"); const url = await attempt(() => store.receiptUrl(e.receipt_path!)); if (url && tab) { tab.opener = null; tab.location.href = url; } else tab?.close(); }} />}
              {canEdit && <>{!e.paid_on && <IconButton label={t("exp.markPaid")} icon={CheckIcon} onClick={() => void attempt(() => save("expenses", { ...e, paid_on: today }), t("common.saved"))} />}
                <IconButton label={`${t("common.edit")}: ${e.vendor ?? ""}`} icon={Pencil} onClick={() => setEdit(e)} />
                <IconButton label={`${t("common.delete")}: ${e.vendor ?? ""}`} icon={Trash2} onClick={async () => { if (await confirm(t("exp.deleteConfirm"), t("common.delete"))) void attempt(async () => { await remove("expenses", e.id); if (e.receipt_path) await store.removeReceipt(e.receipt_path); }, t("common.deleted")); }} /></>}
            </span> },
          ]} />
        </section>
        <Panel title={t("exp.compare")} note={had ? t("period.compared", { from: fmt.day(prev.from), to: fmt.day(prev.to) }) : undefined}>{cats.length ? <CategoryBars fmt={fmt} color="var(--s2)" rows={cats.map((c) => ({ key: c.category, label: t(`cat.${c.category}`), value: c.amount, before: had ? before.get(c.category) ?? 0 : null }))} /> : <p className="text-sm text-muted">{t("dash.noRecords")}</p>}{had && cats.length > 0 && <p className="mt-4 flex items-center gap-2 text-sm text-muted"><span aria-hidden className="h-3.5 w-0.5 bg-ink" />{t("fin.previousPeriod")}</p>}</Panel>
      </div>}
      {edit && <ExpenseForm expense={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ExpenseForm({ expense: e, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { t } = useTranslation(), { save, store, today, ds } = useWorkspace(), { attempt } = useFeedback();
  const [busy, setBusy] = useState(false), [paid, setPaid] = useState(e ? !!e.paid_on : true), [recurring, setRecurring] = useState(e?.recurring ?? false), [chosen, setChosen] = useState(!!e);
  const [file, setFile] = useState<File | null>(null), [fileError, setFileError] = useState(false), [keep, setKeep] = useState(true);
  const f = useForm({ spent_on: e?.spent_on ?? today, amount: e ? String(e.amount) : "", category: e?.category ?? "other", vendor: e?.vendor ?? "", description: e?.description ?? "", due_on: e?.due_on ?? "" },
    { spent_on: [rules.date], amount: [rules.positive], vendor: [rules.max(160)], description: [rules.max(500)], due_on: [rules.dateOptional] });
  // Suggest a category while typing, until the person picks one. A vendor used before beats the keyword rules.
  const suggest = (vendor: string, description: string) => {
    if (chosen) return;
    const v = vendor.trim().toLocaleLowerCase(), known = v && ds.expenses.find((x) => x.vendor?.toLocaleLowerCase() === v)?.category;
    f.set("category", known || categorize(vendor, description) || "other");
  };
  const submit = async () => {
    if (!f.valid() || fileError) return;
    setBusy(true);
    const ok = await attempt(async () => {
      const v = f.values, path = file ? await store.uploadReceipt(file) : keep ? e?.receipt_path ?? null : null;
      try {
        await save("expenses", { id: e?.id, spent_on: v.spent_on, amount: Math.round(Number(v.amount) * 100) / 100, category: v.category as ExpenseCategory, vendor: orNull(v.vendor), description: orNull(v.description), paid_on: paid ? e?.paid_on ?? v.spent_on : null, due_on: orNull(v.due_on), recurring, receipt_path: path });
      } catch (x) { if (file && path) await store.removeReceipt(path); throw x; }
      if (e?.receipt_path && path !== e.receipt_path) await store.removeReceipt(e.receipt_path);
      return true;
    }, t("common.saved"));
    setBusy(false);
    if (ok) onClose();
  };
  const err = (k: keyof typeof f.values) => f.errors[k] && t(f.errors[k]);
  return (
    <Modal title={t(e ? "common.edit" : "exp.add")} onClose={onClose}>
      <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(x) => { x.preventDefault(); void submit(); }}>
        <Field label={t("exp.amount")} error={err("amount")}>{(a) => <input {...a} {...f.bind("amount")} type="number" inputMode="decimal" step="0.01" min="0" autoFocus />}</Field>
        <Field label={t("exp.date")} error={err("spent_on")}>{(a) => <input {...a} {...f.bind("spent_on")} type="date" />}</Field>
        <Field label={t("exp.vendor")} error={err("vendor")}>{(a) => <input {...a} value={f.values.vendor} onChange={(x) => { f.set("vendor", x.target.value); suggest(x.target.value, f.values.description); }} />}</Field>
        <Field label={t("exp.category")} hint={!chosen && f.values.category !== "other" ? t("exp.suggested") : undefined}>{(a) => <select {...a} value={f.values.category} onChange={(x) => { setChosen(true); f.set("category", x.target.value); }}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select>}</Field>
        <Field label={t("exp.description")} error={err("description")} className="sm:col-span-2">{(a) => <input {...a} value={f.values.description} onChange={(x) => { f.set("description", x.target.value); suggest(f.values.vendor, x.target.value); }} />}</Field>
        <div className="flex flex-col"><Check label={t("exp.paid")} checked={paid} onChange={setPaid} /><Check label={t("exp.recurring")} checked={recurring} onChange={setRecurring} /></div>
        {!paid && <Field label={t("exp.due")} error={err("due_on")}>{(a) => <input {...a} {...f.bind("due_on")} type="date" />}</Field>}
        <Field className="sm:col-span-2" label={`${t("exp.receipt")} (${t("common.optional")})`} error={fileError ? t("exp.badFile") : null} hint={t(store.mode === "demo" ? "exp.receiptDemo" : "exp.receiptHint")}>{(a) => <input {...a} type="file" accept={TYPES.join(",")} onChange={(x) => { const n = x.target.files?.[0] ?? null; setFile(n); setFileError(!!n && (!TYPES.includes(n.type) || n.size > 10 * 1024 * 1024)); }} />}</Field>
        {e?.receipt_path && !file && <div className="sm:col-span-2"><Check label={t("exp.removeReceipt")} checked={!keep} onChange={(v) => setKeep(!v)} /></div>}
        <div className="flex justify-end gap-2 sm:col-span-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{t("common.save")}</Button></div>
      </form>
    </Modal>
  );
}
