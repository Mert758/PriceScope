import type { ISODate, Value } from "@engine";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

// Arabic keeps Latin digits: amounts then match invoices and bank statements.
const TAG: Record<string, string> = { en: "en-US", tr: "tr-TR", de: "de-DE", es: "es-ES", ar: "ar-u-nu-latn" };
const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);

export function makeFormat(lang: string, currency: string, t: (k: string) => string) {
  const tag = TAG[lang] ?? "en-US";
  const cache = new Map<string, Intl.NumberFormat>();
  // Inside right-to-left text, signs and currency symbols jump to the wrong side. Numbers are therefore
  // written the Latin way in Arabic and wrapped in direction marks (U+2066, U+2069).
  const rtl = lang === "ar";
  const nf = (o: Intl.NumberFormatOptions) => {
    const k = JSON.stringify(o);
    let f = cache.get(k);
    if (!f) cache.set(k, (f = new Intl.NumberFormat(rtl ? "en-US" : tag, o.style === "currency" ? { ...o, currencyDisplay: "narrowSymbol" } : o)));
    return { format: (v: number) => (rtl ? `\u2066${f.format(v)}\u2069` : f.format(v)) };
  };
  const df = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { ...o, timeZone: "UTC" });
  const short = df({ day: "numeric", month: "short" }), full = df({ day: "numeric", month: "short", year: "numeric" });
  const my = df({ month: "long", year: "numeric" }), mShort = df({ month: "short", year: "2-digit" });
  const f = {
    lang,
    /** Whole units from 100 upwards, cents below, unless `exact`. */
    money: (v: number, exact = false) => nf({ style: "currency", currency, ...(exact || Math.abs(v) < 100 ? { minimumFractionDigits: Number.isInteger(v) && !exact ? 0 : undefined } : { maximumFractionDigits: 0 }) }).format(v === 0 ? 0 : v),
    compact: (v: number) => nf({ style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v),
    pct: (v: number, signed = false) => nf({ style: "percent", minimumFractionDigits: Math.abs(v) < 1 ? 1 : 0, maximumFractionDigits: Math.abs(v) < 1 ? 1 : 0, signDisplay: signed ? "exceptZero" : "auto" }).format(v),
    /** Difference between two percentages, in points: from 7% to 8% is 1 point, not 1%. */
    pt: (v: number, signed = false) => t("common.points").replace("{{value}}", nf({ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: signed ? "exceptZero" : "auto" }).format(v * 100)),
    int: (v: number) => nf({ maximumFractionDigits: 0 }).format(v),
    num: (v: number) => nf({ maximumFractionDigits: 1 }).format(v),
    date: (d: ISODate) => full.format(utc(d)),
    day: (d: ISODate) => short.format(utc(d)),
    month: (m: string) => my.format(utc(`${m.slice(0, 7)}-01`)),
    monthShort: (m: string) => mShort.format(utc(`${m.slice(0, 7)}-01`)),
    value(v: Value): string {
      switch (v.k) {
        case "money": return f.money(v.v);
        case "pct": return f.pct(v.v);
        case "pt": return f.pt(v.v);
        case "int": return f.int(v.v);
        case "num": return f.num(v.v);
        case "date": return f.date(v.v);
        case "category": return t(`cat.${v.v}`);
        case "text": return v.v.startsWith("@") ? t(`row.${v.v.slice(1)}`) : v.v;
      }
    },
    params: (p: Record<string, Value> | undefined) => Object.fromEntries(Object.entries(p ?? {}).map(([k, v]) => [k, f.value(v)])),
  };
  return f;
}
export type Format = ReturnType<typeof makeFormat>;

export function useFormat(currency = "USD"): Format {
  const { t, i18n } = useTranslation();
  return useMemo(() => makeFormat(i18n.language, currency, t), [i18n.language, currency, t]);
}
