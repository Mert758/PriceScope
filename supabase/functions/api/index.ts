// api: read-only JSON API for customers whose plan includes API access. Authorization: Bearer ps_… (made under Settings in the program).
//   GET /api/products                       products with their latest prices and the state of every source
//   GET /api/products/{id}/history?days=30  recorded prices ("seen" lists the competitors really read at that moment)
//   GET /api/competitors
// At most 60 requests per minute per key.
import { admin } from "../_shared/db.ts";
import type { WorkspaceData } from "../_shared/workspace.ts";
import { route } from "./route.ts";

const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function all<T>(q: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, max = 10000): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < max) {
    const { data, error } = await q(rows.length, rows.length + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data || []) as T[]));
    if (((data || []) as T[]).length < 1000) break;
  }
  return rows;
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return out({ error: "GET only" }, 405);
  try {
    const key = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!/^ps_[0-9a-f]{48}$/.test(key)) return out({ error: "missing or malformed API key" }, 401);
    const { data: k, error } = await admin.rpc("api_key_use", { h: await sha(key) });
    if (error) throw new Error(error.message);
    if (!k) return out({ error: "unknown API key" }, 401);
    if (!k.allowed) return out({ error: "the plan has no API access or the subscription is not active" }, 403);
    if (k.limited) return out({ error: "rate limit: 60 requests per minute" }, 429);

    const r = route(new URL(req.url));
    if (!r) return out({ error: "unknown address" }, 404);
    const { data: w } = await admin.from("workspaces").select("data,last_check").eq("account_id", k.account).maybeSingle();
    const ws = (w?.data || {}) as Partial<WorkspaceData>;
    const name = (cid: string) => ws.competitors?.find((c) => c.id === cid)?.name || cid;
    if (r.kind === "competitors") return out({ data: (ws.competitors || []).map((c) => ({ id: c.id, name: c.name, url: c.url || null })) });
    if (r.kind === "history") {
      const p = ws.products?.find((x) => x.id === r.id);
      if (!p) return out({ error: "unknown product" }, 404);
      const since = new Date(Date.now() - r.days * 864e5).toISOString();
      const rows = await all<{ t: string; me: number | null; c: Record<string, number>; source: string; seen: string[] | null }>((a, b) =>
        admin.from("price_history").select("t,me,c,source,seen").eq("account_id", k.account).eq("product_id", p.id).gte("t", since).order("t").order("id").range(a, b));
      return out({ product: { id: p.id, name: p.name }, currency: ws.currency || null, data: rows.map((h) => ({ observed_at: h.t, own_price: h.me, source: h.source,
        prices: Object.entries(h.c || {}).map(([cid, price]) => ({ competitor_id: cid, competitor: name(cid), price, read_now: h.seen ? h.seen.includes(cid) : null })) })) });
    }
    const [lp, ls] = await Promise.all([
      all<{ product_id: string; t: string; c: Record<string, number> }>((a, b) => admin.rpc("latest_prices", { aid: k.account }).order("product_id").range(a, b)),
      all<{ product_id: string; cid: string; status: string; error: string; ok_at: string | null }>((a, b) =>
        admin.from("link_status").select("product_id,cid,status,error,ok_at").eq("account_id", k.account).order("product_id").order("cid").range(a, b)),
    ]);
    const L = new Map(lp.map((x) => [x.product_id, x])), S = new Map(ls.map((x) => [x.product_id + "|" + x.cid, x]));
    return out({ currency: ws.currency || null, last_check: w?.last_check || null, data: (ws.products || []).map((p) => ({ id: p.id, name: p.name, sku: p.sku || null, barcode: p.barcode || null, own_price: p.me,
      competitors: (p.links || []).map((l) => { const s = S.get(p.id + "|" + l.cid);
        return { competitor_id: l.cid, competitor: name(l.cid), url: l.url || null, price: L.get(p.id)?.c?.[l.cid] ?? l.price ?? null, status: s?.status || "not_checked", error: s?.error || null, last_read: s?.ok_at || null }; }) })) });
  } catch (e) {
    console.error(e);
    return out({ error: "server" }, 500);
  }
});
