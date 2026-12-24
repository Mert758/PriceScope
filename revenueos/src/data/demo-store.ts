import { isISODate, localToday, type Dataset, type ISODate, type Sale } from "@engine";
import { buildDemo } from "./demo";
import type { ChatMessage, Conversation, Decision, ImportBatch, ImportKind, ImportRows, ImportSource, Store, Table, Tables, Task } from "./store";
import { StoreError } from "./store";

interface State {
  v: number; day: ISODate; changed: boolean; ds: Dataset; imports: (ImportBatch & { ids: string[] })[];
  decisions: Record<string, Decision>; tasks: Task[]; chats: (Conversation & { messages: ChatMessage[] })[];
}
const VERSION = 2;

// The demo lives in this browser only, in IndexedDB because it is larger than localStorage allows.
function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const o = indexedDB.open("revenueos-demo", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("state");
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const tx = o.result.transaction("state", mode), r = run(tx.objectStore("state"));
      tx.oncomplete = () => { o.result.close(); ok(r.result); };
      tx.onerror = tx.onabort = () => { o.result.close(); no(tx.error); };
    };
  });
}
const valid = (x: unknown): x is State => !!x && typeof x === "object" && (x as State).v === VERSION && isISODate((x as State).day);
const lower = (s: string) => s.trim().toLocaleLowerCase();
const id = () => crypto.randomUUID();

export class DemoStore implements Store {
  readonly mode = "demo" as const;
  private s: State = { v: VERSION, day: localToday(), changed: false, ds: null!, imports: [], decisions: {}, tasks: [], chats: [] };
  private receipts = new Map<string, string>();
  private opening: Promise<void> | null = null;

  /** The demo's "today". Stays put once somebody has changed the data, so that no empty days appear at the end. */
  get today() { return this.s.day; }

  private open() {
    return (this.opening ??= (async () => {
      const saved = await idb("readonly", (s) => s.get("demo")).catch(() => null);
      if (valid(saved) && (saved.changed || saved.day === localToday())) { this.s = saved; return; }
      this.s = { ...this.s, day: localToday(), ds: buildDemo(localToday()) };
    })());
  }
  private async commit() {
    this.s.changed = true;
    // Private windows may refuse storage; the demo then simply lasts until the tab closes.
    await idb("readwrite", (s) => s.put(this.s, "demo")).catch(() => undefined);
  }
  private set(patch: Partial<Dataset>) { this.s.ds = { ...this.s.ds, ...patch }; }

  async load() { await this.open(); return this.s.ds; }
  async reset() {
    await idb("readwrite", (s) => s.delete("demo")).catch(() => undefined);
    this.receipts.forEach((u) => URL.revokeObjectURL(u));
    this.receipts.clear();
    this.s = { v: VERSION, day: localToday(), changed: false, ds: buildDemo(localToday()), imports: [], decisions: {}, tasks: [], chats: [] };
    this.opening = Promise.resolve();
  }

  async save<T extends Table>(table: T, row: Omit<Tables[T], "id"> & { id?: string }) {
    const list = this.s.ds[table] as unknown as Tables[T][];
    if ((table === "products" || table === "suppliers") && list.some((x) => x.id !== row.id && lower((x as { name: string }).name) === lower((row as unknown as { name: string }).name))) throw new StoreError("valid.exists");
    const full = { ...row, id: row.id ?? id() } as Tables[T];
    this.set({ [table]: row.id ? list.map((x) => (x.id === row.id ? full : x)) : [full, ...list] } as Partial<Dataset>);
    await this.commit();
    return full;
  }
  async remove(table: Table | "sales", rid: string) {
    const d = this.s.ds;
    if (table === "products") this.set({ sales: d.sales.map((s) => (s.items.some((i) => i.product_id === rid) ? { ...s, items: s.items.map((i) => (i.product_id === rid ? { ...i, product_id: null } : i)) } : s)) });
    if (table === "customers") this.set({ sales: d.sales.map((s) => (s.customer_id === rid ? { ...s, customer_id: null } : s)) });
    this.set({ [table]: (this.s.ds[table] as { id: string }[]).filter((x) => x.id !== rid) } as Partial<Dataset>);
    await this.commit();
  }
  async addSale(sale: Omit<Sale, "id" | "status">) { this.set({ sales: [...this.s.ds.sales, { ...sale, id: id(), status: "completed" }] }); await this.commit(); }
  async setSaleStatus(sid: string, status: Sale["status"]) { this.set({ sales: this.s.ds.sales.map((s) => (s.id === sid ? { ...s, status } : s)) }); await this.commit(); }

  async importRows<K extends ImportKind>(kind: K, source: ImportSource, file: string, rows: ImportRows[K][]) {
    const d = this.s.ds, ids: string[] = [];
    const next = () => { const x = id(); ids.push(x); return x; };
    if (kind === "sales") {
      const products = new Map(d.products.map((p) => [lower(p.name), p])), customers = new Map(d.customers.map((c) => [lower(c.name), c]));
      const sales = (rows as ImportRows["sales"][]).map((r): Sale => {
        let customer = r.customer ? customers.get(lower(r.customer)) : undefined;
        if (r.customer && !customer) customers.set(lower(r.customer), (customer = { id: id(), name: r.customer.trim(), email: null, phone: null }));
        return {
          id: next(), sold_on: r.sold_on, reference: r.reference, customer_id: customer?.id ?? null, channel: r.channel, status: "completed",
          items: r.items.map((i) => {
            let p = products.get(lower(i.product));
            if (!p) products.set(lower(i.product), (p = { id: id(), name: i.product.trim(), sku: null, category: i.category, price: i.unit_price, unit_cost: i.unit_cost ?? 0, supplier_id: null, active: true }));
            return { product_id: p.id, description: i.product, quantity: i.quantity, unit_price: i.unit_price, unit_cost: i.unit_cost ?? p.unit_cost, discount: i.discount };
          }),
        };
      });
      this.set({ products: [...products.values()], customers: [...customers.values()], sales: [...d.sales, ...sales] });
    } else if (kind === "products") {
      const suppliers = new Map(d.suppliers.map((s) => [lower(s.name), s]));
      const add = (rows as ImportRows["products"][]).map(({ supplier, ...r }) => {
        let s = supplier ? suppliers.get(lower(supplier)) : undefined;
        if (supplier && !s) suppliers.set(lower(supplier), (s = { id: id(), name: supplier.trim(), email: null }));
        return { ...r, id: next(), supplier_id: s?.id ?? null, active: true };
      });
      this.set({ suppliers: [...suppliers.values()], products: [...d.products, ...add] });
    } else if (kind === "customers") this.set({ customers: [...d.customers, ...(rows as ImportRows["customers"][]).map((r) => ({ ...r, id: next() }))] });
    else if (kind === "expenses") this.set({ expenses: [...(rows as ImportRows["expenses"][]).map((r) => ({ ...r, id: next(), receipt_path: null })), ...d.expenses] });
    else this.set({ invoices: [...(rows as ImportRows["invoices"][]).map((r) => ({ ...r, id: next() })), ...d.invoices] });
    this.s.imports = [{ id: id(), kind, source, file_name: file, row_count: rows.length, created_at: new Date().toISOString(), ids }, ...this.s.imports];
    await this.commit();
  }
  async imports() { await this.open(); return this.s.imports; }
  async undoImport(bid: string) {
    const b = this.s.imports.find((x) => x.id === bid);
    if (!b) return;
    // Products and customers stay, because sales may refer to them. The database behaves the same way.
    if (b.kind === "sales" || b.kind === "expenses" || b.kind === "invoices") {
      const gone = new Set(b.ids);
      this.set({ [b.kind]: (this.s.ds[b.kind] as { id: string }[]).filter((x) => !gone.has(x.id)) } as Partial<Dataset>);
    }
    this.s.imports = this.s.imports.filter((x) => x.id !== bid);
    await this.commit();
  }

  async decisions() { await this.open(); return this.s.decisions; }
  async decide(rec: { id: string }, status: Decision | null) {
    const { [rec.id]: _, ...rest } = this.s.decisions;
    this.s.decisions = status ? { ...rest, [rec.id]: status } : rest;
    await this.commit();
  }

  async tasks() { await this.open(); return this.s.tasks; }
  async saveTask(t: Omit<Task, "id" | "created_at"> & { id?: string }) {
    const old = this.s.tasks.find((x) => x.id === t.id), full: Task = { ...t, id: old?.id ?? id(), created_at: old?.created_at ?? new Date().toISOString() };
    this.s.tasks = old ? this.s.tasks.map((x) => (x.id === full.id ? full : x)) : [full, ...this.s.tasks];
    await this.commit();
    return full;
  }
  async removeTask(tid: string) { this.s.tasks = this.s.tasks.filter((t) => t.id !== tid); await this.commit(); }

  async conversations() { await this.open(); return [...this.s.chats].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).map(({ messages: _, ...c }) => c); }
  async messages(cid: string) { return this.s.chats.find((c) => c.id === cid)?.messages ?? []; }
  async addTurn(cid: string | null, question: string, answer: Parameters<Store["addTurn"]>[2]) {
    let c = this.s.chats.find((x) => x.id === cid);
    if (!c) this.s.chats.push((c = { id: id(), title: question.slice(0, 120), updated_at: "", messages: [] }));
    c.messages = [...c.messages, { role: "user", text: question }, { role: "assistant", content: { answer } }];
    c.updated_at = new Date().toISOString();
    await this.commit();
    return c.id;
  }
  async removeConversation(cid: string) { this.s.chats = this.s.chats.filter((c) => c.id !== cid); await this.commit(); }

  async uploadReceipt(file: File) { const p = `demo/${id()}`; this.receipts.set(p, URL.createObjectURL(file)); return p; }
  async receiptUrl(path: string) { const u = this.receipts.get(path); if (!u) throw new StoreError("exp.receiptDemo"); return u; }
  async removeReceipt(path: string) { const u = this.receipts.get(path); if (u) URL.revokeObjectURL(u); this.receipts.delete(path); }
}
