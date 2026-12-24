// Shared domain types. Used by the web app and by the server functions, so both
// sides calculate from exactly the same definitions.

/** Calendar date, "YYYY-MM-DD". Business data has no time zone: a sale belongs to a day. */
export type ISODate = string;

export type Industry = "restaurant" | "retail" | "services" | "ecommerce" | "manufacturing" | "other";

export interface Business {
  id: string;
  name: string;
  industry: Industry;
  currency: string;
  /** Cash held at the start of `opening_date`, before any recorded movement. */
  opening_balance: number;
  opening_date: ISODate;
}

export interface Supplier { id: string; name: string; email: string | null }

export interface Product {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  price: number;
  unit_cost: number;
  supplier_id: string | null;
  active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
}

export interface SaleItem {
  product_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  /** Cost per unit on the day of the sale, so later cost changes never rewrite past profit. */
  unit_cost: number;
  /** Discount on the whole line. */
  discount: number;
}

export interface Sale {
  id: string;
  sold_on: ISODate;
  reference: string | null;
  customer_id: string | null;
  channel: string | null;
  status: "completed" | "refunded";
  items: SaleItem[];
}

export const EXPENSE_CATEGORIES = [
  "inventory", "payroll", "rent", "utilities", "marketing", "software", "delivery",
  "maintenance", "insurance", "professional", "travel", "bank_fees", "taxes", "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface Expense {
  id: string;
  spent_on: ISODate;
  amount: number;
  category: ExpenseCategory;
  vendor: string | null;
  description: string | null;
  /** Null while the bill is unpaid. */
  paid_on: ISODate | null;
  due_on: ISODate | null;
  /** Repeats every month (rent, salaries...). Used by the forecast. */
  recurring: boolean;
  receipt_path: string | null;
}

export interface Invoice {
  id: string;
  direction: "receivable" | "payable";
  number: string;
  party: string;
  category: ExpenseCategory;
  issued_on: ISODate;
  due_on: ISODate;
  amount: number;
  /** Cost of the goods or work behind a receivable invoice. */
  direct_cost: number;
  paid_on: ISODate | null;
}

export type CashKind = "owner_contribution" | "owner_draw" | "loan_received" | "loan_repayment" | "transfer" | "adjustment";
export const CASH_KINDS: CashKind[] = ["owner_contribution", "owner_draw", "loan_received", "loan_repayment", "transfer", "adjustment"];

export interface CashTransaction {
  id: string;
  occurred_on: ISODate;
  /** Positive = money in, negative = money out. */
  amount: number;
  kind: CashKind;
  note: string | null;
}

export interface Dataset {
  business: Business;
  suppliers: Supplier[];
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  expenses: Expense[];
  invoices: Invoice[];
  cash: CashTransaction[];
}

export interface Range { from: ISODate; to: ISODate }

/** A value plus how to print it. The interface formats it for the reader's language. */
export type Value =
  | { k: "money" | "pct" | "pt" | "int" | "num"; v: number }
  | { k: "date" | "text" | "category"; v: string };

export const money = (v: number): Value => ({ k: "money", v });
export const pct = (v: number): Value => ({ k: "pct", v });
export const pt = (v: number): Value => ({ k: "pt", v });
export const int = (v: number): Value => ({ k: "int", v });
export const num = (v: number): Value => ({ k: "num", v });
export const date = (v: string): Value => ({ k: "date", v });
export const text = (v: string): Value => ({ k: "text", v });
export const category = (v: string): Value => ({ k: "category", v });
