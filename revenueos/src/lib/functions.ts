import { FunctionsHttpError } from "@supabase/supabase-js";
import { db } from "./session";

/** Calls a server function. A function that is missing or broken gives an error code, never a fake result. */
export async function callFunction<T>(name: string, body: object): Promise<{ data: T; error: null } | { data: null; error: string }> {
  try {
    const { data, error } = await db().functions.invoke(name, { body });
    if (!error) return { data, error: null };
    if (error instanceof FunctionsHttpError) return { data: null, error: (await error.context.json().catch(() => null))?.error ?? "other" };
  } catch { /* offline or not deployed */ }
  return { data: null, error: "other" };
}
