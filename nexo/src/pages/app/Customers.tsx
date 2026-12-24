import { customerStats, type Customer, type CustomerStat } from "@engine";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, DataTable, Empty, Field, IconButton, Modal, PageHead, Panel, SearchBox, useFeedback, type Tone } from "@/components/ui";
import { download, toCsv } from "@/lib/csv";
import { orNull, rules, useForm } from "@/lib/form";
import { PeriodPicker, usePeriod } from "@/lib/period";
import { useWorkspace } from "@/lib/workspace";

type St = "active" | "declining" | "inactive" | "none";
const status = (c: CustomerStat): St => (!c.last ? "none" : c.inactive ? "inactive" : c.declining ? "declining" : "active");
const TONE: Record<St, Tone> = { active: "good", declining: "warn", inactive: "bad", none: "neutral" };

export default function Customers() {
  const { t } = useTranslation(), { ledger, today, fmt, canEdit, remove } = useWorkspace(), { range, prev } = usePeriod(), { confirm, attempt } = useFeedback();
  const [q, setQ] = useState(""), [st, setSt] = useState<St | "">(""), [edit, setEdit] = useState<Customer | "new" | null>(null);
  const o = useMemo(() => customerStats(ledger, range, prev, today), [ledger, range, prev, today]);
  const less = o.rows.filter((c) => c.declining).sort((a, b) => b.earlier - b.recent - (a.earlier - a.recent));
  const gone = o.rows.filter((c) => c.inactive), once = useMemo(() => { const n = new Map<string, number>(); for (const s of ledger.sales) if (s.customer_id) n.set(s.customer_id, (n.get(s.customer_id) ?? 0) + 1); return o.rows.filter((c) => n.get(c.customer.id) === 1 && (c.daysSince ?? 0) > 30); }, [o, ledger]);
  const rows = o.rows.filter((c) => (!st || status(c) === st) && `${c.customer.name} ${c.customer.email ?? ""} ${c.customer.phone ?? ""}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).map((c) => ({ ...c, id: c.customer.id }));
  const save = (name: string, list: CustomerStat[]) => download(`${name}.csv`, toCsv([t("cust.name"), t("cust.email"), t("cust.phone"), t("cust.last"), t("cust.earlier"), t("cust.recent")], list.map((c) => [c.customer.name, c.customer.email, c.customer.phone, c.last, c.earlier, c.recent])));
  const facts: [string, string, string?][] = [["total", fmt.int(o.total)], ["fresh", fmt.int(o.fresh)], ["returning", fmt.int(o.returning)], ["average", fmt.money(o.averageSpend)], ["frequency", fmt.num(o.frequency)], ["inactive", fmt.int(o.inactive), t("cust.inactiveNote")], ["retention", o.retention === null ? "–" : fmt.pct(o.retention), t("cust.retentionNote")]];
  const camps: [string, CustomerStat[]][] = [["quiet", gone], ["less", less], ["first", once]];
  return (
    <>
      <PageHead title={t("cust.title")}><PeriodPicker />{canEdit && <Button onClick={() => setEdit("new")}><Plus size={17} aria-hidden />{t("cust.add")}</Button>}</PageHead>
      {!o.total ? <div className="panel"><Empty title={t("cust.empty")}>{t("cust.emptyBody")}</Empty></div> : <div className="space-y-4">
        <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-3 lg:grid-cols-4">{facts.map(([k, v, note]) => <div key={k}><dt className="text-sm text-soft">{t(`cust.${k}`)}</dt><dd className="mt-0.5 text-2xl font-semibold tracking-tight">{v}</dd>{note && <dd className="mt-0.5 text-[13px] leading-snug text-muted">{note}</dd>}</div>)}</dl>
        <p className="text-sm text-muted">{t("cust.coverage", { share: fmt.pct(o.coverage) })}</p>
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title={t("cust.declining")} flush={less.length > 0}>{less.length ? <DataTable size={6} rows={less.map((c) => ({ ...c, id: c.customer.id }))} empty={null} columns={[{ key: "n", head: t("cust.name"), cell: (c) => <span className="font-medium">{c.customer.name}</span> }, { key: "l", head: t("cust.last"), num: true, hide: "sm", cell: (c) => fmt.date(c.last!) }, { key: "e", head: t("cust.earlier"), num: true, cell: (c) => fmt.money(c.earlier) }, { key: "r", head: t("cust.recent"), num: true, cell: (c) => <span className="font-medium text-neg">{fmt.money(c.recent)}</span> }]} /> : <p className="text-sm text-muted">{t("cust.decliningNone")}</p>}</Panel>
          <Panel title={t("cust.campaigns")}><ul className="space-y-4">{camps.filter(([, l]) => l.length).map(([k, l]) => <li key={k} className="flex flex-wrap items-start justify-between gap-3"><div className="max-w-md min-w-0"><h3 className="text-[15px]">{t(`cust.camp.${k}`)}</h3><p className="text-sm text-soft">{t(`cust.camp.${k}Body`, { count: l.length })}</p></div><Button size="sm" kind="secondary" onClick={() => save(t(`cust.camp.${k}`), l)}><Download size={15} aria-hidden />{t("cust.exportList")}</Button></li>)}</ul>{camps.every(([, l]) => !l.length) && <p className="text-sm text-muted">{t("cust.decliningNone")}</p>}</Panel>
        </div>
        <section className="panel">
          <div className="flex flex-wrap items-center gap-3 p-4 pb-3"><SearchBox value={q} onChange={setQ} label={t("cust.search")} /><select className="field w-auto" aria-label={t("cust.status")} value={st} onChange={(e) => setSt(e.target.value as St)}><option value="">{t("common.all")}</option>{(Object.keys(TONE) as St[]).map((s) => <option key={s} value={s}>{t(`cust.st.${s}`)}</option>)}</select></div>
          <DataTable rows={rows} initial={{ key: "spend", desc: true }} size={20} empty={<Empty title={t("cust.noMatch")} />} columns={[
            { key: "name", head: t("cust.name"), sort: (c) => c.customer.name, cell: (c) => <><span className="font-medium">{c.customer.name}</span><span className="block text-muted max-sm:hidden">{c.customer.email ?? c.customer.phone}</span></> },
            { key: "orders", head: t("cust.orders"), num: true, hide: "sm", sort: (c) => c.orders, cell: (c) => fmt.int(c.orders) }, { key: "spend", head: t("cust.spend"), num: true, sort: (c) => c.spend, cell: (c) => fmt.money(c.spend) },
            { key: "last", head: t("cust.last"), num: true, hide: "sm", sort: (c) => c.last ?? "", cell: (c) => (c.last ? fmt.date(c.last) : t("cust.never")) }, { key: "st", head: t("cust.status"), sort: status, cell: (c) => <Badge tone={TONE[status(c)]}>{t(`cust.st.${status(c)}`)}</Badge> },
            ...(canEdit ? [{ key: "x", head: "", num: true, cell: (c: CustomerStat) => <span className="inline-flex"><IconButton label={`${t("common.edit")}: ${c.customer.name}`} icon={Pencil} onClick={() => setEdit(c.customer)} /><IconButton label={`${t("common.delete")}: ${c.customer.name}`} icon={Trash2} onClick={async () => { if (await confirm(t("cust.deleteConfirm", { name: c.customer.name }), t("common.delete"))) void attempt(() => remove("customers", c.customer.id), t("common.deleted")); }} /></span> }] : []),
          ]} />
        </section>
      </div>}
      {edit && <CustomerForm customer={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function CustomerForm({ customer: c, onClose }: { customer: Customer | null; onClose: () => void }) {
  const { t } = useTranslation(), { save } = useWorkspace(), { attempt } = useFeedback(), [busy, setBusy] = useState(false);
  const f = useForm({ name: c?.name ?? "", email: c?.email ?? "", phone: c?.phone ?? "" }, { name: [rules.required, rules.max(200)], email: [rules.email, rules.max(254)], phone: [rules.max(40)] });
  const submit = async () => {
    if (!f.valid()) return;
    setBusy(true);
    const ok = await attempt(() => save("customers", { id: c?.id, name: f.values.name.trim(), email: orNull(f.values.email), phone: orNull(f.values.phone) }), t("common.saved"));
    setBusy(false);
    if (ok) onClose();
  };
  return <Modal title={c ? c.name : t("cust.add")} onClose={onClose}><form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
    {(["name", "email", "phone"] as const).map((k) => <Field key={k} label={t(`cust.${k}`)} error={f.errors[k] && t(f.errors[k])}>{(a) => <input {...a} {...f.bind(k)} type={k === "email" ? "email" : k === "phone" ? "tel" : "text"} />}</Field>)}
    <div className="flex justify-end gap-2"><Button kind="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" busy={busy}>{t("common.save")}</Button></div></form></Modal>;
}
