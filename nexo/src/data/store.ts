import type { Answer, CashTransaction, Customer, Dataset, Expense, ISODate, Invoice, Product, Sale, Supplier } from "@engine";

export interface Tables {
  products: Product; customers: Customer; suppliers: Supplier; expenses: Expense; invoices: Invoice; cash: CashTransaction;
}
export type Table = keyof Tables;
export type ImportKind = "sales" | "expenses" | "products" | "customers" | "invoices";
export type ImportSource = "csv" | "excel" | "pdf";

/** Rows as they come out of the import review. Names are resolved to records while saving. */
export interface ImportRows {
  sales: { sold_on: ISODate; reference: string | null; customer: string | null; channel: string | null; items: { product: string; category: string | null; quantity: number; unit_price: number; unit_cost: number | null; discount: number }[] };
  expenses: Omit<Expense, "id" | "receipt_path">;
  products: { name: string; sku: string | null; category: string | null; price: number; unit_cost: number; supplier: string | null };
  customers: { name: string; email: string | null; phone: string | null };
  invoices: Omit<Invoice, "id">;
}
export interface ImportBatch { id: string; kind: ImportKind; source: ImportSource; file_name: string; row_count: number; created_at: string }

export interface ToolUse { name: string; input: unknown; result: unknown }
export type AssistantContent = { answer: Answer } | { text: string; tools: ToolUse[] };
export type ChatMessage = { role: "user"; text: string } | { role: "assistant"; content: AssistantContent };
export interface Conversation { id: string; title: string; updated_at: string }

export type Decision = "approved" | "dismissed" | "done";
/** Work the team decided to do. Approving a recommendation creates one; the app never carries it out itself. */
export interface Task { id: string; title: string; department: string; status: "open" | "doing" | "done"; due_on: ISODate | null; source_key: string | null; created_at: string; done_at: string | null }
export type Role = "owner" | "admin" | "editor" | "viewer";
export interface Features { ai_questions: number; products: boolean; customers: boolean; cashflow: boolean; forecast_days: number; pdf: boolean; reports: boolean; history_months: number; multi_business: boolean }

/** Everything the pages need from storage. The demo and the live database both implement it. */
export interface Store {
  readonly mode: "demo" | "live";
  load(): Promise<Dataset>;
  save<T extends Table>(table: T, row: Omit<Tables[T], "id"> & { id?: string }): Promise<Tables[T]>;
  remove(table: Table | "sales", id: string): Promise<void>;
  addSale(sale: Omit<Sale, "id" | "status">): Promise<void>;
  setSaleStatus(id: string, status: Sale["status"]): Promise<void>;
  importRows<K extends ImportKind>(kind: K, source: ImportSource, file: string, rows: ImportRows[K][]): Promise<void>;
  imports(): Promise<ImportBatch[]>;
  undoImport(id: string): Promise<void>;
  decisions(): Promise<Record<string, Decision>>;
  decide(rec: { id: string; type: string }, status: Decision | null): Promise<void>;
  tasks(): Promise<Task[]>;
  saveTask(t: Omit<Task, "id" | "created_at"> & { id?: string }): Promise<Task>;
  removeTask(id: string): Promise<void>;
  conversations(): Promise<Conversation[]>;
  messages(id: string): Promise<ChatMessage[]>;
  /** Stores a question with its built-in answer and returns the conversation id. */
  addTurn(id: string | null, question: string, answer: Answer): Promise<string>;
  removeConversation(id: string): Promise<void>;
  uploadReceipt(file: File): Promise<string>;
  receiptUrl(path: string): Promise<string>;
  removeReceipt(path: string): Promise<void>;
}

/** An error with a translation key instead of a technical message. */
export class StoreError extends Error { constructor(readonly key: string) { super(key); } }
