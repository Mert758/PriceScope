// check-prices: reads competitor product pages and records price changes.
//  - called every 15 minutes by pg_cron (header x-cron-secret) -> every account that is due by its plan
//  - called by a signed-in customer ("Check now") -> only that customer's account
import { json, preflight } from "../_shared/http.ts";
import { admin, getAccount, getPricing, isActive, planOf, userFrom, type Account, type Pricing } from "../_shared/db.ts";
import { extractPrice, extractSocial, type Social } from "../_shared/parse.ts";
import { fetchPage } from "../_shared/fetcher.ts";
import { pt, sendPush } from "../_shared/push.ts";
import { fmt, latestByProduct, type HistRow, type WorkspaceData } from "../_shared/workspace.ts";
import { evaluate } from "./evaluate.ts";

const EVERY: Record<string, number> = { "15min": 15, hourly: 60, daily: 1440 };
const CONCURRENCY = 4;

type Result = { account: string; checked: number; found: number; changes: number; errors: { prod: string; comp: string; error: string }[] };

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()!); }));
}

async function checkAccount(acc: Account, pr: Pricing): Promise<Result> {
  const res: Result = { account: acc.id, checked: 0, found: 0, changes: 0, errors: [] };
  const { data: wsRow } = await admin.from("workspaces").select("data").eq("account_id", acc.id).maybeSingle();
  const ws = (wsRow?.data || { competitors: [], products: [], rules: {} }) as WorkspaceData;
  ws.rules = ws.rules || {};
  const lang = ws.lang || "tr", cur = ws.currency || "TL";
  const plan = planOf(pr, acc.plan);
  const products = (ws.products || []).slice(0, plan.products || 100000);
  const compName = (cid: string) => ws.competitors?.find((c) => c.id === cid)?.name || "?";
  // plan limits are enforced here too (the browser could be bypassed): only the first N competitors are checked
  const known = new Set((ws.competitors || []).slice(0, plan.competitors || 999).map((c) => c.id));

  const { data: rows } = await admin.from("price_history").select("product_id,t,me,c,m").eq("account_id", acc.id)
    .order("t", { ascending: false }).limit(5000);
  const last = latestByProduct((rows || []) as HistRow[]);

  const jobs = products.flatMap((p) => (p.links || []).filter((l) => l.url && known.has(l.cid)).map((l) => ({ p, l })));
  const found = new Map<string, Record<string, number>>();
  const social = new Map<string, Record<string, Social>>(); // rating / reviews / units sold per competitor
  await pool(jobs, CONCURRENCY, async ({ p, l }) => {
    res.checked++;
    try {
      const html = await fetchPage(l.url!);
      const r = extractPrice(html);
      if (!r) throw new Error("no price found on page");
      res.found++;
      const m = found.get(p.id) || {};
      m[l.cid] = r.price;
      found.set(p.id, m);
      const so = extractSocial(html);
      if (so.rating || so.reviews || so.sold) { const sm = social.get(p.id) || {}; sm[l.cid] = so; social.set(p.id, sm); }
    } catch (e) {
      res.errors.push({ prod: p.name, comp: compName(l.cid), error: (e as Error).message.slice(0, 120) });
    }
  });

  const now = new Date().toISOString();
  const newRows: Record<string, unknown>[] = [];
  const notes: Record<string, unknown>[] = [];
  for (const p of products) {
    const prev = last.get(p.id);
    const oldC = (prev?.c || {}) as Record<string, number>;
    const got = found.get(p.id) || {};
    const merged = { ...oldC, ...got };
    const changed = Object.entries(got).some(([k, v]) => oldC[k] !== v);
    const stale = !prev || Date.now() - new Date(prev.t).getTime() > 864e5;
    const oldM = ((prev as unknown as { m?: Record<string, Social> })?.m || {}) as Record<string, Social>;
    const gotM = social.get(p.id) || {};
    const mergedM = { ...oldM, ...gotM };
    const socialChanged = JSON.stringify(mergedM) !== JSON.stringify(oldM);
    if (changed || socialChanged || (stale && Object.keys(got).length)) {
      newRows.push({ account_id: acc.id, product_id: p.id, t: now, me: p.me, c: merged, m: mergedM, source: "check" });
    }
    if (!prev) continue; // first prices for this product: nothing to compare with yet
    for (const a of evaluate(p, compName, oldC, got, ws.rules)) {
      res.changes++;
      const c = a.change;
      notes.push({
        account_id: acc.id, ts: now, type: a.kind === "alarm" ? "alarm" : "change",
        payload: { comp: c.comp, prod: c.prod, pid: c.pid, from: c.from, to: c.to, reason: a.reason, limit: a.limit ?? null },
      });
      if (a.push) {
        const vars = { prod: c.prod, comp: c.comp, from: c.from != null ? fmt(c.from, cur) : "–", to: fmt(c.to, cur), lim: a.limit != null ? fmt(a.limit, cur) : "" };
        const body = a.reason === "below" ? pt(lang, "below", vars) : a.reason === "undercut" ? pt(lang, "undercut", vars) : pt(lang, "move", vars);
        await sendPush(acc.id, { title: pt(lang, a.kind === "alarm" ? "alarm" : "change"), body, tag: "ps-" + c.pid + "-" + c.cid });
      }
    }
  }
  if (newRows.length) await admin.from("price_history").insert(newRows);
  if (notes.length) await admin.from("notifications").insert(notes);
  await admin.from("workspaces").update({ last_check: now }).eq("account_id", acc.id);
  return res;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const pr = await getPricing();
    // scheduled run (pg_cron): the secret is CRON_SECRET if set, otherwise the one kept in the database (private.cron)
    const hdr = req.headers.get("x-cron-secret") || "";
    let isCron = false;
    if (hdr) {
      const envSecret = Deno.env.get("CRON_SECRET");
      if (envSecret) isCron = hdr === envSecret;
      else { const { data } = await admin.rpc("cron_secret_ok", { s: hdr }); isCron = data === true; }
    }
    if (isCron) {
      const { data: accs } = await admin.from("accounts").select("*").in("status", ["trial", "active"]);
      const { data: wss } = await admin.from("workspaces").select("account_id,last_check");
      const lastCheck = new Map((wss || []).map((w) => [w.account_id as string, w.last_check as string | null]));
      const due = ((accs || []) as Account[]).filter((a) => {
        if (!isActive(a) || !lastCheck.has(a.id)) return false;
        const every = EVERY[planOf(pr, a.plan).freq] ?? 1440;
        const lc = lastCheck.get(a.id);
        return !lc || Date.now() - new Date(lc).getTime() >= (every - 1) * 60000;
      });
      const results: Result[] = [];
      for (const a of due) {
        try { results.push(await checkAccount(a, pr)); }
        catch (e) { console.error("account", a.id, e); }
      }
      return json({ accounts: due.length, results: results.map(({ errors, ...r }) => ({ ...r, errors: errors.length })) });
    }

    // manual "Check now" by a customer
    const user = await userFrom(req);
    if (!user) return json({ error: "unauthorized" }, 401);
    const acc = await getAccount(user.id);
    if (!acc || !isActive(acc)) return json({ error: "subscription_required" }, 402);
    const { data: w } = await admin.from("workspaces").select("last_check").eq("account_id", acc.id).maybeSingle();
    if (w?.last_check && Date.now() - new Date(w.last_check).getTime() < 60000) return json({ error: "too_soon" }, 429);
    return json(await checkAccount(acc, pr));
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
