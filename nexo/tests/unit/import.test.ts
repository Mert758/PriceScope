import { describe, expect, it } from "vitest";
import { Ledger, presetRange, type Dataset } from "@engine";
import { buildRows, guessDateOrder, guessDecimal, guessKind, guessMapping, missingFields, parseDate, parseNumber, readInvoice, toSheet, type Built, type Options } from "@/data/import";
import { sampleCsv } from "@/data/samples";
import { toCsv } from "@/lib/csv";
import Papa from "papaparse";

const empty: Dataset = { business: { id: "b", name: "B", industry: "retail", currency: "EUR", opening_balance: 0, opening_date: "2020-01-01" }, suppliers: [], products: [], customers: [], sales: [], expenses: [], invoices: [], cash: [] };
const o: Options = { order: "dmy", decimal: ".", today: "2026-12-24" };
const csv = (s: string) => toSheet(Papa.parse<string[]>(s, { delimitersToGuess: [",", ";", "\t", "|"] }).data);
const build = (s: string, opt = o, ds = empty) => { const x = csv(s), k = guessKind(x.header); return { kind: k, ...buildRows(k, x, guessMapping(k, x.header), opt, ds) }; };

describe("numbers", () => {
  it.each([["1,234.56", ".", 1234.56], ["1.234,56", ",", 1234.56], ["$ 12", ".", 12], ["1.250,00 TL", ",", 1250], ["€3,5", ",", 3.5], ["(40.00)", ".", -40], ["-5", ".", -5], ["12 apples", ".", null], ["", ".", null], ["١٢٣٫٥", ".", 123.5], ["USD 1,000", ".", 1000], ["1e5", ".", null]] as const)("%s", (s, d, n) => expect(parseNumber(s, d)).toBe(n));
  it("reads the style from the whole column", () => {
    expect(guessDecimal(["1.234", "12,50"])).toBe(",");
    expect(guessDecimal(["1,234", "12.50"])).toBe(".");
    expect(guessDecimal(["1.234.567"])).toBe(",");
    expect(guessDecimal([12, null])).toBe(".");
  });
});
describe("dates", () => {
  it.each([["2026-02-30", "dmy", null], ["31.12.2026", "dmy", "2026-12-31"], ["12/31/2026", "mdy", "2026-12-31"], ["1/2/26", "dmy", "2026-02-01"], ["2026-12-01T10:00:00Z", "dmy", "2026-12-01"], ["12 December 2026", "dmy", "2026-12-12"], ["3 Kasım 2026", "dmy", "2026-11-03"], ["Dec 5, 2026", "mdy", "2026-12-05"], [46371, "dmy", "2026-12-15"], ["soon", "dmy", null]] as const)("%s", (s, d, r) => expect(parseDate(s, d)).toBe(r));
  it("knows when the order is unclear", () => {
    expect(guessDateOrder(["03/04/2026", "25/04/2026"])).toEqual({ order: "dmy", sure: true });
    expect(guessDateOrder(["03/14/2026"], "tr")).toEqual({ order: "mdy", sure: true });
    expect(guessDateOrder(["03/04/2026"])).toEqual({ order: "mdy", sure: false });
    expect(guessDateOrder(["2026-04-03"])).toMatchObject({ sure: true });
  });
});
describe("tables", () => {
  it("recognises Turkish expenses with semicolons", () => {
    const b = build("Tarih;Tedarikçi;Açıklama;Tutar\n03.11.2026;Enerjisa;Elektrik faturası;1.250,75\n05.11.2026;Ofis;Kira;9.000,00", { ...o, decimal: "," });
    expect(b.kind).toBe("expenses");
    expect(b.rows.map((r) => r.data)).toMatchObject([{ spent_on: "2026-11-03", amount: 1250.75, category: "utilities", paid_on: "2026-11-03" }, { amount: 9000, category: "rent" }]);
  });
  it.each([["Datum;Artikel;Menge;Einzelpreis;Kunde", "sales"], ["Fecha,Producto,Cantidad,Precio unitario", "sales"], ["Name,SKU,Category,Price,Unit cost", "products"], ["Ad Soyad,E-posta,Telefon", "customers"], ["Rechnungsnummer,Kunde,Rechnungsdatum,Fällig am,Betrag", "invoices"], ["Date,Vendor,Amount", "expenses"], ["التاريخ,المنتج,الكمية,السعر", "sales"]])("%s", (h, k) => {
    const x = csv(`${h}\n${h.includes(";") ? "1;2;3;4;5" : "1,2,3,4,5"}`);
    expect(guessKind(x.header)).toBe(k);
    expect(missingFields(guessKind(x.header), guessMapping(guessKind(x.header), x.header))).toEqual([]);
  });
  it("joins the lines of one order and keeps line totals exact", () => {
    const b = build("Order number,Date,Product,Quantity,Total\nA1,2026-12-01,Tea,3,10.00\nA1,2026-12-01,Cake,1,4.50\nA2,2026-12-01,Tea,1,3");
    const rows = b.rows as Built<"sales">["rows"];
    expect(rows.map((r) => r.data.items.length)).toEqual([2, 1]);
    const i = rows[0].data.items[0];
    expect(Math.round(i.quantity * i.unit_price * 100 - i.discount * 100)).toBe(1000);
  });
  it("reports broken rows with their line and keeps the good ones", () => {
    const b = build("Date,Vendor,Amount\n2026-12-01,A,5\nnever,B,5\n2026-12-02,C,five\n2026-12-03,D,");
    expect(b.rows).toHaveLength(1);
    expect(b.problems).toEqual([{ line: 3, key: "date", field: undefined }, { line: 4, key: "number", field: "amount" }, { line: 5, key: "required", field: "amount" }]);
  });
  it("skips titles above the header", () => expect(csv("My export\n\nDate,Vendor,Amount\n2026-12-01,A,5")).toMatchObject({ header: ["Date", "Vendor", "Amount"], firstLine: 4 }));
  it("flags duplicates against records and inside the file", () => {
    const ds = { ...empty, expenses: [{ id: "1", spent_on: "2026-12-01", amount: 5, vendor: "a ", description: null, category: "other" as const, paid_on: null, due_on: null, recurring: false, receipt_path: null }] };
    expect(build("Date,Vendor,Amount\n2026-12-01,A,5\n2026-12-02,B,6\n2026-12-02,B,6", o, ds).rows.map((r) => r.duplicate)).toEqual([true, false, true]);
  });
  it("treats an unpaid column as unpaid", () => expect(build("Date,Vendor,Amount,Paid on\n2026-12-01,A,5,no\n2026-12-01,B,5,2026-12-04\n2026-12-01,C,5,").rows.map((r) => (r.data as { paid_on: string | null }).paid_on)).toEqual([null, "2026-12-04", null]));
  it("reads every sample file completely", () => {
    for (const k of ["sales", "expenses", "products", "customers", "invoices"] as const) {
      const b = build(sampleCsv(k), { ...o, today: "2100-01-01" });
      expect(b.kind).toBe(k);
      expect(b.problems).toEqual([]);
      expect(b.rows.length).toBeGreaterThan(5);
    }
  });
  it("never lets a cell become a formula in exports", () => expect(toCsv(["a"], [["=1+1"], [-5], ['say "hi"']])).toBe("a\r\n'=1+1\r\n-5\r\n\"say \"\"hi\"\"\"\r\n"));
});
describe("PDF invoices", () => {
  it("reads an English invoice", () => expect(readInvoice(["Blue Anchor Seafood  INVOICE", "12 Pier Road, Port City", "Invoice number:  BA-20931", "Invoice date:  12 December 2026", "Due date:  26 December 2026", "Subtotal  $1,590.50", "Sales tax 6%  $95.43", "Total due  $1,685.93"])).toEqual({ number: "BA-20931", party: "Blue Anchor Seafood", issued_on: "2026-12-12", due_on: "2026-12-26", amount: 1685.93, category: "inventory" }));
  it("reads a German invoice", () => expect(readInvoice(["Muster Reinigung GmbH", "Rechnungsnummer: 2026/118", "Rechnungsdatum: 03.12.2026", "Nettobetrag 100,00 €", "MwSt. 19 % 19,00 €", "Gesamtbetrag 1.119,00 €", "Zahlbar bis 17.12.2026"], "de")).toMatchObject({ number: "2026/118", issued_on: "2026-12-03", due_on: "2026-12-17", amount: 1119, party: "Muster Reinigung GmbH", category: "maintenance" }));
  it("reads a Turkish invoice", () => expect(readInvoice(["Deniz Gıda A.Ş.", "Fatura No: ABC2026000000012", "Fatura Tarihi: 05-12-2026", "Mal Hizmet Toplam Tutarı 1.000,00 TL", "Hesaplanan KDV (%10) 100,00 TL", "Vergiler Dahil Toplam Tutar 1.100,00 TL", "Ödenecek Tutar 1.100,00 TL"], "tr")).toMatchObject({ number: "ABC2026000000012", issued_on: "2026-12-05", amount: 1100, due_on: null }));
  it("leaves unknown fields empty", () => expect(readInvoice(["Hello there"])).toMatchObject({ number: null, issued_on: null, due_on: null, amount: null }));
});
it("sample figures survive the round trip", () => {
  const b = build(sampleCsv("sales"), { ...o, today: "2100-01-01" }).rows as Built<"sales">["rows"];
  const l = new Ledger({ ...empty, sales: b.map((r, i) => ({ id: `${i}`, sold_on: r.data.sold_on, reference: null, customer_id: null, channel: null, status: "completed", items: r.data.items.map((x) => ({ ...x, product_id: null, description: x.product, unit_cost: x.unit_cost ?? 0 })) })) });
  expect(l.summary(presetRange("1y", l.last!)).revenue).toBeGreaterThan(100_000);
});
