// Polite page fetching: robots.txt rules, a clear bot name, timeouts, no private addresses.

export const BOT_NAME = "PriceScopeBot";
export const USER_AGENT = `Mozilla/5.0 (compatible; ${BOT_NAME}/1.0; +${Deno.env.get("SITE_URL") || "https://pricescope.app"}/bot)`;

type Rule = { allow: boolean; path: string };

/** Parse robots.txt and return the rules that apply to our bot (its own group, else "*"). */
export function robotsRules(txt: string, bot = BOT_NAME.toLowerCase()): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!cur) continue;
      if (key === "disallow" && val) cur.rules.push({ allow: false, path: val });
      if (key === "allow" && val) cur.rules.push({ allow: true, path: val });
    }
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && bot.includes(a)));
  const use = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  return use.flatMap((g) => g.rules);
}

const toRe = (p: string) =>
  new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));

/** Longest matching rule wins; Allow wins a tie (Google's documented behaviour). */
export function robotsAllows(rules: Rule[], pathAndQuery: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    if (!toRe(r.path).test(pathAndQuery)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

const PRIVATE = [
  /^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^::1$/, /^fc/i, /^fd/i, /^fe80/i, /^::ffff:(127|10|192\.168)\./i,
];
const isPrivateIp = (ip: string) => PRIVATE.some((r) => r.test(ip));

/** Only public http(s) pages may be fetched. */
export async function assertPublicUrl(u: string): Promise<URL> {
  const url = new URL(u);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("only http/https links");
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") && !h.includes(":")) {
    throw new Error("private address");
  }
  if (/^[\d.]+$/.test(h) || h.includes(":")) {
    if (isPrivateIp(h)) throw new Error("private address");
    return url;
  }
  for (const type of ["A", "AAAA"] as const) {
    try {
      const ips = await Deno.resolveDns(h, type);
      if (ips.some(isPrivateIp)) throw new Error("private address");
    } catch (e) {
      if ((e as Error).message === "private address") throw e;
    }
  }
  return url;
}

const robotsCache = new Map<string, Promise<Rule[]>>();

/** fetch that follows at most 5 redirects itself and checks every new address, so a public page
 *  can't send us on to a private / internal one */
export async function safeFetch(url: string, ms: number, init: RequestInit = {}): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    let cur = (await assertPublicUrl(url)).href;
    for (let hop = 0; hop <= 5; hop++) {
      const r = await fetch(cur, {
        ...init,
        signal: ctl.signal,
        redirect: "manual",
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "tr,en;q=0.8", ...(init.headers || {}) },
      });
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        await r.body?.cancel();
        cur = (await assertPublicUrl(new URL(loc, cur).href)).href;
        continue;
      }
      return r;
    }
    throw new Error("too many redirects");
  } finally {
    clearTimeout(timer);
  }
}
const timedFetch = safeFetch;

export async function allowedByRobots(url: URL): Promise<boolean> {
  let p = robotsCache.get(url.origin);
  if (!p) {
    p = timedFetch(url.origin + "/robots.txt", 6000)
      .then(async (r) => (r.ok ? robotsRules(await r.text()) : []))
      .catch(() => []);
    robotsCache.set(url.origin, p);
  }
  return robotsAllows(await p, url.pathname + url.search);
}

/** Download a product page as text (max ~2 MB). Throws a short reason on failure. */
export async function fetchPage(u: string): Promise<string> {
  const url = await assertPublicUrl(u);
  if (!(await allowedByRobots(url))) throw new Error("blocked by robots.txt");
  const r = await timedFetch(url.href, 15000, { headers: { Accept: "text/html,application/xhtml+xml" } });
  if (r.status === 429) throw new Error("rate limited by site (429)");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const reader = r.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < 2_000_000) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { all.set(c.subarray(0, Math.min(c.length, size - o)), o); o += c.length; if (o >= size) break; }
  return new TextDecoder().decode(all);
}
