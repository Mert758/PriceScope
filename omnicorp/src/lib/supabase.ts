import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configured = !!url && !!key;
export const supabase = createClient(url || "http://missing.invalid", key || "missing", { auth: { flowType: "pkce" } });

type Fn = "orchestrator" | "knowledge" | "ai";
/** Calls a server function and turns its error text into a readable message. */
export async function call<T = any>(fn: Fn, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    const j = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(j?.error ?? "The server cannot be reached. Check your connection and try again.");
  }
  return data as T;
}
export async function get<T = any>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
}
export async function uploadDocument(company_id: string, file: File, meta: { folder?: string; category?: string; tags?: string[]; allowed_departments?: number[] | null } = {}) {
  const r = await call<{ document_id: string; path: string; token: string }>("knowledge", { action: "create", company_id, name: file.name, size: file.size, ...meta });
  const up = await supabase.storage.from("company-documents").uploadToSignedUrl(r.path, r.token, file);
  // Ingest even after a failed upload: it marks the document as failed with a reason.
  await call("knowledge", { action: "ingest", document_id: r.document_id });
  if (up.error) throw new Error(up.error.message);
  return { id: r.document_id, name: file.name };
}
