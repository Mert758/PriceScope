import { ImportError, MAX_BYTES, toSheet, type RawCell, type Sheet } from "./import";
import type { ImportSource } from "./store";

export type ReadResult = { source: "csv" | "excel"; sheet: Sheet } | { source: "pdf"; lines: string[] };

const startsWith = (b: Uint8Array, s: string) => [...s].every((c, i) => b[i] === c.charCodeAt(0));

/** Reads a file in the browser. The content decides the type, not only the file name. */
export async function readFile(file: File): Promise<ReadResult> {
  if (file.size > MAX_BYTES) throw new ImportError("size");
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "xls") throw new ImportError("xls");
  const kind: ImportSource | null = ext === "csv" || ext === "txt" || ext === "tsv" ? "csv" : ext === "xlsx" ? "excel" : ext === "pdf" ? "pdf" : null;
  if (!kind) throw new ImportError("type");
  if (!file.size) throw new ImportError("empty");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if ((kind === "excel" && !startsWith(bytes, "PK")) || (kind === "pdf" && !new TextDecoder("latin1").decode(bytes.slice(0, 1024)).includes("%PDF-"))) throw new ImportError("unreadable");
  try {
    if (kind === "pdf") return { source: "pdf", lines: await pdfLines(bytes) };
    if (kind === "excel") {
      const { readSheet } = await import("read-excel-file/browser");
      return { source: "excel", sheet: toSheet((await readSheet(file)) as RawCell[][]) };
    }
    if (bytes.includes(0) && !(bytes[0] === 0xff || bytes[0] === 0xfe)) throw new ImportError("unreadable");
    const { default: Papa } = await import("papaparse");
    const parsed = Papa.parse<string[]>(decode(bytes), { skipEmptyLines: false, delimitersToGuess: [",", ";", "\t", "|"] });
    return { source: "csv", sheet: toSheet(parsed.data) };
  } catch (e) { throw e instanceof ImportError ? e : new ImportError("unreadable"); }
}

function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
  // Older Excel versions save CSV in the regional encoding. 1254 covers Turkish and matches 1252 elsewhere.
  catch { return new TextDecoder("windows-1254").decode(b); }
}

async function pdfLines(data: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise, out: string[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
      const { items } = await (await doc.getPage(p)).getTextContent();
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const i of items) {
        if (!("str" in i) || !i.str.trim()) continue;
        // Pieces within 3 points of height belong to one line.
        const y = i.transform[5], key = [...rows.keys()].find((k) => Math.abs(k - y) < 3) ?? y;
        rows.set(key, [...(rows.get(key) ?? []), { x: i.transform[4], s: i.str }]);
      }
      for (const [, r] of [...rows].sort((a, b) => b[0] - a[0])) out.push(r.sort((a, b) => a.x - b.x).map((x) => x.s).join("  "));
    }
    if (!out.join("").trim()) throw new ImportError("scan");
    return out;
  } finally { await task.destroy(); }
}
