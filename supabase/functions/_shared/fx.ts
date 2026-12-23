// Exchange rates: European Central Bank reference rates (published once per working day).
// Different currencies are never compared without a rate; the rate's source and date are stored next to the converted price.
import { admin } from "./db.ts";

export type Fx = { base: "EUR"; rates: Record<string, number>; asOf: string; source: string; fetched: string };
export const FX_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

const ALIAS: Record<string, string> = { "$": "USD", "US$": "USD", "€": "EUR", "£": "GBP", "₺": "TRY", "TL": "TRY", "FR.": "CHF", "SFR": "CHF" };
/** "$" / "TL" / "eur" -> "USD" / "TRY" / "EUR"; "" if it is not a currency code */
export const curCode = (c: unknown): string => {
  const x = String(c ?? "").trim().toUpperCase();
  return ALIAS[x] || (/^[A-Z]{3}$/.test(x) ? x : "");
};

export function parseEcb(xml: string): Omit<Fx, "fetched"> | null {
  const asOf = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  const rates: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (Number(m[2]) > 0) rates[m[1]] = Number(m[2]);
  return asOf && Object.keys(rates).length > 5 ? { base: "EUR", rates, asOf, source: "European Central Bank" } : null;
}

/** units of `to` for one unit of `from`, or null when a rate is missing */
export function rate(fx: Pick<Fx, "rates"> | null, from: string, to: string): number | null {
  if (from === to) return 1;
  const a = fx?.rates?.[from], b = fx?.rates?.[to];
  return a && b ? b / a : null;
}

/** stored rates, refreshed when older than 12 hours; rates older than 10 days are not used */
export async function getFx(): Promise<Fx | null> {
  const { data } = await admin.from("settings").select("value").eq("key", "fx").maybeSingle();
  let fx = (data?.value || null) as Fx | null;
  if (!fx || Date.now() - new Date(fx.fetched).getTime() > 12 * 3600e3) {
    try {
      const r = await fetch(FX_URL, { signal: AbortSignal.timeout(8000) });
      const p = r.ok ? parseEcb(await r.text()) : null;
      if (p) {
        fx = { ...p, fetched: new Date().toISOString() };
        await admin.from("settings").upsert({ key: "fx", value: fx, updated_at: fx.fetched });
      }
    } catch (e) { console.error("fx", (e as Error).message); }
  }
  return fx && Date.now() - new Date(fx.asOf).getTime() < 10 * 864e5 ? fx : null;
}
