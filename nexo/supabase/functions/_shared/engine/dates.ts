import type { ISODate, Range } from "./types.ts";

const DAY = 86_400_000;
const ms = (d: ISODate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (t: number): ISODate => new Date(t).toISOString().slice(0, 10);

export const isISODate = (s: unknown): s is ISODate =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s)) && iso(ms(s)) === s;

/** Today on the reader's own calendar. */
export const localToday = (now = new Date()): ISODate =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export const addDays = (d: ISODate, n: number): ISODate => iso(ms(d) + n * DAY);
export const daysBetween = (a: ISODate, b: ISODate) => Math.round((ms(b) - ms(a)) / DAY);
export const rangeDays = (r: Range) => daysBetween(r.from, r.to) + 1;
/** 0 = Sunday. */
export const weekday = (d: ISODate) => new Date(ms(d)).getUTCDay();
export const inRange = (d: ISODate, r: Range) => d >= r.from && d <= r.to;
export const monthOf = (d: ISODate) => d.slice(0, 7);

/** Adds calendar months; 31 January + 1 month = 28/29 February. */
export function addMonths(d: ISODate, n: number): ISODate {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m, Math.min(+d.slice(8, 10), last)));
}

export const monthRange = (month: string): Range => ({ from: `${month}-01`, to: addDays(addMonths(`${month}-01`, 1), -1) });

/** One rolling calendar month ending on `to`. Contains each monthly bill exactly once. */
export const rollingMonth = (to: ISODate, back = 0): Range => {
  const end = addMonths(to, -back);
  return { from: addDays(addMonths(to, -back - 1), 1), to: end };
};

export type Preset = "today" | "7d" | "30d" | "6m" | "1y";
export const PRESETS: Preset[] = ["today", "7d", "30d", "6m", "1y"];

export function presetRange(p: Preset, today: ISODate): Range {
  switch (p) {
    case "today": return { from: today, to: today };
    case "7d": return { from: addDays(today, -6), to: today };
    case "30d": return { from: addDays(today, -29), to: today };
    case "6m": return { from: addDays(addMonths(today, -6), 1), to: today };
    case "1y": return { from: addDays(addMonths(today, -12), 1), to: today };
  }
}

/** The period of equal length directly before `r`. Month-based presets step back by months. */
export function previousRange(r: Range, preset?: Preset): Range {
  const to = addDays(r.from, -1);
  if (preset === "6m") return { from: addMonths(r.from, -6), to };
  if (preset === "1y") return { from: addMonths(r.from, -12), to };
  return { from: addDays(r.from, -rangeDays(r)), to };
}

export type Bucket = "day" | "week" | "month";
export const bucketFor = (r: Range): Bucket => {
  const n = rangeDays(r);
  return n <= 45 ? "day" : n <= 190 ? "week" : "month";
};

/** Splits a range into consecutive days, 7-day blocks or calendar months. Edge buckets are clipped to the range. */
export function buckets(r: Range, b: Bucket): Range[] {
  const out: Range[] = [];
  let from = r.from;
  while (from <= r.to) {
    const end = b === "day" ? from : b === "week" ? addDays(from, 6) : monthRange(monthOf(from)).to;
    const to = end > r.to ? r.to : end;
    out.push({ from, to });
    from = addDays(to, 1);
  }
  return out;
}
