import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = (k: string) => Deno.env.get(k) ?? "";
export const SITE_URL = env("SITE_URL").replace(/\/$/, "");

export const cors = {
  // The installed apps call from their own origins (app://nexo, capacitor://localhost, https://localhost). Access depends on
  // the login token in each request, never on cookies, so the origin decides nothing.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** An error whose code is safe to show. Anything else becomes "server_error". */
export class Refusal extends Error { constructor(readonly code: string, readonly status = 400) { super(code); } }

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
/** Full access. Only for steps that a signed-in user must not be able to do directly. */
export const service: SupabaseClient = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), opts);

export interface Caller { id: string; email: string; db: SupabaseClient }

/** Wraps a handler: CORS, sign-in check, size limit, and errors that never leak details. */
export function serveUser(name: string, handle: (body: Record<string, unknown>, user: Caller) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    try {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data } = await service.auth.getUser(token);
      if (!data.user) throw new Refusal("not_signed_in", 401);
      const raw = await req.text();
      if (raw.length > 20_000) throw new Refusal("too_large", 413);
      let body: unknown;
      try { body = JSON.parse(raw); } catch { throw new Refusal("bad_request"); }
      if (!body || typeof body !== "object") throw new Refusal("bad_request");
      // Requests made with `db` carry the person's own token, so row level security applies.
      const db = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { ...opts, global: { headers: { Authorization: `Bearer ${token}` } } });
      return json(await handle(body as Record<string, unknown>, { id: data.user.id, email: data.user.email ?? "", db }));
    } catch (e) {
      if (e instanceof Refusal) return json({ error: e.code }, e.status);
      await logError(name, e);
      return json({ error: "server_error" }, 500);
    }
  });
}

export async function logError(fn: string, e: unknown) {
  const message = e instanceof Error ? `${e.name}: ${e.message}` : String((e as { message?: string })?.message ?? e);
  console.error(fn, message);
  await service.from("error_log").insert({ source: "function", message: message.slice(0, 500), context: { function: fn } });
}
