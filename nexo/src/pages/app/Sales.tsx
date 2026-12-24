import { inRange, lineRevenue, type Sale, type SaleItem } from "@engine";
import { Plus, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, ButtonLink, DataTable, Empty, Field, IconButton, Modal, PageHead, SearchBox, useFeedback } from "@/components/ui";
import { orNull, rules, useForm } from "@/lib/form";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";

const total = (s: Pick<Sale, "items">) => s.items.reduce((x, i) => x + lineRevenue(i), 0) / 100;

export default function Sales() {
  const { t } = useTranslation(), { ds, fmt, canEdit, store, reload, remove, base } = useWorkspace(), { range } = usePeriod(), { confirm, attempt } = useFeedback();
  const [q, setQ] = useState(""), [add, setAdd] = useState(false);
  const names = useMemo(() => new Map(ds.customers.map((c) => [c.id, c.name])), [ds.customers]), find = q.trim().toLocaleLowerCase();
  const rows = useMemo(() => ds.sales.filter((s) => inRange(s.sold_on, range) && (!find || `${s.reference ?? ""} ${names.get(s.customer_id ?? "") ?? ""} ${s.items.map((i) => i.description).join(" ")}`.toLocaleLowerCase().includes(find))), [ds.sales, range, find, names]);
  return (
    <>
      <PageHead title={t("sales.title")}><PeriodPicker />{canEdit && <Button onClick={() => setAdd(true)}><Plus size={17} aria-hidden />{t("sales.add")}</Button>}</PageHead>
      {!ds.sales.length ? <div className="panel"><Empty title={t("sales.empty")} action={<ButtonLink kind="secondary" to={`${base}/import`}>{t("nav.import")}</ButtonLink>}>{t("sales.emptyBody")}</Empty></div> : <section className="panel">
        <div className="p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("sales.search")} /></div>
        <DataTable rows={rows} initial={{ key: "date", desc: true }} size={20} empty={<Empty title={t("sales.noMatch")} />} columns={[
          { key: "date", head: t("sales.date"), sort: (s) => s.sold_on, cell: (s) => <span className="whitespace-nowrap">{fmt.date(s.sold_on)}</span> },
          { key: "ref", head: t("sales.reference"), hide: "md", sort: (s) => s.reference ?? "", cell: (s) => s.reference ?? "–" },
          { key: "items", head: t("sales.items"), cell: (s) => <span className="line-clamp-2 min-w-40">{s.items.map((i) => `${fmt.num(i.quantity)} × ${i.description}`).join(", ")}</span> },
          { key: "cust", head: t("sales.customer"), hide: "sm", sort: (s) => names.get(s.customer_id ?? "") ?? "", cell: (s) => names.get(s.customer_id ?? "") ?? <span className="text-muted">{t("sales.walkIn")}</span> },
          { key: "ch", head: t("sales.channel"), hide: "lg", sort: (s) => s.channel ?? "", cell: (s) => s.channel ?? "–" },
          { key: "total", head: t("sales.total"), num: true, sort: total, cell: (s) => <><span className={s.status === "refunded" ? "text-muted line-through" : "font-medium"}>{fmt.money(total(s), true)}</span>{s.status === "refunded" && <span className="block"><Badge>{t("sales.refunded")}</Badge></span>}</> },
          ...(canEdit ? [{ key: "x", head: "", num: true, cell: (s: Sale) => <span className="inline-flex">
            <IconButton label={t(s.status === "refunded" ? "sales.unrefund" : "sales.refund")} icon={s.status === "refunded" ? Undo2 : RotateCcw} onClick={() => void attempt(async () => { await store.setSaleStatus(s.id, s.status === "refunded" ? "completed" : "refunded"); await reload(); }, t("common.saved"))} />
            <IconButton label={t("common.delete")} icon={Trash2} onClick={async () => { if (await confirm(t("sales.deleteConfirm"), t("common.delete"))) void attempt(() => remove("sales", s.id), t("common.deleted")); }} /></span> }] : []),
        ]} />
      </section>}
      {add && <SaleForm onClose={() => setAdd(false)} />}
    </>
  );
}

interface Line { product: string; description: string; quantity: string; price: string; discount: string }
function SaleForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(), { ds, today, store, reload, fmt } = useWorkspace(), { attempt } = useFeedback();
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  const products = ds.products.filter((p) => p.active), blank: Line = { product: "", description: "", quantity: "1", price: "", discount: "" };
  const [lines, setLines] = useState<Line[]>([{ ...blank, product: products[0]?.id ?? "", price: products[0] ? String(products[0].price) : "" }]);
  const f = useForm({ sold_on: today, reference: "", customer: "", channel: "" }, { sold_on: [rules.date, (v) => (v > today ? "imp.err.future" : null)], reference: [rules.max(120)], channel: [rules.max(60)] });
  const set = (i: number, p: Partial<Line>) => setLines((x) => x.map((l, n) => (n === i ? { ...l, ...p } : l)));
  const bad = (l: Line) => ({ description: !l.product && !l.description.trim(), quantity: !(Number(l.quantity) > 0), price: l.price === "" || !(Number(l.price) >= 0), discount: Number(l.discount || 0) < 0 || Number(l.discount || 0) > Number(l.quantity) * Number(l.price) });
  const items = lines.map((l): SaleItem => { const p = ds.products.find((x) => x.id === l.product); return { product_id: p?.id ?? null, description: p?.name ?? l.description.trim(), quantity: Number(l.quantity), unit_price: Number(l.price), unit_cost: p?.unit_cost ?? 0, discount: Number(l.discount || 0) }; });
  const sum = total({ items });
  const submit = async () => {
    setTried(true);
    if (!f.valid() || lines.some((l) => Object.values(bad(l)).some(Boolean))) return;
    setBusy(true);
    const ok = await attempt(async () => { await store.addSale({ sold_on: f.values.sold_on, reference: orNull(f.values.reference), customer_id: orNull(f.values.customer), channel: orNull(f.values.channel), items }); await reload(); return true; }, t("common.saved"));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal title={t("sales.add")} onClose={onClose} wide>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("sales.date")} error={f.errors.sold_on && t(f.errors.sold_on)}>{(a) => <input {...a} {...f.bind("sold_on")} type="date" max={today} />}</Field>
          <Field label={t("sales.customer")}>{(a) => <select {...a} {...f.bind("customer")}><option value="">{t("sales.walkIn")}</option>{[...ds.customers].sort((x, y) => x.name.localeCompare(y.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
          <Field label={`${t("sales.reference")} (${t("common.optional")})`} error={f.errors.reference && t(f.errors.reference)}>{(a) => <input {...a} {...f.bind("reference")} />}</Field>
          <Field label={`${t("sales.channel")} (${t("common.optional")})`} error={f.errors.channel && t(f.errors.channel)}>{(a) => <input {...a} {...f.bind("channel")} list="channels" />}</Field>
          <datalist id="channels">{[...new Set(ds.sales.map((s) => s.channel).filter(Boolean))].slice(0, 20).map((c) => <option key={c} value={c!} />)}</datalist>
        </div>
        <ul className="mt-5 space-y-4 border-t border-line pt-4">{lines.map((l, i) => { const b = tried ? bad(l) : { description: false, quantity: false, price: false, discount: false }; return (
          <li key={i} className="grid grid-cols-6 items-start gap-3 sm:grid-cols-[2.2fr_0.8fr_1fr_1fr_auto]">
            <div className="col-span-6 sm:col-span-1"><Field label={t("sales.product")}>{(a) => <select {...a} value={l.product} onChange={(e) => set(i, { product: e.target.value, price: String(ds.products.find((p) => p.id === e.target.value)?.price ?? l.price) })}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="">{t("sales.freeItem")}</option></select>}</Field>
              {!l.product && <Field className="mt-2" label={t("sales.description")} error={b.description ? t("valid.required") : null}>{(a) => <input {...a} value={l.description} maxLength={300} onChange={(e) => set(i, { description: e.target.value })} />}</Field>}</div>
            <Field className="col-span-2 sm:col-span-1" label={t("sales.quantity")} error={b.quantity ? t("valid.positive") : null}>{(a) => <input {...a} type="number" step="any" min="0" value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />}</Field>
            <Field className="col-span-2 sm:col-span-1" label={t("sales.unitPrice")} error={b.price ? t("valid.nonNegative") : null}>{(a) => <input {...a} type="number" step="0.01" min="0" value={l.price} onChange={(e) => set(i, { price: e.target.value })} />}</Field>
            <Field className="col-span-2 sm:col-span-1" label={t("sales.discount")} error={b.discount ? t("valid.number") : null}>{(a) => <input {...a} type="number" step="0.01" min="0" value={l.discount} onChange={(e) => set(i, { discount: e.target.value })} />}</Field>
            <IconButton label={t("sales.removeItem")} icon={X} className="mt-6" disabled={lines.length === 1} onClick={() => setLines((x) => x.filter((_, n) => n !== i))} />
          </li>); })}</ul>
        <Button className="mt-3" size="sm" kind="secondary" onClick={() => setLines((x) => [...x, blank])}><Plus size={15} aria-hidden />{t("sales.addItem")}</Button>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p>{t("sales.total")}: <strong className="text-lg font-semibold tabular-nums">{Number.isFinite(sum) ? fmt.money(sum, true) : "–"}</strong></p><span className="flex gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{t("common.save")}</Button></span></div>
      </form>
    </Modal>
  );
}
