// Shared by every function: clients, authentication, error replies.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.121.0";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
/** Full access. Every use must follow an explicit permission check. */
export const db: SupabaseClient = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const ORIGIN = Deno.env.get("APP_ORIGIN") ?? "*";
const cors = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

/** An error whose text is meant for the person using the app. */
export class UserError extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

export interface Caller { id: string; internal: boolean; client: SupabaseClient }
export interface Member { role: string; department_ids: number[] | null }

export function serve(handler: (body: any, caller: Caller) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
    try {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
      let caller: Caller;
      if (token && token === SERVICE) caller = { id: "", internal: true, client: db };
      else {
        const client = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
        const { data } = await client.auth.getUser(token);
        if (!data.user) throw new UserError("Your session has ended. Sign in again.", 401);
        caller = { id: data.user.id, internal: false, client };
      }
      const body = await req.json().catch(() => { throw new UserError("The request is not valid JSON."); });
      return reply(await handler(body, caller) ?? { ok: true });
    } catch (e) {
      if (e instanceof UserError) return reply({ error: e.message }, e.status);
      console.error(e);
      return reply({ error: "Something went wrong on the server. Try again." }, 500);
    }
  });
}

/** Throws on a database error, returns the data otherwise. */
export function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = (v: unknown): string => { if (typeof v !== "string" || !UUID.test(v)) throw new UserError("A valid id is missing."); return v; };

export async function member(caller: Caller, company: string, need: "read" | "write" | "manage" | "admin" = "read"): Promise<Member> {
  if (caller.internal) return { role: "owner", department_ids: null };
  const { data } = await db.from("company_members").select("role, department_ids").eq("company_id", company).eq("user_id", caller.id).maybeSingle();
  if (!data) throw new UserError("Not found.", 404);
  const allowed = { read: ["owner", "admin", "manager", "member", "viewer"], write: ["owner", "admin", "manager", "member"], manage: ["owner", "admin", "manager"], admin: ["owner", "admin"] }[need];
  if (!allowed.includes(data.role)) throw new UserError(`Your role (${data.role}) does not allow this.`, 403);
  // Reading stays possible after the subscription ends; work does not.
  if (need !== "read" && await blocked(company, false)) throw new UserError("Access has ended. The owner can choose a plan under Plan and payment.", 402);
  if (["owner", "admin"].includes(data.role)) data.department_ids = null;
  return data;
}
export async function blocked(company: string, newCommand: boolean): Promise<string | null> { const { data, error } = await db.rpc("work_allowed", { p_company: company, p_new_command: newCommand }); if (error) throw new Error(error.message); return data; }
export const seesDepartment = (m: Member, d: number | null) => d === null || !m.department_ids || m.department_ids.includes(d);

export async function log(company_id: string, actor: string | null, action: string, entity: string, entity_id: string | null, message: string, department_id: number | null = null) {
  const { error } = await db.from("activity_logs").insert({ company_id, actor_id: actor || null, action, entity, entity_id, message: message.slice(0, 500), department_id });
  if (error) console.error("activity log:", error.message);
}
