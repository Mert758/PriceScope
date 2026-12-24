import Anthropic from "@anthropic-ai/sdk";

/*
 * The AI services a business can connect with its own key. Requests go straight to the service that issued the key;
 * the business pays there. `AI_MOCK_URL` points everything at a local stand-in for tests.
 */
export type TextProvider = "anthropic" | "openai" | "google";
export type Provider = TextProvider | "elevenlabs";
export const isProvider = (x: unknown): x is Provider => x === "anthropic" || x === "openai" || x === "google" || x === "elevenlabs";
export interface Option { id: string; name: string; preview?: string }
export interface Tool { name: string; description?: string; input_schema: unknown; run: (input: unknown) => unknown }
export interface Reply { text: string; input_tokens: number; output_tokens: number }

const mock = Deno.env.get("AI_MOCK_URL");
const BASE = { anthropic: mock ?? "https://api.anthropic.com", openai: mock ?? "https://api.openai.com", google: mock ?? "https://generativelanguage.googleapis.com", elevenlabs: mock ?? "https://api.elevenlabs.io" };
const auth = (p: Provider, key: string): Record<string, string> => p === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : p === "openai" ? { authorization: `Bearer ${key}` } : p === "google" ? { "x-goog-api-key": key } : { "xi-api-key": key };

/** Codes the browser can explain: own_key, own_quota, own_model, own_busy, own_down. */
export class ProviderError extends Error { constructor(readonly code: string, detail = "") { super(`${code} ${detail}`); } }
const refuse = (status: number, body: string) => {
  const quota = /quota|credit|billing|insufficient|payment/i.test(body);
  throw new ProviderError(quota ? "own_quota" : status === 401 || status === 403 || /api.?key.{0,20}(invalid|not valid)|invalid_api_key/i.test(body) ? "own_key" : status === 404 ? "own_model" : status === 429 || status === 529 ? "own_busy" : status >= 500 ? "own_down" : "own_model", `${status}`);
};
async function request(p: Provider, key: string, path: string, body?: unknown, ms = 120_000): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(BASE[p] + path, { method: body ? "POST" : "GET", headers: { ...auth(p, key), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) });
  } catch { throw new ProviderError("own_down"); }
  if (!r.ok) refuse(r.status, (await r.text()).slice(0, 2000));
  return r;
}

/** The models or voices this key may use. Also proves that the key is valid. */
export async function options(p: Provider, key: string): Promise<Option[]> {
  const get = async (path: string) => await (await request(p, key, path, undefined, 20_000)).json();
  if (p === "anthropic") return (await get("/v1/models?limit=100")).data.map((m: { id: string; display_name?: string }) => ({ id: m.id, name: m.display_name || m.id }));
  if (p === "openai") {
    // The list has no field for abilities, so models for sound, pictures and search are recognised by name.
    const list = (await get("/v1/models")).data as { id: string; created: number }[];
    return list.filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/audio|realtime|tts|transcribe|image|embedding|search|instruct|moderation|codex|live/.test(m.id)).sort((a, b) => b.created - a.created).map((m) => ({ id: m.id, name: m.id }));
  }
  if (p === "google") {
    const list = (await get("/v1beta/models?pageSize=1000")).models as { name: string; displayName?: string; supportedGenerationMethods?: string[] }[];
    return list.filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /^models\/gemini/.test(m.name) && !/image|tts|audio|live|embedding|robotics|computer/.test(m.name)).map((m) => ({ id: m.name.replace("models/", ""), name: m.displayName || m.name.replace("models/", "") })).reverse();
  }
  const out: Option[] = [];
  let next = "";
  for (let i = 0; i < 5; i++) {
    const r = await get(`/v2/voices?page_size=100${next && `&next_page_token=${encodeURIComponent(next)}`}`);
    for (const v of r.voices) out.push({ id: v.voice_id, name: [v.name || v.voice_id, v.labels?.gender, v.labels?.accent].filter(Boolean).join(", ").slice(0, 200), preview: /^https:\/\//.test(v.preview_url ?? "") ? v.preview_url : undefined });
    if (!r.has_more || !(next = r.next_page_token)) break;
  }
  return out;
}

const MAX_TURNS = 8, MAX_OUT = 8000;
type Turn = { role: "user" | "assistant"; content: string };
/** One answer from the connected service. The tools are the same ones the built-in connection uses. */
export async function converse(p: TextProvider, key: string, model: string, system: string, turns: Turn[], tools: Tool[]): Promise<Reply> {
  const out: Reply = { text: "", input_tokens: 0, output_tokens: 0 };
  const call = async (name: string, input: unknown): Promise<string> => {
    const t = tools.find((x) => x.name === name);
    try { return t ? String(await t.run(input)) : "Error: unknown tool"; } catch (e) { return `Error: ${e instanceof Error ? e.message : "failed"}`; }
  };

  if (p === "anthropic") {
    const client = new Anthropic({ apiKey: key, baseURL: BASE.anthropic, timeout: 120_000, maxRetries: 1 });
    const messages: Anthropic.MessageParam[] = [...turns];
    for (let i = 0; i < MAX_TURNS; i++) {
      let m: Anthropic.Message;
      try { m = await client.messages.create({ model, max_tokens: MAX_OUT, system, messages, tools: tools.map(({ name, description, input_schema }) => ({ name, description, input_schema: input_schema as Anthropic.Tool.InputSchema })) }); }
      catch (e) { if (e instanceof Anthropic.APIError && e.status) refuse(e.status, e.message); throw new ProviderError("own_down"); }
      out.input_tokens += m.usage.input_tokens; out.output_tokens += m.usage.output_tokens;
      const uses = m.content.filter((c) => c.type === "tool_use");
      if (m.stop_reason === "tool_use" && uses.length) {
        messages.push({ role: "assistant", content: m.content }, { role: "user", content: await Promise.all(uses.map(async (u) => ({ type: "tool_result" as const, tool_use_id: u.id, content: await call(u.name, u.input) }))) });
        continue;
      }
      if (m.stop_reason === "refusal") throw new ProviderError("ai_declined");
      if (m.stop_reason === "max_tokens") throw new ProviderError("ai_incomplete");
      out.text = m.content.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
      return done(out);
    }
  } else if (p === "openai") {
    type Item = { type: string; call_id?: string; name?: string; arguments?: string; content?: { type: string; text?: string }[] };
    const input: unknown[] = [...turns];
    for (let i = 0; i < MAX_TURNS; i++) {
      // Nothing is stored at OpenAI, so the reasoning items travel back and forth encrypted.
      const r = await (await request(p, key, "/v1/responses", { model, instructions: system, input, store: false, max_output_tokens: MAX_OUT, ...(/^(o\d|gpt-[5-9])/.test(model) ? { include: ["reasoning.encrypted_content"] } : {}), tools: tools.map(({ name, description, input_schema }) => ({ type: "function", name, description, parameters: input_schema, strict: false })) })).json() as { status: string; output: Item[]; usage?: { input_tokens: number; output_tokens: number } };
      out.input_tokens += r.usage?.input_tokens ?? 0; out.output_tokens += r.usage?.output_tokens ?? 0;
      const calls = r.output.filter((x) => x.type === "function_call");
      if (calls.length && r.status === "completed") {
        input.push(...r.output);
        for (const c of calls) input.push({ type: "function_call_output", call_id: c.call_id, output: await call(c.name!, parse(c.arguments)) });
        continue;
      }
      const parts = r.output.filter((x) => x.type === "message").flatMap((x) => x.content ?? []);
      if (parts.some((c) => c.type === "refusal")) throw new ProviderError("ai_declined");
      if (r.status !== "completed") throw new ProviderError("ai_incomplete");
      out.text = parts.filter((c) => c.type === "output_text").map((c) => c.text).join("\n").trim();
      return done(out);
    }
  } else {
    type Part = { text?: string; thought?: boolean; functionCall?: { id?: string; name: string; args?: unknown } };
    const contents: unknown[] = turns.map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content }] }));
    for (let i = 0; i < MAX_TURNS; i++) {
      const r = await (await request(p, key, `/v1beta/models/${encodeURIComponent(model)}:generateContent`, { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: MAX_OUT }, tools: [{ functionDeclarations: tools.map(({ name, description, input_schema }) => ({ name, description, parametersJsonSchema: input_schema })) }] })).json() as { candidates?: { content?: { role: string; parts?: Part[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
      out.input_tokens += r.usageMetadata?.promptTokenCount ?? 0; out.output_tokens += r.usageMetadata?.candidatesTokenCount ?? 0;
      const c = r.candidates?.[0], parts = c?.content?.parts ?? [], calls = parts.filter((x) => x.functionCall).map((x) => x.functionCall!);
      if (calls.length) {
        // The whole answer goes back, because it carries signatures the model needs.
        contents.push(c!.content, { role: "user", parts: await Promise.all(calls.map(async (f) => ({ functionResponse: { ...(f.id ? { id: f.id } : {}), name: f.name, response: { result: parse(await call(f.name, f.args ?? {})) } } }))) });
        continue;
      }
      if (c?.finishReason === "MAX_TOKENS") throw new ProviderError("ai_incomplete");
      if (c?.finishReason && c.finishReason !== "STOP") throw new ProviderError("ai_declined");
      out.text = parts.filter((x) => x.text && !x.thought).map((x) => x.text).join("").trim();
      return done(out);
    }
  }
  throw new ProviderError("ai_incomplete");
}
const parse = (s: string | undefined): unknown => { try { return JSON.parse(s || "{}"); } catch { return s; } };
function done(r: Reply): Reply { if (!r.text) throw new ProviderError("ai_incomplete"); return r; }

/** Text to speech with the business's own ElevenLabs voice. */
export async function speak(key: string, voice: string, text: string): Promise<Uint8Array> {
  const r = await request("elevenlabs", key, `/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { text, model_id: "eleven_multilingual_v2" });
  return new Uint8Array(await r.arrayBuffer());
}
