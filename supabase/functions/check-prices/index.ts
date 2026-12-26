// check-prices: reads competitor product pages and records price changes.
//  - called every 15 minutes by pg_cron (header x-cron-secret) -> every account that is due by its plan
//  - called by a signed-in customer ("Check now") -> only that customer's account
import { json, preflight } from "../_shared/http.ts";
import { admin, getAccount, getPricing, isActive, orgOf, planOf, userFrom, type Account, type Pricing } from "../_shared/db.ts";
import { cleanGtin, extractAvailability, extractIdent, extractPrice, extractSocial, isListPage, type Ident, type Social } from "../_shared/parse.ts";
import { fetchPage } from "../_shared/fetcher.ts";
import { pt, pushReady, sendPush } from "../_shared/push.ts";
import { emailReady, sendEmail } from "../_shared/email.ts";
import { curCode, getFx, rate, type Fx } from "../_shared/fx.ts";
import { fmt, latestByProduct, type HistRow, type Product, type WorkspaceData } from "../_shared/workspace.ts";
import { crossedAverage, evaluate } from "./evaluate.ts";

const EVERY: Record<string, number> = { "15min": 15, hourly: 60, daily: 1440 };
const CONCURRENCY = 8;
const BUDGET = { cron: 90_000, manual: 45_000 }; // the platform stops a function after 150 s: finish and store in time, the rest follows in the next run

type Result = { account: string; checked: number; found: number; changes: number; left: number; errors: { prod: string; comp: string; error: string }[] };

/** works through the list until it is empty or the time is up; returns how many are left */
async function pool<T>(items: T[], n: number, until: number, fn: (x: T) => Promise<void>): Promise<number> {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length && Date.now() < until) await fn(q.shift()!); }));
  return q.length;
}
/** takes turns between shops, so no shop gets all requests at once */
export function takeTurns<T>(items: T[], host: (x: T) => string): T[] {
  const by = new Map<string, T[]>();
  for (const x of items) { const h = host(x); by.has(h) ? by.get(h)!.push(x) : by.set(h, [x]); }
  const out: T[] = [], lists = [...by.values()];
  for (let i = 0; out.length < items.length; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}
const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return ""; } };

type Status = { status: "ok" | "out" | "gone" | "mismatch" | "error"; error?: string; source?: string; price?: number; cur?: string; ident?: Ident };
type FxNote = { price: number; cur: string; rate: number; asOf: string; source: string; rateOnly?: boolean };

/** every row of a table function / query (the API returns at most 1000 rows per request) */
async function allRows<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 100; i++) {
    const { data, error } = await q(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message); // stop: comparing with half of the old prices would raise false alarms
    const rows = (data || []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** one more try after a network error or a server error; never after a refusal (4xx) */
async function readPage(url: string): Promise<string> {
  try { return await fetchPage(url); }
  catch (e) {
    const m = (e as Error).message;
    if (/^HTTP 4|429|robots|private|only http|redirects/.test(m)) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return await fetchPage(url);
  }
}

/** `all`: every link (the customer asked); otherwise only those not read within the plan's interval */
async function checkAccount(acc: Account, pr: Pricing, fx: Fx | null, until: number, all: boolean): Promise<Result> {
  const res: Result = { account: acc.id, checked: 0, found: 0, changes: 0, left: 0, errors: [] };
  const { data: wsRow } = await admin.from("workspaces").select("data,last_digest").eq("account_id", acc.id).maybeSingle();
  const ws = (wsRow?.data || { competitors: [], products: [], rules: {} }) as WorkspaceData;
  ws.rules = ws.rules || {};
  const lang = ws.lang || "tr", cur = ws.currency || "TL", myCur = curCode(cur);
  const plan = planOf(pr, acc.plan);
  const products = (ws.products || []).slice(0, plan.products || 100000);
  const compName = (cid: string) => ws.competitors?.find((c) => c.id === cid)?.name || "?";
  // plan limits are enforced here too (the browser could be bypassed): only the first N competitors are checked
  const known = new Set((ws.competitors || []).slice(0, plan.competitors || 999).map((c) => c.id));

  const last = latestByProduct(await allRows<HistRow>((f, t) => admin.rpc("latest_prices", { aid: acc.id }).order("product_id").range(f, t)));
  const before = new Map((await allRows<{ product_id: string; cid: string; status: string; price: number | null; cur: string; ok_at: string | null; checked_at: string; url: string | null }>((f, t) =>
    admin.from("link_status").select("product_id,cid,status,price,cur,ok_at,checked_at,url").eq("account_id", acc.id).order("product_id").order("cid").range(f, t)))
    .map((r) => [r.product_id + "|" + r.cid, r]));

  const jobs = products.filter((p) => !p.paused).flatMap((p) => (p.links || []).filter((l) => l.url && known.has(l.cid)).map((l) => ({ p, l })));
  const age = ({ p, l }: { p: Product; l: { cid: string; url?: string } }) => { const b = before.get(p.id + "|" + l.cid); return !b || (b.url && b.url !== l.url) ? Infinity : Date.now() - new Date(b.checked_at).getTime(); };
  const every = ((EVERY[plan.freq] ?? 1440) - 1) * 60000;
  // the longest unread first; between equals the shops take turns
  const due = takeTurns(jobs.filter((j) => all || age(j) >= every).sort((a, b) => age(b) - age(a) || 0), (j) => hostOf(j.l.url!));
  const found = new Map<string, Record<string, number>>();
  const notes_fx = new Map<string, Record<string, FxNote>>();
  const social = new Map<string, Record<string, Social>>(); // rating / reviews / units sold per competitor
  const status: Record<string, unknown>[] = [];
  const gone: { p: Product; cid: string }[] = [];
  const small = new Set<string>(); // only the exchange rate moved a little: no new record because of that
  res.left = await pool(due, CONCURRENCY, until, async ({ p, l }) => {
    res.checked++;
    const key = p.id + "|" + l.cid, was = before.get(key);
    const prev = was?.url && was.url !== l.url ? undefined : was; // a new address is a new product: nothing to compare with
    let st: Status;
    try {
      const html = await readPage(l.url!);
      const ident = extractIdent(html), mine = cleanGtin(p.barcode);
      const r = extractPrice(html), avail = extractAvailability(html);
      if (mine && ident.gtin && mine !== ident.gtin && !l.force) {
        st = { status: "mismatch", error: "different barcode on the page: " + ident.gtin, ident }; // another product: not comparable
      } else if (!r) {
        st = avail === "out" ? { status: "out", ident } : isListPage(html) ? { status: "gone", error: "the link leads to a list of products (product removed?)" } : { status: "error", error: "no price found on page", ident };
      } else {
        const pageCur = curCode(r.currency) || myCur, k = rate(fx, pageCur, myCur);
        if (k == null) st = { status: "error", error: `price is in ${pageCur}, no exchange rate to ${myCur || cur}`, source: r.source, price: r.price, cur: pageCur, ident };
        else {
          st = { status: avail === "out" ? "out" : "ok", source: r.source, price: r.price, cur: pageCur, ident };
          res.found++;
          let price = Math.round(r.price * k * 100) / 100;
          const old = (last.get(p.id)?.c || {})[l.cid] ?? 0, foreign = pageCur !== myCur;
          // the store's own price didn't move; or no currency is known for the old value yet (stored before conversion existed, or typed in)
          const same = old > 0 && !!prev && Number(prev.price) === r.price && prev.cur === pageCur;
          const first = foreign && old > 0 && !prev?.cur, moved = !!was && !prev; // moved: the customer entered another address
          if (foreign && same && Math.abs(price - old) / old < 0.01) small.add(key);
          if (foreign || (same && price !== old) || (moved && price !== old)) { // also when the customer changed the currency of their account
            const n = notes_fx.get(p.id) || {};
            n[l.cid] = { price: r.price, cur: pageCur, rate: k, asOf: foreign ? fx!.asOf : "", source: foreign ? fx!.source : "", ...(same || first || moved ? { rateOnly: true } : {}) };
            notes_fx.set(p.id, n); // recorded, but a rateOnly entry never raises an alarm
          }
          const m = found.get(p.id) || {}; m[l.cid] = price; found.set(p.id, m);
          const so = extractSocial(html);
          if (so.rating || so.reviews || so.sold) { const sm = social.get(p.id) || {}; sm[l.cid] = so; social.set(p.id, sm); }
        }
      }
    } catch (e) {
      const m = (e as Error).message.slice(0, 120);
      st = { status: /^HTTP (404|410)$/.test(m) ? "gone" : "error", error: m };
    }
    if (st.error) res.errors.push({ prod: p.name, comp: compName(l.cid), error: st.error });
    if ((st.status === "out" || st.status === "gone") && prev?.status === "ok") gone.push({ p, cid: l.cid });
    const now = new Date().toISOString(), good = st.status === "ok" || st.status === "out";
    status.push({ account_id: acc.id, product_id: p.id, cid: l.cid, status: st.status, error: st.error || "", source: st.source || "",
      price: st.price ?? prev?.price ?? null, cur: st.cur || prev?.cur || "", url: l.url, ident: st.ident || {}, checked_at: now, ok_at: good ? now : prev?.ok_at ?? null });
  });

  const now = new Date().toISOString();
  const newRows: Record<string, unknown>[] = [];
  const notes: Record<string, unknown>[] = [];
  const lines: string[] = [];
  const tell = async (push: boolean, title: string, body: string, tag: string) => { lines.push(body); if (push) await sendPush(acc.id, { title, body, tag }); };
  const state = new Map(status.map((x) => [x.product_id + "|" + x.cid, x.status as string]));
  for (const p of products) {
    const prev = last.get(p.id);
    // only competitors that are still linked: a removed one must not stay in the averages
    const linked = new Set((p.links || []).filter((l) => ws.competitors?.some((c) => c.id === l.cid)).map((l) => l.cid));
    const oldC = Object.fromEntries(Object.entries((prev?.c || {}) as Record<string, number>).filter(([k]) => linked.has(k)));
    const got = found.get(p.id) || {}, fxn = notes_fx.get(p.id) || {};
    const merged = { ...oldC, ...got };
    const changed = Object.entries(got).some(([k, v]) => oldC[k] !== v && !small.has(p.id + "|" + k));
    const stale = !prev || Date.now() - new Date(prev.t).getTime() > 864e5;
    const oldM = ((prev as unknown as { m?: Record<string, Social> })?.m || {}) as Record<string, Social>;
    const gotM = social.get(p.id) || {};
    const mergedM = { ...oldM, ...gotM };
    const socialChanged = JSON.stringify(mergedM) !== JSON.stringify(oldM);
    if (changed || (stale && socialChanged) || (stale && Object.keys(got).length)) {
      newRows.push({ account_id: acc.id, product_id: p.id, t: now, me: p.me, c: merged, m: mergedM, source: "check", seen: Object.keys(got), fx: Object.keys(fxn).length ? fxn : null });
    }
    if (!prev) continue; // first prices for this product: nothing to compare with yet
    const real = Object.fromEntries(Object.entries(got).filter(([k]) => !fxn[k]?.rateOnly));
    for (const a of evaluate(p, compName, oldC, real, ws.rules)) {
      res.changes++;
      const c = a.change;
      notes.push({
        account_id: acc.id, ts: now, type: a.kind === "alarm" ? "alarm" : "change",
        payload: { comp: c.comp, prod: c.prod, pid: c.pid, from: c.from, to: c.to, reason: a.reason, limit: a.limit ?? null },
      });
      const vars = { prod: c.prod, comp: c.comp, from: c.from != null ? fmt(c.from, cur) : "–", to: fmt(c.to, cur), lim: a.limit != null ? fmt(a.limit, cur) : "" };
      const body = a.reason === "below" ? pt(lang, "below", vars) : a.reason === "undercut" ? pt(lang, "undercut", vars) : pt(lang, "move", vars);
      await tell(a.push, pt(lang, a.kind === "alarm" ? "alarm" : "change"), body, "ps-" + c.pid + "-" + c.cid);
    }
    // conversion-only moves count as if they had always been there, so only real price changes can cross the average
    const base = { ...oldC, ...Object.fromEntries(Object.entries(got).filter(([k]) => fxn[k]?.rateOnly)) };
    // neither do products that are gone or turned out to be something else
    const live = (c: Record<string, number>) => Object.fromEntries(Object.entries(c).filter(([k]) => !["gone", "mismatch"].includes(state.get(p.id + "|" + k) || before.get(p.id + "|" + k)?.status || "")));
    const avg = ws.rules.aboveAvg ? crossedAverage(p.me, live(base), live(merged)) : null;
    if (avg != null) {
      notes.push({ account_id: acc.id, ts: now, type: "avg", payload: { prod: p.name, pid: p.id, from: p.me, to: avg } });
      await tell(ws.rules.push !== false, pt(lang, "alarm"), pt(lang, "avg", { prod: p.name, from: fmt(p.me, cur), to: fmt(avg, cur) }), "ps-avg-" + p.id);
    }
  }
  if (ws.rules.unavailable) for (const g of gone) {
    notes.push({ account_id: acc.id, ts: now, type: "gone", payload: { prod: g.p.name, pid: g.p.id, comp: compName(g.cid) } });
    await tell(ws.rules.push !== false, pt(lang, "alarm"), pt(lang, "gone", { prod: g.p.name, comp: compName(g.cid) }), "ps-gone-" + g.p.id + "-" + g.cid);
  }
  // prices first: if they can't be stored, no alert may claim a change that isn't in the history
  if (newRows.length) { const { error } = await admin.from("price_history").insert(newRows); if (error) throw new Error("price_history: " + error.message); }
  if (notes.length) await admin.from("notifications").insert(notes);
  if (status.length) await admin.from("link_status").upsert(status);
  const names = new Set(products.flatMap((p) => (p.links || []).filter((l) => l.url).map((l) => p.id + "|" + l.cid)));
  for (const k of before.keys()) if (!names.has(k)) { // the product or its link was removed
    const i = k.lastIndexOf("|");
    await admin.from("link_status").delete().eq("account_id", acc.id).eq("product_id", k.slice(0, i)).eq("cid", k.slice(i + 1));
  }
  if (ws.rules.email && lines.length) await sendEmail(acc.email, "PriceScope: " + pt(lang, "change") + " (" + lines.length + ")", lines.slice(0, 50), lang === "ar" ? "rtl" : "ltr");

  // daily summary: how many alerts since the last one
  const patch: Record<string, unknown> = { last_check: now, check_pending: res.left > 0 };
  const ld = wsRow?.last_digest as string | null;
  if (ws.rules.daily && (!ld || Date.now() - new Date(ld).getTime() >= 24 * 3600e3)) {
    patch.last_digest = now;
    if (ld) {
      const { count } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("account_id", acc.id).gt("ts", ld).in("type", ["change", "alarm", "avg", "gone"]);
      if (count) {
        const body = pt(lang, "digest", { n: count });
        await sendPush(acc.id, { title: pt(lang, "digestH"), body, tag: "ps-digest" });
        if (ws.rules.email) await sendEmail(acc.email, "PriceScope: " + pt(lang, "digestH"), [body], lang === "ar" ? "rtl" : "ltr");
      }
    }
  }
  await admin.from("workspaces").update(patch).eq("account_id", acc.id);
  return res;
}

const claim = async (aid: string) => { const { data, error } = await admin.rpc("claim_check", { aid }); if (error) throw new Error(error.message); return data === true; };
const release = async (aid: string) => { await admin.from("workspaces").update({ check_started: null }).eq("account_id", aid); };

/** one line per run in monitor_runs, so the admin panel can show whether monitoring really works */
const logRun = async (kind: string, started: string, rs: Result[], failed = 0) => {
  const sum = (f: (r: Result) => number) => rs.reduce((a, r) => a + f(r), 0);
  await admin.from("monitor_runs").insert({ kind, started_at: started, finished_at: new Date().toISOString(), accounts: rs.length + failed,
    checked: sum((r) => r.checked), found: sum((r) => r.found), changes: sum((r) => r.changes), errors: sum((r) => r.errors.length) + failed });
};

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const pr = await getPricing(), started = new Date().toISOString();
    // scheduled run (pg_cron): the secret is CRON_SECRET if set, otherwise the one kept in the database (private.cron)
    const hdr = req.headers.get("x-cron-secret") || "";
    let isCron = false;
    if (hdr) {
      const envSecret = Deno.env.get("CRON_SECRET");
      if (envSecret) isCron = hdr === envSecret;
      else { const { data } = await admin.rpc("cron_secret_ok", { s: hdr }); isCron = data === true; }
    }
    if (isCron) {
      const { error: xe } = await admin.rpc("shopify_expire"); if (xe) console.error("shopify_expire", xe.message); // unpaid Shopify subscriptions
      const until = Date.now() + BUDGET.cron;
      const accs = await allRows<Account>((f, t) => admin.from("accounts").select("*").in("status", ["trial", "active"]).order("id").range(f, t));
      const wss = await allRows<{ account_id: string; last_check: string | null; check_pending: boolean }>((f, t) => admin.from("workspaces").select("account_id,last_check,check_pending").order("account_id").range(f, t));
      const lastCheck = new Map(wss.map((w) => [w.account_id, w.last_check])), pending = new Set(wss.filter((w) => w.check_pending).map((w) => w.account_id));
      const due = accs.filter((a) => {
        if (!isActive(a) || !lastCheck.has(a.id)) return false;
        const every = EVERY[planOf(pr, a.plan).freq] ?? 1440;
        const lc = lastCheck.get(a.id);
        return !lc || pending.has(a.id) || Date.now() - new Date(lc).getTime() >= (every - 1) * 60000;
      }).sort((a, b) => (Date.parse(lastCheck.get(a.id) || "") || 0) - (Date.parse(lastCheck.get(b.id) || "") || 0)); // the longest waiting first
      const results: Result[] = [], fx = await getFx();
      let failed = 0;
      for (const a of due) {
        if (Date.now() >= until) break; // the others are still due in the next run
        if (!(await claim(a.id))) continue;
        try { results.push(await checkAccount(a, pr, fx, until, false)); }
        catch (e) { failed++; console.error("account", a.id, e); }
        finally { await release(a.id); }
      }
      if (due.length) await logRun("schedule", started, results, failed);
      await admin.from("monitor_runs").delete().lt("started_at", new Date(Date.now() - 90 * 864e5).toISOString());
      return json({ accounts: due.length, results: results.map(({ errors, ...r }) => ({ ...r, errors: errors.length })) });
    }

    // manual "Check now" by a customer
    const user = await userFrom(req);
    if (!user) return json({ error: "unauthorized" }, 401);
    const body = await req.json().catch(() => ({}));
    if (body?.mode === "channels") return json({ email: emailReady(), push: pushReady() }); // which alert channels the site owner has set up
    const org = await orgOf(user.id);
    if (org.role === "viewer") return json({ error: "not_allowed" }, 403);
    const acc = await getAccount(org.id);
    if (!acc || !isActive(acc)) return json({ error: "subscription_required" }, 402);
    const { data: w } = await admin.from("workspaces").select("last_check").eq("account_id", acc.id).maybeSingle();
    if (w?.last_check && Date.now() - new Date(w.last_check).getTime() < 60000) return json({ error: "too_soon" }, 429);
    if (!(await claim(acc.id))) return json({ error: "too_soon" }, 429); // the scheduled check is working on it right now
    try {
      const r = await checkAccount(acc, pr, await getFx(), Date.now() + BUDGET.manual, true);
      await logRun("manual", started, [r]);
      return json(r);
    } finally { await release(acc.id); }
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
