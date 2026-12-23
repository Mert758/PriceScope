import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, PageHead, Panel, useFeedback } from "@/components/ui";
import { explain } from "@/data/live-store";
import { rules, useForm } from "@/lib/form";
import { db } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";

export default function Help() {
  const { t } = useTranslation(), { store, ds } = useWorkspace(), { attempt } = useFeedback(), [busy, setBusy] = useState(false);
  const f = useForm({ subject: "", body: "" }, { subject: [rules.required, (v) => (v.trim().length < 3 ? "valid.required" : null), rules.max(160)], body: [rules.required, (v) => (v.trim().length < 10 ? "contact.short" : null), rules.max(5000)] });
  const send = async () => {
    if (!f.valid()) return;
    setBusy(true);
    const ok = await attempt(async () => { const { error } = await db().rpc("report_issue", { p_business: ds.business.id, p_subject: f.values.subject, p_body: f.values.body }); if (error) throw explain(error); return true; }, t("help.sent"));
    if (ok) { f.set("subject", ""); f.set("body", ""); }
    setBusy(false);
  };
  return <><PageHead title={t("help.title")} /><div className="grid items-start gap-4 xl:grid-cols-2">
    <Panel title={t("help.definitions")}><dl className="space-y-3">{(["revenue", "cogs", "grossProfit", "expenses", "netProfit", "cash"] as const).map((k) => <div key={k}><dt className="font-medium">{t(`metric.${k}`)}</dt><dd className="max-w-prose text-[15px] text-soft">{t(`help.d.${k}`)}</dd></div>)}</dl><p className="mt-4 max-w-prose text-[15px] text-soft">{t("help.taxNote")}</p></Panel>
    <Panel title={t("help.report")}>{store.mode === "demo" ? <p className="text-muted">{t("help.demo")}</p> : <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Field label={t("help.subject")} error={f.errors.subject && t(f.errors.subject)}>{(a) => <input {...a} {...f.bind("subject")} />}</Field><Field label={t("help.body")} error={f.errors.body && t(f.errors.body)}>{(a) => <textarea {...a} {...f.bind("body")} rows={6} />}</Field><Button type="submit" busy={busy}>{t("help.send")}</Button></form>}</Panel>
  </div></>;
}
