import { Field } from "./ui.tsx";
export interface CompanyForm { name: string; industry: string; size: string; country: string; currency: string; time_zone: string }
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const EMPTY_COMPANY: CompanyForm = { name: "", industry: "", size: "1-10", country: "", currency: "USD", time_zone: zone };
const CURRENCIES = Intl.supportedValuesOf("currency"), ZONES = [...new Set(["UTC", zone, ...Intl.supportedValuesOf("timeZone")])];
export function CompanyFields({ value: v, onChange, disabled }: { value: CompanyForm; onChange: (v: CompanyForm) => void; disabled?: boolean }) {
  const p = (k: keyof CompanyForm) => ({ className: "input", disabled, value: v[k], onChange: (e: { target: { value: string } }) => onChange({ ...v, [k]: e.target.value }) });
  return <div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2"><Field label="Company name"><input {...p("name")} maxLength={120} required /></Field></div><Field label="Industry"><input {...p("industry")} maxLength={80} /></Field><Field label="People"><select {...p("size")}>{["1-10", "11-50", "51-200", "201-1000", "1000+"].map((s) => <option key={s}>{s}</option>)}</select></Field><Field label="Country"><input {...p("country")} maxLength={60} autoComplete="country-name" /></Field>
    <Field label="Currency" hint="Used in all registers. Amounts are not converted."><select {...p("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Time zone"><select {...p("time_zone")}>{ZONES.map((c) => <option key={c}>{c}</option>)}</select></Field></div>;
}
