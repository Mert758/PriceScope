import { encodeBase64 } from "@std/encoding/base64";
import { ProviderError, isProvider, options, speak, type Provider } from "../_shared/providers.ts";
import { Refusal, serveUser, service } from "../_shared/http.ts";

/* A business connects its own AI accounts to its departments. Keys go into the vault and never come back out. */
const UUID = /^[0-9a-f-]{36}$/i;
const CODES = ["not_allowed", "subscription_required", "rate_limited", "key_required"];
const db = async <T>(name: string, args: object): Promise<T> => {
  const { data, error } = await service.rpc(name, args);
  if (error) { const c = CODES.find((x) => error.message.includes(x)); throw c ? new Refusal(c, c === "rate_limited" ? 429 : 403) : error; }
  return data as T;
};
/** What the other company's server answered is the person's to fix, not a fault of ours. */
const outside = async <T>(run: () => Promise<T>): Promise<T> => { try { return await run(); } catch (e) { throw e instanceof ProviderError ? new Refusal(e.code, 422) : e; } };

serveUser("connections", async (body, user) => {
  const business = String(body.business_id ?? ""), department = String(body.department ?? "");
  if (!UUID.test(business) || !/^[a-z]{2,20}$/.test(department)) throw new Refusal("bad_request");

  if (body.action === "speak") {
    const text = String(body.text ?? "").trim();
    if (!text || text.length > 2500) throw new Refusal("bad_request");
    const [c] = await db<{ model: string; secret: string }[]>("connection_use", { p_user: user.id, p_business: business, p_department: department, p_kind: "voice" });
    if (!c) throw new Refusal("not_connected", 409);
    const audio = await outside(() => speak(c.secret, c.model, text));
    await service.from("usage_events").insert({ business_id: business, user_id: user.id, kind: "voice", meta: { characters: text.length, department } });
    return { audio: encodeBase64(audio) };
  }

  if (body.action !== "check" && body.action !== "connect") throw new Refusal("bad_request");
  if (!isProvider(body.provider)) throw new Refusal("bad_request");
  const provider: Provider = body.provider, kind = provider === "elevenlabs" ? "voice" : "text", key = String(body.key ?? "").trim();
  if (key && (key.length < 10 || key.length > 400 || !/^[\x21-\x7e]+$/.test(key))) throw new Refusal("own_key", 422);
  await db("connection_check_allowed", { p_user: user.id, p_business: business });
  let secret = key;
  if (!secret) {
    // Changing only the model or voice: the stored key of exactly this department is used.
    const { data } = await service.from("ai_connections").select("id").eq("business_id", business).eq("department", department).eq("kind", kind).eq("provider", provider).maybeSingle();
    if (!data) throw new Refusal("key_required");
    [{ secret }] = await db<{ secret: string }[]>("connection_use", { p_user: user.id, p_business: business, p_department: department, p_kind: kind });
  }
  const list = await outside(() => options(provider, secret));
  if (body.action === "check") return { options: list };
  const chosen = list.find((o) => o.id === body.model);
  if (!chosen) throw new Refusal("own_model", 422);
  await db("connection_save", { p_user: user.id, p_business: business, p_department: department, p_kind: kind, p_provider: provider, p_model: chosen.id, p_model_name: chosen.name.slice(0, 200), p_secret: key || null });
  return { saved: true };
});
