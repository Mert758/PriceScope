// AI services a company connects with its own key. Requests go straight to the service; the company pays there.
export type Provider = "anthropic" | "openai" | "google" | "elevenlabs";
export interface Option { id: string; name: string }
export const PROVIDERS: Record<Provider, string> = { anthropic: "Anthropic", openai: "OpenAI", google: "Google", elevenlabs: "ElevenLabs" };
const mock = Deno.env.get("AI_MOCK_URL");                    // tests point every service at a local stand-in
const BASE: Record<Provider, string> = { anthropic: mock ?? "https://api.anthropic.com", openai: mock ?? "https://api.openai.com", google: mock ?? "https://generativelanguage.googleapis.com", elevenlabs: mock ?? "https://api.elevenlabs.io" };
const auth = (p: Provider, key: string): Record<string, string> => p === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : p === "openai" ? { authorization: `Bearer ${key}` } : p === "google" ? { "x-goog-api-key": key } : { "xi-api-key": key };

/** Something the person has to fix with their own account. The text is written for them; the key never appears in it. */
export class ProviderError extends Error {}
async function request(p: Provider, key: string, path: string, body?: unknown, ms = 90_000): Promise<Response> {
  let r: Response;
  try { r = await fetch(BASE[p] + path, { method: body ? "POST" : "GET", headers: { ...auth(p, key), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new ProviderError(e instanceof Error && e.name === "TimeoutError" ? `${PROVIDERS[p]} took too long to answer.` : `${PROVIDERS[p]} cannot be reached right now.`); }
  if (r.ok) return r;
  const t = (await r.text()).slice(0, 2000), n = PROVIDERS[p];
  throw new ProviderError(/quota|credit|billing|insufficient|payment/i.test(t) ? `Your ${n} account has no credit left.` : r.status === 401 || r.status === 403 || /api.?key.{0,20}(invalid|not valid)|invalid_api_key/i.test(t) ? `${n} does not accept this key.`
    : r.status === 404 ? `${n} does not offer this model or voice for your account.` : r.status === 429 || r.status === 529 ? `${n} is busy. Try again in a minute.` : r.status >= 500 ? `${n} has a problem right now.` : `${n} refused the request (${r.status}).`);
}
/** Models or voices this key may use. Also proves that the key works. */
export async function options(p: Provider, key: string): Promise<Option[]> {
  const get = async (path: string) => await (await request(p, key, path, undefined, 20_000)).json();
  if (p === "anthropic") return ((await get("/v1/models?limit=100")).data ?? []).map((m: any) => ({ id: m.id, name: m.display_name || m.id }));
  if (p === "openai") return ((await get("/v1/models")).data ?? []).filter((m: any) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/audio|realtime|tts|transcribe|image|embedding|search|instruct|moderation|codex|live/.test(m.id)).sort((a: any, b: any) => b.created - a.created).map((m: any) => ({ id: m.id, name: m.id }));
  if (p === "google") return ((await get("/v1beta/models?pageSize=1000")).models ?? []).filter((m: any) => m.supportedGenerationMethods?.includes("generateContent") && /^models\/gemini/.test(m.name) && !/image|tts|audio|live|embedding|robotics|computer/.test(m.name)).map((m: any) => ({ id: m.name.replace("models/", ""), name: m.displayName || m.name }));
  const out: Option[] = []; let next = "";
  for (let i = 0; i < 5; i++) { const r = await get(`/v2/voices?page_size=100${next && `&next_page_token=${encodeURIComponent(next)}`}`); for (const v of r.voices ?? []) out.push({ id: v.voice_id, name: [v.name || v.voice_id, v.labels?.gender, v.labels?.accent].filter(Boolean).join(", ").slice(0, 200) }); if (!r.has_more || !(next = r.next_page_token)) break; }
  return out;
}
/** One answer as text. `system` asks for JSON; the caller checks it. */
export async function complete(p: Exclude<Provider, "elevenlabs">, key: string, model: string, system: string, user: string, ms: number): Promise<{ text: string; input: number; output: number }> {
  const MAX = 6000;
  if (p === "anthropic") { const r = await (await request(p, key, "/v1/messages", { model, max_tokens: MAX, system, messages: [{ role: "user", content: user }] }, ms)).json(); return { text: (r.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join(""), input: r.usage?.input_tokens ?? 0, output: r.usage?.output_tokens ?? 0 }; }
  if (p === "openai") { const r = await (await request(p, key, "/v1/responses", { model, instructions: system, input: user, store: false, max_output_tokens: MAX }, ms)).json(); return { text: (r.output ?? []).filter((x: any) => x.type === "message").flatMap((x: any) => x.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join(""), input: r.usage?.input_tokens ?? 0, output: r.usage?.output_tokens ?? 0 }; }
  const r = await (await request(p, key, `/v1beta/models/${encodeURIComponent(model)}:generateContent`, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { maxOutputTokens: MAX, responseMimeType: "application/json" } }, ms)).json();
  return { text: (r.candidates?.[0]?.content?.parts ?? []).filter((x: any) => x.text && !x.thought).map((x: any) => x.text).join(""), input: r.usageMetadata?.promptTokenCount ?? 0, output: r.usageMetadata?.candidatesTokenCount ?? 0 };
}
export async function speak(key: string, voice: string, text: string): Promise<Uint8Array> {
  return new Uint8Array(await (await request("elevenlabs", key, `/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { text, model_id: "eleven_multilingual_v2" })).arrayBuffer());
}
