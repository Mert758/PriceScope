import { type AiConfig, checkEndpoint, listModels } from "../_shared/ai.ts";
import { type Caller, db, log, member, ok, serve, UserError, uuid } from "../_shared/server.ts";

const load = async (id: string) => ok(await db.from("ai_model_configs").select("*").eq("company_id", id).single()) as AiConfig;

const actions: Record<string, (b: any, c: Caller, company: string) => Promise<unknown>> = {
  /** The key goes to a table no browser can read. Sending "" removes it. */
  async save(b, c, company_id) {
    if (!["ollama", "openai_compatible"].includes(b.provider)) throw new UserError("Unknown provider.");
    const endpoint = b.endpoint ? await checkEndpoint(String(b.endpoint).trim().slice(0, 300)) : "", model = String(b.model ?? "").trim().slice(0, 120);
    const old = await load(company_id), patch: Record<string, unknown> = { provider: b.provider, endpoint, model, status: "not_configured", status_message: "", updated_at: new Date().toISOString() };
    // A stored key must not follow to a new address someone else controls.
    const moved = old.endpoint !== endpoint && b.api_key === undefined;
    if (b.api_key === "" || moved) { await db.from("ai_model_secrets").delete().eq("company_id", company_id); patch.has_key = false; }
    else if (typeof b.api_key === "string") { ok(await db.from("ai_model_secrets").upsert({ company_id, api_key: b.api_key.trim().slice(0, 500), updated_at: new Date().toISOString() }).select("company_id")); patch.has_key = true; }
    if (!endpoint || !model) patch.enabled = false;
    ok(await db.from("ai_model_configs").update(patch).eq("company_id", company_id).select("company_id"));
    await log(company_id, c.id, "updated", "ai_settings", company_id, "Changed the AI model connection");
    return { key_removed: moved && old.has_key };
  },
  async test(_b, _c, company_id) {
    const cfg = await load(company_id);
    if (!cfg.endpoint) throw new UserError("Enter and save the model address first.");
    let models: { name: string; size?: number }[] = [], status = "online", message = "";
    try {
      models = await listModels(cfg);
      if (cfg.model && !models.some((m) => m.name === cfg.model || m.name === `${cfg.model}:latest`)) { status = "offline"; message = `The server answers, but the model “${cfg.model}” is not installed there.`; }
    } catch (e) {
      if (e instanceof UserError) throw e;
      status = "offline"; message = e instanceof Error && e.message.startsWith("The model server") ? e.message : "The model server cannot be reached.";
    }
    await db.from("ai_model_configs").update({ status, status_message: message, status_checked_at: new Date().toISOString() }).eq("company_id", company_id);
    return { status, message, models };
  },
  async clear_cache(_b, c, company_id) { await db.from("ai_cache").delete().eq("company_id", company_id); await log(company_id, c.id, "cleared", "ai_settings", company_id, "Emptied the AI cache"); },
};
serve(async (b, c) => {
  const f = !c.internal && Object.hasOwn(actions, b.action) ? actions[b.action] : null;
  if (!f) throw new UserError("Unknown action.");
  const company = uuid(b.company_id); await member(c, company, "admin");
  return await f(b, c, company);
});
