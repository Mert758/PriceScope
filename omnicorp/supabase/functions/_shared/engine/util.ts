import type { Context, DepartmentOutput, Rec } from "./types.ts";

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
export const has = (v: unknown) => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
export const str = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const avg = (a: number[]) => (a.length ? sum(a) / a.length : 0);
export const by = (rs: Rec[], key: string, order: 1 | -1 = 1) =>
  [...rs].sort((a, b) => (str(a[key]) < str(b[key]) ? -1 : str(a[key]) > str(b[key]) ? 1 : 0) * order);
export const top = (rs: Rec[], f: (r: Rec) => number) => [...rs].sort((a, b) => f(b) - f(a));
export const group = (rs: Rec[], key: string): Record<string, Rec[]> => {
  const g: Record<string, Rec[]> = {};
  for (const r of rs) (g[str(r[key]) || "Unspecified"] ??= []).push(r);
  return g;
};
export const plural = (n: number, one: string, many = one + "s") => `${fmt(n)} ${n === 1 ? one : many}`;
export const fmt = (n: number, d = 0) => new Intl.NumberFormat("en", { maximumFractionDigits: d }).format(n);
export const pct = (n: number, d = 1) => `${fmt(n, d)}%`;
export const money = (n: number, currency: string) => {
  const small = Math.abs(n) < 100 && !Number.isInteger(n);
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: small ? 2 : 0, minimumFractionDigits: small ? 2 : 0 }).format(n);
  } catch { return `${fmt(n)} ${currency}`; }
};
export const list = (a: string[], max = 4) => {
  const s = a.slice(0, max);
  const rest = a.length - s.length;
  if (rest > 0) return `${s.join(", ")} and ${rest} more`;
  return s.length > 1 ? `${s.slice(0, -1).join(", ")} and ${s[s.length - 1]}` : s[0] ?? "";
};
export const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
/** Stays within the year 9999, so an absurd number cannot produce an impossible date. */
export const addDays = (d: string, n: number) => new Date(Math.max(-6e13, Math.min(253402214400000, Date.parse(d) + (Number.isFinite(n) ? n : 0) * 864e5))).toISOString().slice(0, 10);
/** A real calendar day: 30 February is refused. */
export const isDay = (v: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const t = new Date(v + "T00:00:00Z"); return !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v; };

/** Least-squares line through equally spaced points. */
export function trend(y: number[]) {
  const n = y.length;
  if (n < 3) return null;
  const mx = (n - 1) / 2, my = avg(y);
  let sxy = 0, sxx = 0, syy = 0;
  y.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; syy += (v - my) ** 2; });
  const slope = sxy / sxx;
  return { slope, next: my + slope * (n - mx), r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}

export const figure = (r: DepartmentOutput | undefined, key: string) => r?.figures.find((f) => f.key === key)?.value;
/** A figure another department reported in this command. */
export const from = (c: Context, slug: string, key: string) => figure(c.reports[slug], key);

/** Lower case without accents, so Turkish and English stems match alike. */
export const fold = (s: string) =>
  s.toLocaleLowerCase("en").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const LAUNCH = new Set(["launch_company", "launch_product", "business_plan", "expansion"]);
export const isLaunch = (c: Context) => LAUNCH.has(c.intent);
/** Price to plan with: what the person said, else what Product reported. */
export const planPrice = (c: Context) => c.params.unit_price ?? from(c, "product", "unit_price");
export const planCost = (c: Context) => c.params.unit_cost ?? from(c, "procurement", "unit_cost");
export const planUnits = (c: Context) => c.params.monthly_units ?? from(c, "sales", "monthly_units");
export const months = (c: Context) => c.params.timeline_months ?? 12;
