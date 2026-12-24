import type { Dataset, Sale } from "@engine";
import { db } from "@/lib/session";
import { StoreError, type AssistantContent, type ChatMessage, type Decision, type ImportBatch, type ImportKind, type ImportRows, type ImportSource, type Store, type Table, type Tables, type Task } from "./store";

const TABLE: Record<Table | "sales", string> = { products: "products", customers: "customers", suppliers: "suppliers", expenses: "expenses", invoices: "invoices", cash: "cash_transactions", sales: "sales" };

/** Turns database errors into something a person can act on. */
export function explain(e: { message: string; code?: string } | null): StoreError {
  const m = e?.message ?? "";
  if (e?.code === "23505") return new StoreError("valid.exists");
  if (e?.code === "42501" || m.includes("row-level security") || m.includes("not_allowed")) return new StoreError("err.denied");
  if (m.includes("rate_limited")) return new StoreError("err.rate");
  for (const [code, key] of [["cancel_subscription_first", "set.cancelFirst"], ["enterprise_required", "set.teamLocked"], ["managed_by_stripe", "adm.stripeManaged"], ["capacity_full", "more.capacity"], ["claim_none", "shop.claimNone"], ["bad_link", "ad.urlErr"], ["bad_email", "valid.email"]]) if (m.includes(code)) return new StoreError(key);
  return new StoreError("err.save");
}
const ok = <T>(r: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> => { if (r.error) throw explain(r.error); return r.data as NonNullable<T>; };
/** An update or delete that touched no row was refused by an access rule. */
const some = (r: { data: unknown[] | null; error: { message: string; code?: string } | null }) => { if (!ok(r).length) throw new StoreError("err.denied"); };

export class LiveStore implements Store {
  readonly mode = "live" as const;
  constructor(readonly business: string) {}

  async load() {
    const { data, error } = await db().rpc("business_dataset", { p_business: this.business });
    if (error) throw new StoreError("err.load");
    return data as Dataset;
  }
  async save<T extends Table>(table: T, row: Omit<Tables[T], "id"> & { id?: string }) {
    const { id, ...rest } = row as { id?: string } & Record<string, unknown>;
    const q = db().from(TABLE[table]);
    const r = id ? await q.update(rest).eq("id", id).eq("business_id", this.business).select().maybeSingle() : await q.insert({ ...rest, business_id: this.business }).select().single();
    if (!r.error && !r.data) throw new StoreError("err.denied");
    const { business_id: _b, created_at: _c, import_id: _i, ...clean } = ok(r) as Record<string, unknown>;
    return clean as unknown as Tables[T];
  }
  async remove(table: Table | "sales", id: string) { some(await db().from(TABLE[table]).delete().eq("id", id).eq("business_id", this.business).select("id")); }
  async addSale(sale: Omit<Sale, "id" | "status">) { ok(await db().rpc("save_sale", { p_business: this.business, p_sale: sale })); }
  async setSaleStatus(id: string, status: Sale["status"]) { some(await db().from("sales").update({ status }).eq("id", id).eq("business_id", this.business).select("id")); }

  async importRows<K extends ImportKind>(kind: K, source: ImportSource, file: string, rows: ImportRows[K][]) {
    ok(await db().rpc("import_records", { p_business: this.business, p_kind: kind, p_source: source, p_file: file, p_rows: rows }));
  }
  async imports() { return ok(await db().from("import_batches").select("id, kind, source, file_name, row_count, created_at").eq("business_id", this.business).order("created_at", { ascending: false }).limit(50)) as ImportBatch[]; }
  async undoImport(id: string) { some(await db().from("import_batches").delete().eq("id", id).select("id")); }

  async decisions() {
    const rows = ok(await db().from("recommendations").select("key, status").eq("business_id", this.business));
    return Object.fromEntries(rows.map((r) => [r.key, r.status])) as Record<string, Decision>;
  }
  async decide(rec: { id: string; type: string }, status: Decision | null) {
    const q = db().from("recommendations");
    if (status) ok({ data: true, error: (await q.upsert({ business_id: this.business, key: rec.id, type: rec.type, status, snapshot: rec, decided_at: new Date().toISOString() })).error });
    else ok({ data: true, error: (await q.delete().eq("business_id", this.business).eq("key", rec.id)).error });
  }

  async tasks() { return ok(await db().from("tasks").select("id, title, department, status, due_on, source_key, created_at, done_at").eq("business_id", this.business).order("created_at", { ascending: false }).limit(1000)) as Task[]; }
  async saveTask({ id, ...t }: Omit<Task, "id" | "created_at"> & { id?: string; created_at?: string }) {
    const q = db().from("tasks"), cols = "id, title, department, status, due_on, source_key, created_at, done_at";
    const r = id ? await q.update(t).eq("id", id).eq("business_id", this.business).select(cols).maybeSingle() : await q.insert({ ...t, business_id: this.business }).select(cols).single();
    if (!r.error && !r.data) throw new StoreError("err.denied");
    return ok(r) as Task;
  }
  async removeTask(id: string) { some(await db().from("tasks").delete().eq("id", id).eq("business_id", this.business).select("id")); }

  async conversations() { return ok(await db().from("ai_conversations").select("id, title, updated_at").eq("business_id", this.business).order("updated_at", { ascending: false }).limit(100)); }
  async messages(id: string) {
    const rows = ok(await db().from("ai_messages").select("role, content").eq("conversation_id", id).order("created_at"));
    return rows.map((r): ChatMessage => (r.role === "user" ? { role: "user", text: r.content.text } : { role: "assistant", content: r.content as AssistantContent }));
  }
  async addTurn(id: string | null, question: string, answer: Parameters<Store["addTurn"]>[2]) {
    if (!id) id = ok(await db().from("ai_conversations").insert({ business_id: this.business, title: question.slice(0, 120) }).select("id").single()).id as string;
    else await db().from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
    // One after the other: the database stamps the order.
    for (const m of [{ role: "user", content: { text: question } }, { role: "assistant", content: { answer } }]) {
      const { error } = await db().from("ai_messages").insert({ conversation_id: id, engine: "builtin", ...m });
      if (error) throw explain(error);
    }
    return id;
  }
  async removeConversation(id: string) { some(await db().from("ai_conversations").delete().eq("id", id).select("id")); }

  async uploadReceipt(file: File) {
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[file.type] ?? "bin";
    const path = `${this.business}/${crypto.randomUUID()}.${ext}`;
    const { error } = await db().storage.from("receipts").upload(path, file, { contentType: file.type });
    if (error) throw new StoreError("err.save");
    return path;
  }
  async receiptUrl(path: string) {
    const { data, error } = await db().storage.from("receipts").createSignedUrl(path, 120);
    if (error) throw new StoreError("err.load");
    return data.signedUrl;
  }
  async removeReceipt(path: string) { await db().storage.from("receipts").remove([path]); }
  /** Files are not covered by the database's cascade, so they go first. */
  async removeAllReceipts() {
    for (const bucket of ["receipts", "social"]) for (;;) {
      const { data, error } = await db().storage.from(bucket).list(this.business, { limit: 100 });
      if (error) throw new StoreError("err.save");
      if (!data.length) break;
      const r = await db().storage.from(bucket).remove(data.map((f) => `${this.business}/${f.name}`));
      if (r.error || !r.data.length) throw new StoreError("err.save");
    }
  }
}
