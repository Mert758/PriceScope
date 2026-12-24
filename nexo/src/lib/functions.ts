import { FunctionsHttpError } from "@supabase/supabase-js";
import { db } from "./session";

/** Calls a server function. A function that is missing or broken gives an error code, never a fake result. */
export async function callFunction<T>(name: string, body: { action?: string } & Record<string, unknown>): Promise<{ data: T; error: null } | { data: null; error: string }> {
  try {
    // A status question must be answered quickly; an analysis may take a while.
    const limit = body.action === "status" ? 6_000 : 150_000;
    const { data, error } = await Promise.race([
      db().functions.invoke(name, { body }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), limit)),
    ]);
    if (!error) return { data, error: null };
    if (error instanceof FunctionsHttpError) return { data: null, error: (await error.context.json().catch(() => null))?.error ?? "other" };
  } catch { /* offline or not deployed */ }
  return { data: null, error: "other" };
}
