import { addDays, localToday } from "@engine";
import { toCsv } from "@/lib/csv";
import { buildDemo } from "./demo";
import type { ImportKind } from "./store";

/** Sample files from the fictional restaurant, dated up to yesterday so that every page has something to show. */
export function sampleCsv(kind: ImportKind): string {
  const today = localToday(), ds = buildDemo(today), from = addDays(today, -120);
  const supplier = new Map(ds.suppliers.map((s) => [s.id, s.name])), customer = new Map(ds.customers.map((c) => [c.id, c.name])), cat = new Map(ds.products.map((p) => [p.id, p.category]));
  switch (kind) {
    case "sales": return toCsv(["Order number", "Date", "Customer", "Channel", "Product", "Category", "Quantity", "Unit price", "Unit cost", "Discount"],
      ds.sales.filter((s) => s.sold_on > from && s.sold_on < today && s.status === "completed").flatMap((s) => s.items.map((i) => [s.reference, s.sold_on, customer.get(s.customer_id ?? ""), s.channel, i.description, cat.get(i.product_id ?? ""), i.quantity, i.unit_price, i.unit_cost, i.discount])));
    case "expenses": return toCsv(["Date", "Vendor", "Description", "Category", "Amount", "Due date", "Paid on"], ds.expenses.filter((e) => e.spent_on > from).map((e) => [e.spent_on, e.vendor, e.description, e.category, e.amount, e.due_on, e.paid_on ?? "no"]));
    case "products": return toCsv(["Name", "SKU", "Category", "Price", "Unit cost", "Supplier"], ds.products.map((p) => [p.name, p.sku, p.category, p.price, p.unit_cost, supplier.get(p.supplier_id ?? "")]));
    case "customers": return toCsv(["Name", "Email", "Phone"], ds.customers.map((c) => [c.name, c.email, c.phone]));
    case "invoices": return toCsv(["Invoice number", "Customer", "Invoice date", "Due date", "Amount", "Direct cost", "Paid on"], ds.invoices.map((v) => [v.number, v.party, v.issued_on, v.due_on, v.amount, v.direct_cost, v.paid_on]));
  }
}
