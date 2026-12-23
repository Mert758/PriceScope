// Shape of the program's workspace (public.workspaces.data) and pricing helpers.

export type Link = { cid: string; url?: string; price?: number; force?: boolean }; // force: compare although the barcodes differ
export type Alarm = { type: "below" | "any" | "undercut"; value?: number };
export type Product = {
  id: string; name: string; sku?: string; cost: number; margin: number; me: number; links: Link[]; alarm?: Alarm | null; barcode?: string; brand?: string; paused?: boolean;
};
export type Competitor = { id: string; name: string; url?: string };
export type Rules = { anyChange?: boolean; dropPct?: number; push?: boolean; daily?: boolean;
  risePct?: number; unavailable?: boolean; aboveAvg?: boolean; email?: boolean };
export type WorkspaceData = {
  currency?: string; company?: string; lang?: string; competitors: Competitor[]; products: Product[]; rules: Rules;
};

export type HistRow = { product_id: string; t: string; me: number | null; c: Record<string, number> };

/** step for rounding a price up when there is no competitor price to follow */
const niceStep = (p: number) => (p < 20 ? 0.5 : p < 100 ? 1 : p < 1000 ? 5 : p < 10000 ? 10 : 50);
export const roundNice = (p: number) => Math.ceil(p / niceStep(p) - 1e-9) * niceStep(p);
const upC = (x: number) => Math.ceil(x * 100 - 1e-6) / 100;
const downC = (x: number) => Math.floor(x * 100 + 1e-6) / 100;

/** Smart Pricing Assistant (same rules as the browser): never below the price that keeps the target margin.
 *  match = the cheapest competitor price at or above the floor, exactly; under = 1% below it (at least 1 cent);
 *  premium = the median competitor price; with no usable competitor price, the floor rounded up to a tidy number. */
export function suggest(cost: number, margin: number, comps: number[], strategy = "match") {
  if (!(cost > 0) || !(margin >= 0) || margin >= 95) return null;
  const floor = cost / (1 - margin / 100), floorC = upC(floor);
  const sorted = comps.filter((x) => x > 0).sort((a, b) => a - b);
  let price: number, why: string;
  if (!sorted.length) { price = roundNice(floor); why = "no competitor prices"; }
  else {
    const ok = sorted.filter((x) => x >= floor);
    if (!ok.length) { price = roundNice(floor); why = "all competitors are below your margin floor"; }
    else if (strategy === "premium") { price = Math.max(sorted[Math.floor(sorted.length / 2)], floorC); why = "median of competitors"; }
    else if (strategy === "under") {
      let u = downC(ok[0] * 0.99); if (u >= ok[0]) u = downC(ok[0] - 0.01);
      price = Math.max(u, floorC); why = "1% under the cheapest competitor above your floor";
    }
    else { price = ok[0]; why = ok[0] === sorted[0] ? "matches the lowest competitor" : "matches the lowest competitor above your floor"; }
  }
  price = Math.round(price * 100) / 100;
  return { price, floor: floorC, margin: Math.round(((price - cost) / price) * 1000) / 10, why };
}

/** Latest known row per product from newest-first history rows. */
export function latestByProduct(rows: HistRow[]): Map<string, HistRow> {
  const m = new Map<string, HistRow>();
  for (const r of rows) if (!m.has(r.product_id)) m.set(r.product_id, r);
  return m;
}

export const fmt = (n: number, cur = "TL") => {
  const v = n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return ["$", "€", "£"].includes(cur) ? cur + v : v + " " + cur;
};
