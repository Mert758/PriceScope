import { productStats, type Product, type ProductFlag, type ProductStat } from "@engine";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Sparkline } from "@/components/marks";
import { Badge, Button, Check, DataTable, Delta, Empty, Field, IconButton, Modal, PageHead, Panel, SearchBox, useFeedback, type Tone } from "@/components/ui";
import { orNull, rules, useForm } from "@/lib/form";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";

const TONE: Record<ProductFlag, Tone> = { most_profitable: "good", best_seller: "info", least_profitable: "neutral", declining: "bad", rising_cost: "warn", loss_making: "bad" };

export default function Products() {
  const { t } = useTranslation(), { ledger, fmt, canEdit, remove } = useWorkspace(), { range, prev } = usePeriod(), { confirm, attempt } = useFeedback();
  const [q, setQ] = useState(""), [flag, setFlag] = useState<ProductFlag | "">(""), [edit, setEdit] = useState<Product | "new" | null>(null);
  const stats = useMemo(() => productStats(ledger, range, prev), [ledger, range, prev]);
  const rows = stats.filter((s) => (!flag || s.flags.includes(flag)) && `${s.product.name} ${s.product.sku ?? ""} ${s.product.category ?? ""}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).map((s) => ({ ...s, id: s.product.id }));
  const flags = Object.keys(TONE) as ProductFlag[];
  const todo = stats.filter((s) => s.units > 0 && s.advice !== "keep" && s.advice !== "protect").sort((a, b) => b.revenue - a.revenue).slice(0, 6);
  const p = (v: number) => fmt.pct(v, true);
  return (
    <>
      <PageHead title={t("prod.title")}><PeriodPicker />{canEdit && <Button onClick={() => setEdit("new")}><Plus size={17} aria-hidden />{t("prod.add")}</Button>}</PageHead>
      <div className="space-y-4">
        {todo.length > 0 && <Panel title={t("prod.advice")}><ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">{todo.map((s) => <li key={s.product.id} className="text-[15px]"><span className="font-medium">{s.product.name}</span> <Flags s={s} /><p className="text-sm text-soft">{t(`prod.adv.${s.advice}`)}.{s.advice === "reprice" && s.targetPrice ? ` ${t("prod.targetPrice", { price: fmt.money(s.targetPrice, true) })}` : ""}</p></li>)}</ul></Panel>}
        <section className="panel">
          <div className="flex flex-wrap items-center gap-3 p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("prod.search")} />
            <select className="field w-auto" aria-label={t("cust.status")} value={flag} onChange={(e) => setFlag(e.target.value as ProductFlag)}><option value="">{t("common.all")}</option>{flags.map((f) => <option key={f} value={f}>{t(`prod.flag.${f}`)}</option>)}</select></div>
          <DataTable rows={rows} initial={{ key: "profit", desc: true }} size={20}
            empty={stats.length ? <Empty title={t("prod.noMatch")} /> : <Empty title={t("prod.empty")}>{t("prod.emptyBody")}</Empty>}
            columns={[
              { key: "name", head: t("prod.name"), sort: (s) => s.product.name, cell: (s) => <div className="min-w-40"><span className="font-medium">{s.product.name}</span><span className="block text-muted">{[s.product.category, s.product.sku].filter(Boolean).join(", ")}</span><Flags s={s} /></div> },
              { key: "price", head: t("prod.price"), num: true, sort: (s) => s.product.price, cell: (s) => fmt.money(s.product.price, true) },
              { key: "cost", head: t("prod.unitCost"), num: true, hide: "md", sort: (s) => s.avgCost, cell: (s) => <>{fmt.money(s.avgCost, true)}{s.costChange !== null && Math.abs(s.costChange) >= 0.01 && <span className="block"><Delta value={s.costChange} inverse format={p} /></span>}</> },
              { key: "units", head: t("prod.units"), num: true, sort: (s) => s.units, cell: (s) => (s.units ? fmt.num(s.units) : <span className="text-muted">{t("prod.notSold")}</span>) },
              { key: "revenue", head: t("prod.revenue"), num: true, hide: "sm", sort: (s) => s.revenue, cell: (s) => fmt.money(s.revenue) },
              { key: "tcost", head: t("prod.cost"), num: true, hide: "lg", sort: (s) => s.cost, cell: (s) => fmt.money(s.cost) },
              { key: "profit", head: t("prod.profit"), num: true, sort: (s) => s.grossProfit, cell: (s) => <span className="font-medium">{fmt.money(s.grossProfit)}</span> },
              { key: "margin", head: t("prod.margin"), num: true, hide: "sm", sort: (s) => s.margin, cell: (s) => (s.revenue ? fmt.pct(s.margin) : "–") },
              { key: "trend", head: t("prod.trend"), num: true, hide: "md", sort: (s) => s.trend ?? -9, cell: (s) => <span className="inline-flex items-center gap-2">{s.units > 0 && <Sparkline values={s.spark} label={t("prod.trend")} />}<span className="w-16">{s.trend === null ? "–" : <Delta value={s.trend} format={p} />}</span></span> },
              ...(canEdit ? [{ key: "x", head: "", num: true, cell: (s: ProductStat) => <span className="inline-flex"><IconButton label={`${t("common.edit")}: ${s.product.name}`} icon={Pencil} onClick={() => setEdit(s.product)} /><IconButton label={`${t("common.delete")}: ${s.product.name}`} icon={Trash2} onClick={async () => { if (await confirm(t("prod.deleteConfirm", { name: s.product.name }), t("common.delete"))) void attempt(() => remove("products", s.product.id), t("common.deleted")); }} /></span> }] : []),
            ]} />
        </section>
      </div>
      {edit && <ProductForm product={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
const Flags = ({ s }: { s: ProductStat }) => { const { t } = useTranslation(); return s.flags.length ? <span className="mt-1 flex flex-wrap gap-1">{s.flags.map((f) => <Badge key={f} tone={TONE[f]}>{t(`prod.flag.${f}`)}</Badge>)}</span> : null; };

function ProductForm({ product: p, onClose }: { product: Product | null; onClose: () => void }) {
  const { t } = useTranslation(), { save, ds } = useWorkspace(), { attempt } = useFeedback(), [busy, setBusy] = useState(false), [active, setActive] = useState(p?.active ?? true);
  const f = useForm({ name: p?.name ?? "", sku: p?.sku ?? "", category: p?.category ?? "", price: p ? String(p.price) : "", cost: p ? String(p.unit_cost) : "", supplier: ds.suppliers.find((s) => s.id === p?.supplier_id)?.name ?? "" },
    { name: [rules.required, rules.max(200)], sku: [rules.max(80)], category: [rules.max(80)], supplier: [rules.max(160)], price: [rules.required, rules.nonNegative], cost: [rules.nonNegative] });
  const submit = async () => {
    if (!f.valid()) return;
    setBusy(true);
    const ok = await attempt(async () => {
      const wanted = f.values.supplier.trim();
      const supplier = wanted ? ds.suppliers.find((s) => s.name.toLocaleLowerCase() === wanted.toLocaleLowerCase()) ?? (await save("suppliers", { name: wanted, email: null })) : null;
      await save("products", { id: p?.id, name: f.values.name.trim(), sku: orNull(f.values.sku), category: orNull(f.values.category), price: Number(f.values.price), unit_cost: Number(f.values.cost || 0), supplier_id: supplier?.id ?? null, active });
      return true;
    }, t("common.saved"));
    setBusy(false);
    if (ok) onClose();
  };
  const text = (k: "name" | "sku" | "category" | "supplier", list?: string) => <Field label={t(`prod.${k}`)} error={f.errors[k] && t(f.errors[k])} className={k === "name" ? "sm:col-span-2" : ""}>{(a) => <input {...a} {...f.bind(k)} list={list} />}</Field>;
  return (
    <Modal title={p ? p.name : t("prod.add")} onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="grid gap-4 sm:grid-cols-2">
        {text("name")}
        <Field label={t("prod.price")} error={f.errors.price && t(f.errors.price)}>{(a) => <input {...a} {...f.bind("price")} type="number" inputMode="decimal" step="0.01" min="0" />}</Field>
        <Field label={t("prod.unitCost")} error={f.errors.cost && t(f.errors.cost)}>{(a) => <input {...a} {...f.bind("cost")} type="number" inputMode="decimal" step="0.0001" min="0" />}</Field>
        {text("category", "prod-cats")}{text("sku")}{text("supplier", "prod-sup")}
        <datalist id="prod-cats">{[...new Set(ds.products.map((x) => x.category).filter(Boolean))].map((c) => <option key={c} value={c!} />)}</datalist><datalist id="prod-sup">{ds.suppliers.map((s) => <option key={s.id} value={s.name} />)}</datalist>
        <div className="self-end pb-2"><Check label={t("prod.active")} checked={active} onChange={setActive} /></div>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{t("common.save")}</Button></div>
      </form>
    </Modal>
  );
}
