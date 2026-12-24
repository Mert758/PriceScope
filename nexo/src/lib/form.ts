import { isISODate } from "@engine";
import { useState } from "react";

type Rule = (v: string) => string | null;
/** Rules return a translation key, or null when the value is fine. */
export const rules = {
  required: ((v) => (v.trim() ? null : "valid.required")) as Rule,
  max: (n: number): Rule => (v) => (v.length > n ? "valid.tooLong" : null),
  number: ((v) => (v === "" || Number.isFinite(Number(v)) ? null : "valid.number")) as Rule,
  positive: ((v) => (v === "" ? "valid.required" : Number(v) > 0 && Number(v) < 1e11 ? null : "valid.positive")) as Rule,
  nonNegative: ((v) => (v === "" || (Number(v) >= 0 && Number(v) < 1e11) ? null : "valid.nonNegative")) as Rule,
  date: ((v) => (!v ? "valid.required" : isISODate(v) && v > "1990" && v < "2100" ? null : "valid.date")) as Rule,
  dateOptional: ((v) => (!v || (isISODate(v) && v > "1990" && v < "2100") ? null : "valid.date")) as Rule,
  email: ((v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "valid.email")) as Rule,
};

export function useForm<K extends string>(start: Record<K, string>, check: Partial<Record<K, Rule[]>>) {
  const [values, setValues] = useState(start), [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const test = (k: K, v: string) => check[k]?.map((r) => r(v)).find(Boolean) ?? undefined;
  return {
    values, errors, setErrors,
    set: (k: K, v: string) => { setValues((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); },
    bind: (k: K) => ({ value: values[k], onChange: (e: { target: { value: string } }) => { const v = e.target.value; setValues((x) => ({ ...x, [k]: v })); setErrors((x) => ({ ...x, [k]: undefined })); } }),
    valid: () => {
      const e = Object.fromEntries((Object.keys(values) as K[]).map((k) => [k, test(k, values[k])]).filter(([, v]) => v)) as Partial<Record<K, string>>;
      setErrors(e);
      return Object.keys(e).length === 0;
    },
  };
}
export const orNull = (s: string) => s.trim() || null;
