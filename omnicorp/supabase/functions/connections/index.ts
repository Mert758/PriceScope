import { byId } from "../_shared/engine/departments/index.ts";
import { options, type Provider, ProviderError, PROVIDERS, speak } from "../_shared/providers.ts";
import { db, log, member, ok, seesDepartment, serve, UserError, uuid } from "../_shared/server.ts";
// A company connects its own AI accounts to its departments. Keys go into the vault and never come back out.
const encodeBase64 = (a: Uint8Array) => { let s = ""; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
const limited = async (bucket: string, most: number, seconds: number) => { const { error } = await db.rpc("allow", { p_bucket: bucket, p_most: most, p_seconds: seconds }); if (error) throw new UserError("Too many attempts. Wait a little and try again.", 429); };
const outside = async <T>(f: () => Promise<T>) => { try { return await f(); } catch (e) { throw e instanceof ProviderError ? new UserError(e.message, 422) : e; } };
const stored = async (company: string, department: number | null, kind: string, exact: boolean) => (ok(await db.rpc("connection_use", { p_company: company, p_department: department, p_kind: kind, p_exact: exact })) as { provider: Provider; model: string; secret: string }[])[0];
serve(async (b, c) => {
  if (c.internal) throw new UserError("Unknown action.");
  const company = uuid(b.company_id), department = b.department_id === null || b.department_id === undefined ? null : Number(b.department_id); if (department !== null && !byId[department]) throw new UserError("Unknown department.");
  if (b.action === "speak") {
    const me = await member(c, company, "write"); if (!seesDepartment(me, department)) throw new UserError("You have no access to this department.", 403);
    const text = String(b.text ?? "").trim(); if (!text || text.length > 2500) throw new UserError("A recording can have up to 2,500 characters.");
    const a = await stored(company, department, "voice", false); if (!a) throw new UserError("No voice account is connected to this department.", 409);
    await limited(`voice:${c.id}`, 20, 600); const audio = await outside(() => speak(a.secret, a.model, text)); await log(company, c.id, "recorded", "voice", null, `Made a voice recording (${text.length} characters)`, department);
    return { audio: encodeBase64(audio) };
  }
  if (b.action !== "check" && b.action !== "connect") throw new UserError("Unknown action.");
  await member(c, company, "admin"); if (!Object.hasOwn(PROVIDERS, b.provider)) throw new UserError("Unknown service.");
  const owner = ok(await db.from("company_members").select("user_id").eq("company_id", company).eq("role", "owner").limit(1).single()).user_id, sub = ok(await db.from("subscriptions").select("plans(own_ai)").eq("user_id", owner).single()) as any; if (!sub.plans.own_ai) throw new UserError("Your plan does not include own AI accounts.", 402);
  const provider = b.provider as Provider, kind = provider === "elevenlabs" ? "voice" : "text", key = String(b.key ?? "").trim(); if (key && (key.length < 10 || key.length > 400 || !/^[\x21-\x7e]+$/.test(key))) throw new UserError("This does not look like a key.");
  await limited(`key:${c.id}`, 40, 3600);
  let secret = key; if (!secret) { const old = await stored(company, department, kind, true); if (!old || old.provider !== provider) throw new UserError("Paste the key first."); secret = old.secret; }
  const list = await outside(() => options(provider, secret)); if (!list.length) throw new UserError(kind === "voice" ? "This account has no voice yet." : "This key can use no text model.", 422);
  if (b.action === "check") return { options: list };
  const chosen = list.find((o) => o.id === b.model); if (!chosen) throw new UserError("Choose a model or voice from the list.");
  const { error } = await db.rpc("connection_save", { p_company: company, p_department: department, p_kind: kind, p_provider: provider, p_model: chosen.id, p_model_name: chosen.name, p_secret: key || null, p_user: c.id }); if (error) throw error;
  await log(company, c.id, "connected", "ai_settings", company, `Connected ${PROVIDERS[provider]} to ${department ? byId[department].name : "all departments"}`, department); return { saved: true };
});
