import { EXPENSE_CATEGORIES, categorize, isISODate, type Dataset, type ExpenseCategory, type ISODate } from "@engine";
import type { ImportKind, ImportRows } from "./store";

/*
 * Import in four pure steps, so that each can be tested without a browser:
 *   read file -> detect kind and columns -> build and check rows -> find duplicates
 * Saving happens elsewhere, after the person confirmed.
 */
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export type RawCell = string | number | boolean | Date | null;
export interface Sheet { header: string[]; rows: RawCell[][]; /** Line number of the first row in the file. */ firstLine: number }
/** An error whose message is a translation key under `imp.err`. */
export class ImportError extends Error { constructor(readonly key: string) { super(key); } }

const norm = (s: unknown) => String(s ?? "").toLocaleLowerCase("en").replace(/i̇/g, "i").normalize("NFC").replace(/[_\-./()*:#]+/g, " ").replace(/\s+/g, " ").trim();

// Column names in the five interface languages. Exact matches beat partial ones.
type Synonyms = Record<string, string[]>;
const DATE = ["date", "tarih", "datum", "fecha", "التاريخ", "تاريخ"];
const PRODUCT = ["product", "item", "product name", "item name", "article", "ürün", "ürün adı", "urun", "produkt", "artikel", "producto", "artículo", "articulo", "المنتج", "الصنف"];
const CUSTOMER = ["customer", "client", "customer name", "buyer", "müşteri", "müşteri adı", "musteri", "cari", "kunde", "kundenname", "cliente", "العميل", "الزبون"];
const CATEGORY = ["category", "group", "kategori", "grup", "kategorie", "warengruppe", "categoría", "categoria", "الفئة", "التصنيف"];
const COST = ["unit cost", "cost", "cost price", "purchase price", "cogs", "maliyet", "birim maliyet", "alış fiyatı", "einkaufspreis", "stückkosten", "ek preis", "coste", "costo", "coste unitario", "costo unitario", "precio de compra", "التكلفة", "تكلفة الوحدة"];
const AMOUNT = ["amount", "total", "total amount", "gross amount", "value", "sum", "tutar", "toplam", "toplam tutar", "betrag", "summe", "gesamt", "gesamtbetrag", "importe", "monto", "importe total", "المبلغ", "الإجمالي", "المجموع"];
const DUE = ["due date", "due", "due on", "payment due", "vade", "vade tarihi", "son ödeme tarihi", "fällig", "fälligkeit", "fälligkeitsdatum", "fällig am", "vencimiento", "fecha de vencimiento", "تاريخ الاستحقاق", "الاستحقاق"];
const EMAIL = ["email", "e mail", "mail", "e posta", "eposta", "correo", "correo electrónico", "البريد الإلكتروني", "البريد"];
const PHONE = ["phone", "telephone", "mobile", "tel", "telefon", "cep", "gsm", "handy", "teléfono", "telefono", "móvil", "الهاتف", "الجوال"];
const PAID = ["paid", "paid on", "payment date", "paid date", "ödendi", "ödeme tarihi", "ödeme", "bezahlt", "bezahlt am", "zahlungsdatum", "pagado", "fecha de pago", "مدفوع", "تاريخ الدفع"];

export const FIELDS: Record<ImportKind, { required: string[]; columns: Synonyms }> = {
  sales: { required: ["sold_on", "product"], columns: {
    sold_on: [...DATE, "sale date", "order date", "sold on", "satış tarihi", "sipariş tarihi", "verkaufsdatum", "bestelldatum", "fecha de venta", "تاريخ البيع"], product: PRODUCT,
    quantity: ["quantity", "qty", "units", "count", "pieces", "adet", "miktar", "menge", "anzahl", "stück", "cantidad", "unidades", "الكمية", "العدد"],
    unit_price: ["unit price", "price", "sale price", "selling price", "birim fiyat", "fiyat", "satış fiyatı", "einzelpreis", "preis", "stückpreis", "verkaufspreis", "precio unitario", "precio", "precio de venta", "سعر الوحدة", "السعر"],
    total: ["line total", "total", "amount", "revenue", "net sales", "satır toplamı", "toplam", "tutar", "ciro", "gesamt", "betrag", "umsatz", "summe", "importe", "ingresos", "الإجمالي", "المبلغ"], unit_cost: COST,
    discount: ["discount", "indirim", "iskonto", "rabatt", "nachlass", "descuento", "الخصم", "خصم"], customer: CUSTOMER,
    reference: ["reference", "order", "order number", "order no", "order id", "receipt", "receipt number", "receipt no", "invoice", "transaction id", "ticket", "sipariş no", "fiş no", "belge no", "bestellnummer", "belegnummer", "bon", "referenz", "pedido", "número de pedido", "ticket no", "referencia", "recibo", "رقم الطلب", "رقم الفاتورة", "المرجع"],
    channel: ["channel", "source", "store", "branch", "kanal", "şube", "mağaza", "filiale", "vertriebskanal", "canal", "tienda", "sucursal", "القناة", "الفرع"], category: CATEGORY } },
  expenses: { required: ["spent_on", "amount"], columns: {
    spent_on: [...DATE, "expense date", "spent on", "invoice date", "gider tarihi", "fatura tarihi", "belegdatum", "rechnungsdatum", "fecha de gasto", "تاريخ المصروف"], amount: AMOUNT,
    vendor: ["vendor", "supplier", "payee", "merchant", "company", "tedarikçi", "firma", "satıcı", "lieferant", "händler", "empfänger", "proveedor", "comercio", "المورد", "البائع"],
    description: ["description", "details", "memo", "note", "notes", "açıklama", "detay", "not", "beschreibung", "verwendungszweck", "notiz", "bemerkung", "descripción", "descripcion", "concepto", "nota", "الوصف", "البيان", "ملاحظات"],
    category: [...CATEGORY, "expense type", "type", "gider türü", "ausgabenart", "tipo", "tipo de gasto", "نوع المصروف"], due_on: DUE, paid: PAID } },
  products: { required: ["name", "price"], columns: {
    name: ["name", "title", ...PRODUCT, "ad", "bezeichnung", "nombre", "الاسم"], price: ["price", "selling price", "sale price", "unit price", "fiyat", "satış fiyatı", "birim fiyat", "preis", "verkaufspreis", "precio", "precio de venta", "السعر", "سعر البيع"], unit_cost: COST,
    sku: ["sku", "code", "product code", "item code", "barcode", "stok kodu", "ürün kodu", "barkod", "artikelnummer", "código", "codigo", "الرمز", "الباركود"], category: CATEGORY,
    supplier: ["supplier", "vendor", "manufacturer", "tedarikçi", "lieferant", "hersteller", "proveedor", "المورد"] } },
  customers: { required: ["name"], columns: { name: ["name", "full name", ...CUSTOMER, "ad soyad", "isim", "nombre", "nombre completo", "vollständiger name", "الاسم"], email: EMAIL, phone: PHONE } },
  invoices: { required: ["number", "party", "issued_on", "amount"], columns: {
    number: ["invoice number", "invoice no", "invoice", "number", "no", "fatura no", "fatura numarası", "rechnungsnummer", "rechnung nr", "rechnungsnr", "número de factura", "numero de factura", "factura", "رقم الفاتورة"],
    party: ["company", "party", "name", "firma", "unternehmen", "empresa", ...CUSTOMER, "vendor", "supplier", "tedarikçi", "lieferant", "proveedor", "الشركة", "المورد"],
    issued_on: ["issue date", "invoice date", "issued", "issued on", ...DATE, "fatura tarihi", "düzenleme tarihi", "rechnungsdatum", "fecha de factura", "fecha de emisión", "تاريخ الفاتورة", "تاريخ الإصدار"], due_on: DUE, amount: AMOUNT,
    direction: ["type", "direction", "tür", "tip", "yön", "art", "typ", "tipo", "النوع"], direct_cost: ["direct cost", "cost", "maliyet", "direkte kosten", "kosten", "coste", "costo", "التكلفة"], category: CATEGORY, paid: PAID } },
};

export type Mapping = Record<string, number | null>;

function score(header: string, names: string[]): number {
  if (!header) return 0;
  if (names.includes(header)) return 10 - Math.min(5, names.indexOf(header) * 0.1);
  // Partial: "Sale date (UTC)" contains the whole words "sale date".
  const words = ` ${header} `;
  return names.reduce((best, n) => (n.length > 2 && words.includes(` ${n} `) ? Math.max(best, 3 + n.length / 20) : best), 0);
}

export function guessMapping(kind: ImportKind, header: string[]): Mapping {
  const h = header.map(norm), pairs: [number, string, number][] = [];
  for (const [field, names] of Object.entries(FIELDS[kind].columns)) h.forEach((x, i) => { const s = score(x, names); if (s) pairs.push([s, field, i]); });
  const map: Mapping = Object.fromEntries(Object.keys(FIELDS[kind].columns).map((f) => [f, null])), used = new Set<number>();
  for (const [, field, i] of pairs.sort((a, b) => b[0] - a[0])) if (map[field] === null && !used.has(i)) { map[field] = i; used.add(i); }
  return map;
}

/** The kind whose required fields are all found and which explains the most columns. */
export function guessKind(header: string[]): ImportKind {
  const rate = (k: ImportKind) => {
    const m = guessMapping(k, header), found = Object.values(m).filter((x) => x !== null).length;
    return missingFields(k, m).length ? found / 10 : 1 + found;
  };
  return (Object.keys(FIELDS) as ImportKind[]).reduce((a, b) => (rate(b) > rate(a) ? b : a));
}

export function missingFields(kind: ImportKind, m: Mapping): string[] {
  const miss = FIELDS[kind].required.filter((f) => m[f] === null || m[f] === undefined);
  if (kind === "sales" && m.unit_price == null && m.total == null) miss.push("unit_price");
  return miss;
}

/** Finds the header: the first of the first 20 lines with at least two texts and no lone title. */
export function toSheet(all: RawCell[][]): Sheet {
  const filled = (r: RawCell[]) => r.filter((c) => c !== null && String(c).trim() !== "").length;
  const width = Math.max(0, ...all.slice(0, 50).map(filled));
  const at = all.slice(0, 20).findIndex((r) => filled(r) >= Math.max(1, Math.min(2, width)) && filled(r) >= width / 2);
  if (at < 0) throw new ImportError("empty");
  const rows = all.slice(at + 1);
  while (rows.length && !filled(rows[rows.length - 1])) rows.pop();
  if (!rows.length) throw new ImportError("empty");
  if (rows.length > MAX_ROWS) throw new ImportError("rows");
  return { header: all[at].map((c) => String(c ?? "").trim()), rows, firstLine: at + 2 };
}

// Numbers and dates --------------------------------------------------------------------------
export type Decimal = "." | ",";
export type DateOrder = "dmy" | "mdy";
const isDate = (c: RawCell): c is Date => c instanceof Date;

/** Decides from the whole column whether "1.234" means one thousand or one point two. */
export function guessDecimal(cells: RawCell[]): Decimal {
  let dot = 0, comma = 0;
  for (const c of cells) {
    if (typeof c !== "string") continue;
    const s = c.replace(/[^\d.,]/g, ""), d = s.lastIndexOf("."), k = s.lastIndexOf(",");
    if (d >= 0 && k >= 0) d > k ? (dot += 3) : (comma += 3);
    else if (d >= 0) /\.\d{3}$/.test(s) ? (comma += s.split(".").length > 2 ? 3 : 0) : dot++;
    else if (k >= 0) /,\d{3}$/.test(s) ? (dot += s.split(",").length > 2 ? 3 : 0) : comma++;
  }
  return comma > dot ? "," : ".";
}

export function parseNumber(c: RawCell, dec: Decimal): number | null {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  if (typeof c !== "string") return null;
  let s = c.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, dec).replace(/٬/g, "").trim();
  const neg = /^\(.*\)$/.test(s) || /^[^\d]*[-−]/.test(s) || /-$/.test(s);
  // Currency signs and codes may surround the number; other letters mean it is not one.
  if (/[a-zçğıöşüßäñ\u0600-\u06ff]/i.test(s.replace(/\b[A-Z]{3}\b|\bTL\b|\bKč\b|\bkr\b|ر\.?س|د\.?إ/gi, ""))) return null;
  s = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  s = dec === "." ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const parts = (c: RawCell) => (typeof c === "string" ? /^\s*(\d{1,2})[./\-\s](\d{1,2})[./\-\s](\d{2}|\d{4})(?:\D.*)?$/.exec(c) : null);

/** Day or month first? `sure` is false when no date in the column settles it. */
export function guessDateOrder(cells: RawCell[], locale = "en"): { order: DateOrder; sure: boolean } {
  let numeric = false, dotted = false;
  for (const c of cells) {
    const m = parts(c);
    if (!m) continue;
    numeric = true;
    if (+m[1] > 12) return { order: "dmy", sure: true };
    if (+m[2] > 12) return { order: "mdy", sure: true };
    if (String(c).includes(".")) dotted = true;
  }
  if (dotted) return { order: "dmy", sure: true };
  return { order: locale === "en" ? "mdy" : "dmy", sure: !numeric };
}

export function parseDate(c: RawCell, order: DateOrder): ISODate | null {
  if (isDate(c)) return Number.isNaN(c.getTime()) ? null : c.toISOString().slice(0, 10);
  // Excel day numbers, when a column lost its date format.
  if (typeof c === "number") return c > 20000 && c < 80000 ? new Date(Math.round((Math.floor(c) - 25569) * 86_400_000)).toISOString().slice(0, 10) : null;
  if (typeof c !== "string") return null;
  const pad = (y: string, m: string, d: string) => { const s = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; return isISODate(s) ? s : null; };
  const iso = /^\s*(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(c);
  if (iso) return pad(iso[1], iso[2], iso[3]);
  const m = parts(c);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return order === "dmy" ? pad(y, m[2], m[1]) : pad(y, m[1], m[2]); }
  return monthNameDate(c);
}

const MONTHS = [
  /jan|oca|ene|يناير/, /feb|şub|sub|فبراير/, /mar|mär|مارس/, /apr|nis|abr|أبريل|ابريل/, /may|mai|مايو/, /jun|haz|يونيو/,
  /jul|tem|يوليو/, /aug|ağu|agu|ago|أغسطس|اغسطس/, /sep|eyl|سبتمبر/, /oct|okt|eki|أكتوبر|اكتوبر/, /nov|kas|نوفمبر/, /dec|dez|ara|dic|ديسمبر/,
];
function monthNameDate(s: string): ISODate | null {
  const x = s.toLocaleLowerCase("en"), y = /\b(\d{4})\b/.exec(x), w = x.match(/\p{L}{3,}/gu)?.find((v) => MONTHS.some((r) => new RegExp(`^(?:${r.source})`).test(v)));
  const d = /(?<!\d)(\d{1,2})(?!\d)/.exec(x);
  if (!y || !w || !d) return null;
  const m = MONTHS.findIndex((r) => new RegExp(`^(?:${r.source})`).test(w)) + 1, out = `${y[1]}-${String(m).padStart(2, "0")}-${d[1].padStart(2, "0")}`;
  return isISODate(out) ? out : null;
}

// Rows ---------------------------------------------------------------------------------------
export interface Problem { line: number; key: string; field?: string }
export interface Built<K extends ImportKind = ImportKind> { rows: { data: ImportRows[K]; line: number; duplicate: boolean }[]; problems: Problem[] }
export interface Options { order: DateOrder; decimal: Decimal; today: ISODate }

const lower = (s: string | null | undefined) => (s ?? "").trim().toLocaleLowerCase();
const YES = /^(yes|y|true|1|x|paid|evet|ödendi|ja|bezahlt|s[ií]|pagado|نعم|مدفوع)$/;
const NO = /^(no|n|false|0|open|unpaid|hayır|ödenmedi|açık|nein|offen|unbezahlt|pendiente|لا|غير مدفوع)$/;
const PAYABLE = /payable|purchase|supplier|vendor|incoming|expense|gelen|alış|gider|eingang|lieferant|einkauf|recibida|proveedor|compra|gasto|مشتريات|مورد/;

function asCategory(s: string | null): ExpenseCategory | null {
  const x = norm(s).replace(/ /g, "_");
  return (EXPENSE_CATEGORIES as readonly string[]).includes(x) ? (x as ExpenseCategory) : categorize(s);
}

/** Duplicate keys: what makes two records the same business event. */
export const keys = {
  sale: (s: ImportRows["sales"]) => (s.reference ? `r|${s.sold_on}|${lower(s.reference)}` : `s|${s.sold_on}|${lower(s.customer)}|${s.items.map((i) => `${lower(i.product)}x${i.quantity}@${i.unit_price}`).sort().join(";")}`),
  expense: (e: { spent_on: string; amount: number; vendor: string | null; description: string | null }) => `${e.spent_on}|${e.amount.toFixed(2)}|${lower(e.vendor)}|${lower(e.description)}`,
  invoice: (v: { number: string; party: string }) => `${lower(v.number)}|${lower(v.party)}`,
  customer: (c: { name: string; email: string | null }) => lower(c.email) || lower(c.name),
};

function existing(kind: ImportKind, ds: Dataset): Set<string> {
  switch (kind) {
    case "sales": {
      const names = new Map(ds.customers.map((c) => [c.id, c.name])), products = new Map(ds.products.map((p) => [p.id, p.name]));
      return new Set(ds.sales.map((s) => keys.sale({ sold_on: s.sold_on, reference: s.reference, customer: names.get(s.customer_id ?? "") ?? null, channel: null, items: s.items.map((i) => ({ ...i, category: null, product: products.get(i.product_id ?? "") ?? i.description })) })));
    }
    case "expenses": return new Set(ds.expenses.map(keys.expense));
    case "invoices": return new Set(ds.invoices.map(keys.invoice));
    case "products": return new Set(ds.products.map((p) => lower(p.name)));
    case "customers":
      // A customer known by name only (created by a sales import) also matches a row that adds an address.
      return new Set(ds.customers.flatMap((c) => (c.email ? [keys.customer(c)] : [keys.customer(c), `n|${lower(c.name)}`])));
  }
}

export function buildRows(kind: ImportKind, sheet: Sheet, map: Mapping, o: Options, ds: Dataset): Built {
  const problems: Problem[] = [], known = existing(kind, ds), seen = new Set<string>();
  const out: Built["rows"] = [];
  const groups = new Map<string, Built<"sales">["rows"][number]>();

  sheet.rows.forEach((r, n) => {
    if (r.every((c) => c === null || String(c).trim() === "")) return;
    const line = sheet.firstLine + n;
    const raw = (f: string): RawCell => (map[f] == null ? null : r[map[f]!] ?? null);
    const str = (f: string, max = 200) => { const v = raw(f); const s = v === null ? "" : isDate(v) ? v.toISOString().slice(0, 10) : String(v).trim(); return s ? s.slice(0, max) : null; };
    const bad = (key: string, field?: string) => { problems.push({ line, key, field }); return null; };
    /** undefined = empty, null = reported problem. */
    const number = (f: string) => { if (str(f) === null) return undefined; const v = parseNumber(raw(f), o.decimal); return v === null ? bad("number", f) : v; };
    const day = (f: string) => parseDate(raw(f), o.order);
    const push = (data: ImportRows[ImportKind], key: string) => { out.push({ data, line, duplicate: known.has(key) || seen.has(key) }); seen.add(key); };
    const cents = (v: number) => Math.round(v * 100) / 100;

    if (kind === "sales") {
      const on = day("sold_on"), product = str("product"), q = number("quantity"), p = number("unit_price"), t = number("total"), c = number("unit_cost"), d = number("discount");
      if (!on) return bad("date");
      if (on > o.today) return bad("future");
      if (!product) return bad("required", "product");
      if ([q, p, t, c, d].includes(null)) return;
      const quantity = q ?? 1, discount = cents(Math.abs(d ?? 0));
      if (quantity <= 0) return bad("negative", "quantity");
      // A line total is what was charged, so the unit price is worked back from it.
      const price = p ?? (t !== undefined ? (t! + discount) / quantity : undefined);
      if (price === undefined || price === null) return bad("required", "unit_price");
      if (price < 0) return bad("negative", "unit_price");
      const item = { product, category: str("category", 80), quantity, unit_price: cents(price), unit_cost: c === undefined ? null : Math.max(0, c!), discount };
      if (p === undefined && t !== undefined) {
        // Rounding the unit price must not change the total: book the difference as a discount.
        const gap = cents(cents(item.unit_price * quantity) - discount - t!);
        if (gap > 0) item.discount = cents(discount + gap);
        else if (gap < 0) { item.unit_price = cents(item.unit_price + 0.01); item.discount = cents(cents(item.unit_price * quantity) - t!); }
      }
      const reference = str("reference", 120), customer = str("customer"), id = `${on}|${lower(reference)}`;
      const open = reference ? groups.get(id) : undefined;
      if (open) { open.data.items.push(item); return; }
      const row = { data: { sold_on: on, reference, customer, channel: str("channel", 60), items: [item] }, line, duplicate: false };
      if (reference) groups.set(id, row);
      out.push(row);
    } else if (kind === "expenses") {
      const on = day("spent_on"), a = number("amount");
      if (!on) return bad("date");
      if (a === null) return;
      if (a === undefined) return bad("required", "amount");
      // Bank exports show costs as negative numbers.
      const amount = cents(Math.abs(a));
      if (!amount) return bad("negative", "amount");
      const vendor = str("vendor", 160), description = str("description", 500), due = day("due_on"), paidText = lower(str("paid"));
      const paid = NO.test(paidText) ? null : day("paid") ?? (paidText && !YES.test(paidText) ? null : map.paid != null && !paidText ? null : on);
      const data = { spent_on: on, amount, category: asCategory(str("category", 80)) ?? categorize(vendor, description) ?? ("other" as const), vendor, description, paid_on: paid, due_on: due, recurring: false };
      push(data, keys.expense(data));
    } else if (kind === "products") {
      const name = str("name"), price = number("price"), cost = number("unit_cost");
      if (!name) return bad("required", "name");
      if (price === null || cost === null) return;
      if (price === undefined) return bad("required", "price");
      if (price < 0 || (cost ?? 0) < 0) return bad("negative", "price");
      const key = lower(name);
      // Names are unique, so these can never be imported twice, not even on request.
      if (known.has(key)) return bad("exists");
      if (seen.has(key)) return bad("twice");
      push({ name, sku: str("sku", 80), category: str("category", 80), price: cents(price), unit_cost: cost ?? 0, supplier: str("supplier", 160) }, key);
    } else if (kind === "customers") {
      const name = str("name");
      if (!name) return bad("required", "name");
      const data = { name, email: str("email", 254)?.toLowerCase() ?? null, phone: str("phone", 40) };
      push(data, known.has(`n|${lower(name)}`) ? lower(name) : keys.customer(data));
    } else {
      const num = str("number", 80), party = str("party", 160), on = day("issued_on"), a = number("amount"), cost = number("direct_cost");
      if (!num) return bad("required", "number");
      if (!party) return bad("required", "party");
      if (!on) return bad("date");
      if (a === null || cost === null) return;
      if (!a || a < 0) return bad("negative", "amount");
      const due = day("due_on") ?? on;
      if (due < on) return bad("due");
      const paidText = lower(str("paid")), direction = PAYABLE.test(norm(str("direction"))) ? ("payable" as const) : ("receivable" as const);
      const data = { direction, number: num, party, category: asCategory(str("category", 80)) ?? categorize(party) ?? ("other" as const), issued_on: on, due_on: due, amount: cents(a), direct_cost: direction === "receivable" ? Math.max(0, cents(cost ?? 0)) : 0, paid_on: day("paid") ?? (YES.test(paidText) ? due : null) };
      push(data, keys.invoice(data));
    }
  });
  if (kind === "sales") for (const r of out as Built<"sales">["rows"]) { const k = keys.sale(r.data); r.duplicate = known.has(k) || seen.has(k); seen.add(k); }
  return { rows: out, problems };
}

// PDF invoices -------------------------------------------------------------------------------
export interface InvoiceGuess { number: string | null; party: string | null; issued_on: ISODate | null; due_on: ISODate | null; amount: number | null; category: ExpenseCategory | null }

/** Reads the usual labels of an invoice from its text lines. Whatever is not found stays null; nothing is assumed. */
export function readInvoice(lines: string[], locale = "en"): InvoiceGuess {
  const text = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const order = guessDateOrder(text.flatMap((l) => l.match(/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/g) ?? []), locale).order;
  const dateIn = (s: string) => {
    const m = /\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\.?\s+\p{L}+\.?,?\s+\d{4}|\p{L}{3,}\.?\s+\d{1,2},?\s+\d{4}/u.exec(s);
    return m ? parseDate(m[0], order) : null;
  };
  /** The value stands behind the label or alone on the next line. */
  const after = <T,>(label: RegExp, get: (s: string) => T | null): T | null => {
    for (let i = 0; i < text.length; i++) {
      const m = label.exec(text[i]);
      if (!m) continue;
      const v = get(text[i].slice(m.index + m[0].length)) ?? (text[i + 1] ? get(text[i + 1]) : null);
      if (v !== null) return v;
    }
    return null;
  };
  const number = after(/(invoice|bill)\s*(number|no\.?|nr\.?|id|#)|fatura\s*(no|numaras[ıi])|rechnungs?\s*-?\s*(nr\.?|nummer|no\.?)|(n[úu]mero de|n[ºo°]\.?( de)?)\s*factura|factura\s*(n[ºo°]\.?|n[úu]mero)|رقم الفاتورة/i,
    (s) => /^[\s:.#-]*([\p{L}\p{N}][\p{L}\p{N}\-/_.]*\d[\p{L}\p{N}\-/_]*|\d+)/u.exec(s)?.[1] ?? null);
  const due = after(/due(\s*(date|on|by))?|payable by|vade(\s*tarihi)?|son ödeme(\s*tarihi)?|fällig(keit(sdatum)?|\s*am|\s*bis)?|zahlbar bis|vencimiento|تاريخ الاستحقاق/i, dateIn);
  const issued = after(/(invoice|issue|billing)\s*date|date of issue|issued(\s*on)?|fatura tarihi|düzenleme tarihi|rechnungsdatum|ausstellungsdatum|fecha(\s*de\s*(factura|emisi[óo]n|expedici[óo]n))|تاريخ (الفاتورة|الإصدار)/i, dateIn)
    ?? after(/^(date|tarih|datum|fecha|التاريخ)\b/i, dateIn);
  const amounts = (s: string) => {
    const found = s.match(/[-(]?\d[\d.,' ]*\d|\d/g)?.map((x) => x.trim()).filter((x) => /\d/.test(x)) ?? [];
    const last = found[found.length - 1];
    return last && !/%\s*$/.test(s) ? parseNumber(last.replace(/[' ]/g, ""), guessDecimal([last])) : null;
  };
  // Specific labels first, so that "Subtotal" or a VAT line never wins over the amount to pay.
  const TOTALS = [
    /(amount|balance|total)\s*(due|payable)|total to pay|ödenecek (tutar|toplam)|zahlbetrag|zu zahlen(der betrag)?|total a pagar|importe a pagar|المبلغ المستحق/i,
    /grand total|invoice total|total amount|total incl[^\d]*|genel toplam|vergiler dahil toplam( tutar)?|gesamtbetrag|rechnungsbetrag|endbetrag|gesamtsumme|importe total|total factura|الإجمالي/i,
    /^(total|toplam|gesamt|summe|المجموع)\b/i,
  ];
  let amount: number | null = null;
  for (const t of TOTALS) { amount = after(t, amounts); if (amount && amount > 0) break; }
  const labels = /invoice|fatura|rechnung|factura|فاتورة|\bdate\b|page|seite|sayfa|página|bill to|sold to/i;
  // Wide gaps separate columns, e.g. the sender on the left and the word INVOICE on the right.
  const cells = lines.slice(0, 14).flatMap((l) => l.split(/\s{2,}/)).map((l) => l.trim()).filter(Boolean);
  const party = cells.slice(0, 16).find((l) => /\p{L}{2,}/u.test(l) && !labels.test(l) && !/^[\d\s.,:/-]+$/.test(l) && l.length <= 80) ?? null;
  return { number, party, issued_on: issued, due_on: due, amount: amount && amount > 0 ? Math.round(amount * 100) / 100 : null, category: categorize(party) ?? categorize(...text.slice(0, 40)) };
}
