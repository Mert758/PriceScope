// One shared AI layer for all departments. Ollama or any OpenAI-compatible server.
import { complete, type Provider } from "./providers.ts";
import { db, UserError } from "./server.ts";

export interface AiConfig {
  company_id: string; enabled: boolean; provider: "ollama" | "openai_compatible"; endpoint: string; model: string; temperature: number;
  max_context_chars: number; cache_enabled: boolean; cache_hours: number; has_key: boolean; status: string;
}
const PRIVATE_OK = Deno.env.get("ALLOW_PRIVATE_AI_ENDPOINTS") === "true";

function privateIp(h: string) {
  if (h.includes(":")) return true;                                   // literal IPv6: refuse all, use a host name
  const p = h.split(".").map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false;
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}
/** The server calls an address an admin typed in, so keep it away from internal networks and cloud metadata. */
export async function checkEndpoint(raw: string): Promise<string> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new UserError("Enter a full address, for example https://ollama.example.com"); }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) throw new UserError("The address must start with http:// or https:// and contain no password.");
  const h = u.hostname.replace(/^\[|\]$/g, "");
  if (h.startsWith("169.254.") || h === "metadata.google.internal") throw new UserError("This address is not allowed.");
  if (!PRIVATE_OK) {
    const blocked = new UserError("This is a private address the server cannot use. Publish the model under a public https address, or set ALLOW_PRIVATE_AI_ENDPOINTS=true when you host everything yourself.");
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || privateIp(h)) throw blocked;
    let ips: string[] = [];
    try { ips = await Deno.resolveDns(h, "A"); } catch { /* resolved again by fetch */ }
    if (ips.some(privateIp)) throw blocked;
  }
  return u.href.replace(/\/+$/, "");
}

async function headers(c: AiConfig): Promise<Record<string, string>> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (c.has_key) {
    const { data } = await db.from("ai_model_secrets").select("api_key").eq("company_id", c.company_id).maybeSingle();
    if (data) h.Authorization = `Bearer ${data.api_key}`;
  }
  return h;
}
const base = (c: AiConfig, e: string) => (c.provider === "ollama" ? e : e.endsWith("/v1") ? e : `${e}/v1`);

export async function listModels(c: AiConfig): Promise<{ name: string; size?: number }[]> {
  const e = await checkEndpoint(c.endpoint);
  const r = await fetch(`${base(c, e)}${c.provider === "ollama" ? "/api/tags" : "/models"}`, { headers: await headers(c), redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`The model server answered with status ${r.status}`);
  const j = await r.json();
  return c.provider === "ollama" ? (j.models ?? []).map((m: any) => ({ name: String(m.name), size: m.size })) : (j.data ?? []).map((m: any) => ({ name: String(m.id) }));
}

async function sha(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The company's own account for a department (or for all of them) comes before the shared model. */
export async function ownAccount(company: string, department?: number): Promise<{ provider: Exclude<Provider, "elevenlabs">; model: string; secret: string } | null> {
  const { data } = await db.rpc("connection_use", { p_company: company, p_department: department ?? null, p_kind: "text" }); return data?.[0] ?? null;
}
export interface Ask { purpose: string; system: string; user: string; schema: Record<string, unknown>; command_id?: string; department_id?: number; timeout?: number }
/** Asks the model for JSON. Returns null when it is unavailable or answers with something unusable: callers continue rule-based. */
export async function ask(c: AiConfig | null, a: Ask): Promise<any | null> {
  if (!c) return null;
  const own = await ownAccount(c.company_id, a.department_id); if (own) return askOwn(c, own, a);
  if (!c.enabled || !c.endpoint || !c.model) return null;
  const user = a.user.slice(0, c.max_context_chars);
  const key = await sha(JSON.stringify([c.provider, c.endpoint, c.model, c.temperature, a.system, user, a.schema]));
  const row = { company_id: c.company_id, command_id: a.command_id ?? null, department_id: a.department_id ?? null, purpose: a.purpose, model: c.model };
  if (c.cache_enabled) {
    const since = new Date(Date.now() - c.cache_hours * 36e5).toISOString();
    const { data } = await db.from("ai_cache").select("response").eq("company_id", c.company_id).eq("key", key).gte("created_at", since).maybeSingle();
    if (data) { await db.from("ai_calls").insert({ ...row, cached: true, ok: true }); return data.response; }
  }
  const start = Date.now();
  try {
    const e = await checkEndpoint(c.endpoint), messages = [{ role: "system", content: a.system }, { role: "user", content: user }];
    const body = c.provider === "ollama"
      ? { model: c.model, messages, stream: false, format: a.schema, options: { temperature: Number(c.temperature), num_ctx: Math.max(4096, Math.ceil(c.max_context_chars / 2.5)) } }
      : { model: c.model, messages, temperature: Number(c.temperature), response_format: { type: "json_object" } };
    const r = await fetch(`${base(c, e)}${c.provider === "ollama" ? "/api/chat" : "/chat/completions"}`, { method: "POST", headers: await headers(c), body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(a.timeout ?? 90000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const j = await r.json();
    const text: string = c.provider === "ollama" ? j.message?.content : j.choices?.[0]?.message?.content;
    const out = JSON.parse(String(text).replace(/^[\s\S]*?<\/think>/, "").replace(/^\s*```(?:json)?|```\s*$/g, ""));
    if (!out || typeof out !== "object") throw new Error("not a JSON object");
    await db.from("ai_calls").insert({ ...row, ok: true, duration_ms: Date.now() - start, prompt_tokens: j.prompt_eval_count ?? j.usage?.prompt_tokens ?? 0, output_tokens: j.eval_count ?? j.usage?.completion_tokens ?? 0 });
    if (c.cache_enabled) await db.from("ai_cache").upsert({ company_id: c.company_id, key, response: out, created_at: new Date().toISOString() });
    return out;
  } catch (e) {
    const error = e instanceof Error ? (e.name === "TimeoutError" ? "The model took too long to answer" : e.message) : "Unknown error";
    await db.from("ai_calls").insert({ ...row, ok: false, duration_ms: Date.now() - start, error: error.slice(0, 300) });
    if (!(e instanceof SyntaxError)) await db.from("ai_model_configs").update({ status: "offline", status_message: error.slice(0, 200), status_checked_at: new Date().toISOString() }).eq("company_id", c.company_id);
    return null;
  }
}
async function askOwn(c: AiConfig, own: NonNullable<Awaited<ReturnType<typeof ownAccount>>>, a: Ask): Promise<any | null> {
  const user = a.user.slice(0, c.max_context_chars), key = await sha(JSON.stringify(["own", own.provider, own.model, a.system, user, a.schema])), row = { company_id: c.company_id, command_id: a.command_id ?? null, department_id: a.department_id ?? null, purpose: a.purpose, model: own.model };
  if (c.cache_enabled) { const { data } = await db.from("ai_cache").select("response").eq("company_id", c.company_id).eq("key", key).gte("created_at", new Date(Date.now() - c.cache_hours * 36e5).toISOString()).maybeSingle(); if (data) { await db.from("ai_calls").insert({ ...row, cached: true, ok: true }); return data.response; } }
  const start = Date.now();
  try {
    const r = await complete(own.provider, own.secret, own.model, `${a.system}\nAnswer with one JSON object and nothing else. It must match this JSON schema: ${JSON.stringify(a.schema)}`, user, a.timeout ?? 90000), out = JSON.parse(r.text.replace(/^[^{]*/, "").replace(/[^}]*$/, ""));
    await db.from("ai_calls").insert({ ...row, ok: true, duration_ms: Date.now() - start, prompt_tokens: r.input, output_tokens: r.output });
    if (c.cache_enabled) await db.from("ai_cache").upsert({ company_id: c.company_id, key, response: out, created_at: new Date().toISOString() }); return out;
  } catch (e) { await db.from("ai_calls").insert({ ...row, ok: false, duration_ms: Date.now() - start, error: (e instanceof SyntaxError ? "The model did not answer in the expected form" : e instanceof Error ? e.message : "Unknown error").slice(0, 300) }); return null; }
}
/** Text the model returned, cleaned and limited. */
export const texts = (v: unknown, max: number, len = 400): string[] =>
  (Array.isArray(v) ? v : []).map((x) => (typeof x === "string" ? x : typeof x?.text === "string" ? x.text : "")).map((s) => s.trim().slice(0, len)).filter(Boolean).slice(0, max);
