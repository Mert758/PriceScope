import { categorize, type Invoice } from "@engine";
import { FileUp, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, ButtonLink, Check, Empty, Field, IconButton, Locked, Notice, PageHead, Panel, Tabs, cx, useFeedback } from "@/components/ui";
import { FIELDS, ImportError, buildRows, guessDateOrder, guessDecimal, guessKind, guessMapping, keys, missingFields, readInvoice, type DateOrder, type Decimal, type Mapping, type Sheet } from "@/data/import";
import { readFile } from "@/data/read-file";
import type { ImportBatch, ImportKind, ImportRows, ImportSource } from "@/data/store";
import { download } from "@/lib/csv";
import { useWorkspace } from "@/lib/workspace";
import { InvoiceForm } from "./CashFlow";

const KINDS: ImportKind[] = ["sales", "expenses", "products", "customers", "invoices"];
const VIEW: Record<ImportKind, string> = { sales: "sales", expenses: "expenses", products: "products", customers: "customers", invoices: "cashflow" };
type Loaded = { file: string; source: "csv" | "excel"; sheet: Sheet } | { file: string; source: "pdf"; lines: string[]; scan?: boolean };

export default function Import() {
  const { t, i18n } = useTranslation(), { features, canEdit, store, reload, base } = useWorkspace(), { attempt, confirm } = useFeedback();
  const [loaded, setLoaded] = useState<Loaded | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [over, setOver] = useState(false), [done, setDone] = useState<{ kind: ImportKind; count: number } | null>(null);
  const [past, setPast] = useState<ImportBatch[] | null>(null), input = useRef<HTMLInputElement>(null);
  const refresh = useCallback(() => store.imports().then(setPast, () => setPast([])), [store]);
  useEffect(() => { void refresh(); }, [refresh]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null); setDone(null); setLoaded(null);
    try { setLoaded({ file: file.name, ...(await readFile(file)) }); }
    catch (e) {
      const key = e instanceof ImportError ? e.key : "unreadable";
      setError(key);
      if (key === "scan") setLoaded({ file: file.name, source: "pdf", lines: [], scan: true });
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const commit = async <K extends ImportKind>(kind: K, source: ImportSource, rows: ImportRows[K][]) => {
    const ok = await attempt(async () => { await store.importRows(kind, source, loaded!.file, rows); await reload(); return true; });
    if (ok) { setDone({ kind, count: rows.length }); setLoaded(null); setError(null); void refresh(); }
  };
  return (
    <>
      <PageHead title={t("imp.title")} sub={t("imp.intro")} />
      <div className="space-y-4">
        {done && <Notice tone="good" action={<ButtonLink size="sm" to={`${base}/${VIEW[done.kind]}`}>{t("imp.view")}</ButtonLink>}>{t("imp.done", { count: done.count })}</Notice>}
        {error && <Notice tone={error === "scan" ? "warn" : "bad"}>{t(`imp.err.${error}`)}</Notice>}
        {!loaded && canEdit && <>
          <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }} className={cx("flex flex-col items-center rounded-xl border-2 border-dashed px-5 py-12 text-center transition-colors", over ? "border-accent bg-tint" : "border-line2 bg-surface")}>
            <FileUp size={28} className="mb-3 text-muted" aria-hidden /><p className="font-medium">{t(busy ? "imp.reading" : "imp.drop")}</p><p className="mt-1 text-sm text-muted">{t("imp.formats")}</p>
            <input ref={input} id="file" type="file" className="sr-only" tabIndex={-1} accept=".csv,.tsv,.txt,.xlsx,.xls,.pdf" aria-label={t("imp.choose")} onChange={(e) => void open(e.target.files?.[0])} /><Button className="mt-5" busy={busy} onClick={() => input.current?.click()}>{t("imp.choose")}</Button>
          </div>
          <Panel title={t("imp.samples")} note={t("imp.samplesNote")}><div className="flex flex-wrap gap-2">{KINDS.map((k) => <Button key={k} size="sm" kind="secondary" onClick={async () => download(`harbor-table-${k}.csv`, (await import("@/data/samples")).sampleCsv(k))}>{t(`imp.kind.${k}`)} (CSV)</Button>)}<a className="inline-flex min-h-8 items-center rounded-lg border border-line2 px-3 text-sm font-medium hover:bg-sunken" href={`${import.meta.env.BASE_URL}samples/sample-invoice.pdf`} download>{t("imp.samplePdf")}</a></div></Panel>
        </>}
        {loaded && (loaded.source === "pdf" ? (features.pdf ? <PdfReview key={loaded.file} lines={loaded.lines} locale={i18n.language} onCancel={() => { setLoaded(null); setError(null); }} onSave={(v) => commit("invoices", "pdf", [v])} /> : <Locked feature={t("plan.f.pdf")} plan={t("plan.professional")} />)
          : <Review key={loaded.file} sheet={loaded.sheet} file={loaded.file} locale={i18n.language} onCancel={() => setLoaded(null)} onSave={(k, rows) => commit(k, loaded.source as ImportSource, rows)} />)}
        <Panel title={t("imp.history")}>{past?.length ? <ul className="-my-2 divide-y divide-line">{past.map((b) => <li key={b.id} className="flex items-center gap-4 py-2.5 text-sm"><div className="min-w-0 flex-1"><p className="truncate font-medium">{b.file_name}</p><p className="text-muted">{t(`imp.kind.${b.kind}`)}: {b.row_count}, {new Date(b.created_at).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })}</p></div>
          {canEdit && <IconButton label={`${t("imp.undo")}: ${b.file_name}`} icon={Undo2} onClick={async () => { if (await confirm(t("imp.undoConfirm", { count: b.row_count }), t("imp.undo"))) { await attempt(async () => { await store.undoImport(b.id); await reload(); }, t("imp.undone")); void refresh(); } }} />}</li>)}</ul> : <p className="text-sm text-muted">{t("imp.noHistory")}</p>}</Panel>
      </div>
    </>
  );
}

function Review({ sheet, file, locale, onCancel, onSave }: { sheet: Sheet; file: string; locale: string; onCancel: () => void; onSave: <K extends ImportKind>(k: K, rows: ImportRows[K][]) => Promise<void> }) {
  const { t } = useTranslation(), { ds, today, fmt } = useWorkspace();
  const [kind, setKind] = useState(() => guessKind(sheet.header)), [map, setMap] = useState<Mapping>(() => guessMapping(kind, sheet.header)), [dup, setDup] = useState(false), [busy, setBusy] = useState(false);
  const col = (fields: string[]) => sheet.rows.slice(0, 5000).flatMap((r) => fields.map((f) => (map[f] == null ? null : r[map[f]!])));
  const dates = guessDateOrder(col(["sold_on", "spent_on", "issued_on", "due_on", "paid"]), locale), dec = guessDecimal(col(["quantity", "unit_price", "total", "unit_cost", "discount", "amount", "price", "direct_cost"]));
  const [order, setOrder] = useState<DateOrder | null>(null), [decimal, setDecimal] = useState<Decimal | null>(null);
  const opt = { order: order ?? dates.order, decimal: decimal ?? dec, today }, miss = missingFields(kind, map);
  const built = useMemo(() => (miss.length ? null : buildRows(kind, sheet, map, opt, ds)), [kind, sheet, map, opt.order, opt.decimal, ds, miss.length]); // eslint-disable-line
  const fields = Object.keys(FIELDS[kind].columns), dups = built?.rows.filter((r) => r.duplicate).length ?? 0, take = built?.rows.filter((r) => dup || !r.duplicate) ?? [];
  const show = (f: string, v: unknown) => (v === null || v === undefined || v === "" ? "–" : f === "category" && kind !== "products" && kind !== "sales" ? t(`cat.${v}`) : /(_on)$/.test(f) ? fmt.date(String(v)) : typeof v === "number" ? (f === "quantity" ? fmt.num(v) : fmt.money(v, true)) : f === "direction" ? t(v === "receivable" ? "cash.receivableOne" : "cash.payableOne") : String(v));
  // The preview shows what will be stored, not what the file said.
  const preview = take.slice(0, 8).map((r) => (kind === "sales" ? { ...(r.data as ImportRows["sales"]), ...(r.data as ImportRows["sales"]).items[0], more: (r.data as ImportRows["sales"]).items.length - 1 } : r.data) as Record<string, unknown>);
  const cols = kind === "sales" ? ["sold_on", "reference", "customer", "product", "quantity", "unit_price", "unit_cost", "discount"] : kind === "expenses" ? ["spent_on", "vendor", "description", "category", "amount", "due_on", "paid_on"] : kind === "invoices" ? ["number", "party", "direction", "issued_on", "due_on", "amount", "direct_cost", "paid_on"] : fields;
  return (
    <>
      <Panel title={file} action={<Button size="sm" kind="ghost" onClick={onCancel}>{t("common.cancel")}</Button>}>
        <Field label={t("imp.what")}>{() => <Tabs label={t("imp.what")} value={kind} options={KINDS.map((k) => [k, t(`imp.kind.${k}`)])} onChange={(k) => { setKind(k); setMap(guessMapping(k, sheet.header)); }} />}</Field>
        <h3 className="mt-6 text-[15px]">{t("imp.columns")}</h3><p className="mb-3 text-sm text-muted">{t("imp.columnsNote")}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{fields.map((f) => <Field key={f} label={`${t(`imp.field.${f}`)}${FIELDS[kind].required.includes(f) ? " *" : ""}`}>{(a) => <select {...a} aria-invalid={miss.includes(f)} value={map[f] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [f]: e.target.value === "" ? null : Number(e.target.value) }))}><option value="">{t("imp.skipColumn")}</option>{sheet.header.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}</select>}</Field>)}</div>
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
          {kind !== "products" && kind !== "customers" && <Field label={t("imp.dateOrder")} className="max-w-sm" hint={!dates.sure && !order ? <span className="text-warn">{t("imp.ambiguous")}</span> : undefined}>{(a) => <select {...a} value={opt.order} onChange={(e) => setOrder(e.target.value as DateOrder)}><option value="dmy">{t("imp.dmy")}</option><option value="mdy">{t("imp.mdy")}</option></select>}</Field>}
          {kind !== "customers" && <Field label={t("imp.decimal")}>{(a) => <select {...a} value={opt.decimal} onChange={(e) => setDecimal(e.target.value as Decimal)}><option value=".">{t("imp.dotDecimal")}</option><option value=",">{t("imp.commaDecimal")}</option></select>}</Field>}
        </div>
      </Panel>
      {!built ? <Notice tone="warn">{t("imp.missing", { fields: miss.map((f) => t(`imp.field.${f}`)).join(", ") })}</Notice> : (
        <Panel title={t("imp.review")} action={<span className="flex flex-wrap gap-2"><Badge tone="good">{t("imp.ready")}: {take.length}</Badge>{dups > 0 && <Badge tone="warn">{t("imp.duplicate")}: {dups}</Badge>}{built.problems.length > 0 && <Badge tone="bad">{t("imp.invalid")}: {built.problems.length}</Badge>}</span>}>
          {preview.length > 0 ? <div className="-mx-5 overflow-x-auto px-5"><table className="w-full text-sm"><thead className="text-muted"><tr className="border-b border-line">{cols.map((c) => <th key={c} scope="col" className="py-2 pe-4 text-start font-medium whitespace-nowrap">{t(`imp.field.${c === "paid_on" ? "paid" : c}`)}</th>)}</tr></thead><tbody>{preview.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{cols.map((c) => <td key={c} className="max-w-56 truncate py-2 pe-4">{show(c, r[c])}{c === "product" && (r.more as number) > 0 && <span className="text-muted"> +{r.more as number}</span>}</td>)}</tr>)}</tbody></table>{take.length > preview.length && <p className="mt-2 text-sm text-muted">{t("imp.more", { count: take.length - preview.length })}</p>}</div> : <Empty title={t("imp.nothing")} />}
          {built.problems.length > 0 && <details className="mt-4 text-sm" open={built.problems.length <= 5}><summary className="font-medium">{t("imp.invalid")} ({built.problems.length})</summary><ul className="mt-2 space-y-1 text-soft">{built.problems.slice(0, 50).map((p, i) => <li key={i}>{t("imp.row")} {p.line}: {t(`imp.err.${p.key}`, { field: p.field && t(`imp.field.${p.field}`) })}</li>)}{built.problems.length > 50 && <li>{t("imp.more", { count: built.problems.length - 50 })}</li>}</ul></details>}
          {dups > 0 && <div className="mt-4"><Check label={`${t("imp.includeDup")} (${dups})`} checked={dup} onChange={setDup} /></div>}
          <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4"><Button kind="secondary" onClick={onCancel}>{t("common.cancel")}</Button><Button busy={busy} disabled={!take.length} onClick={async () => { setBusy(true); await onSave(kind, take.map((r) => r.data) as never); setBusy(false); }}>{t("imp.confirm", { count: take.length })}</Button></div>
        </Panel>
      )}
    </>
  );
}

function PdfReview({ lines, locale, onCancel, onSave }: { lines: string[]; locale: string; onCancel: () => void; onSave: (v: Omit<Invoice, "id">) => Promise<void> }) {
  const { t } = useTranslation(), { ds } = useWorkspace(), { confirm } = useFeedback();
  const g = useMemo(() => readInvoice(lines, locale), [lines, locale]);
  return <Panel title={t("imp.pdfTitle")} note={lines.length ? t("imp.pdfNote") : undefined}><div className="max-w-2xl"><InvoiceForm hints={lines.length > 0} submitLabel={t("imp.confirm", { count: 1 })} onCancel={onCancel}
    start={{ direction: "payable", number: g.number ?? undefined, party: g.party ?? undefined, issued_on: g.issued_on ?? undefined, due_on: g.due_on ?? undefined, amount: g.amount ?? undefined, category: g.category ?? categorize(g.party) ?? "other" }}
    onSubmit={async (v) => { if (ds.invoices.some((x) => keys.invoice(x) === keys.invoice(v)) && !(await confirm(t("imp.pdfDup"), t("imp.includeDup")))) return; await onSave(v); }} /></div></Panel>;
}
