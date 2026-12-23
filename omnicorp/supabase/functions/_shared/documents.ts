// Text extraction, chunking and removal of company documents.
import { strFromU8, unzipSync } from "npm:fflate@0.8.4";
import { db, ok, UserError } from "./server.ts";

export const BUCKET = "company-documents";
export const TYPES: Record<string, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv", txt: "text/plain" };
export const ext = (name: string) => name.split(".").pop()!.toLowerCase();
const MAX_TEXT = 2_000_000;

const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function unzip(b: Uint8Array, want: RegExp) {
  let total = 0;
  return unzipSync(b, { filter: (f) => { if (!want.test(f.name)) return false; total += f.originalSize; if (total > 60_000_000) throw new UserError("The file is too large once unpacked."); return true; } });
}
function docx(b: Uint8Array) {
  const f = unzip(b, /^word\/document\.xml$/)["word/document.xml"];
  if (!f) throw new UserError("This is not a valid Word document.");
  return decode(strFromU8(f).replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<\/w:tc>/g, "\t").replace(/<[^>]+>/g, ""));
}
function xlsx(b: Uint8Array) {
  const f = unzip(b, /^xl\/(sharedStrings|workbook)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/);
  const plain = (s: string) => decode([...s.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
  const shared = f["xl/sharedStrings.xml"] ? [...strFromU8(f["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1])) : [];
  const sheets = Object.keys(f).filter((k) => k.includes("worksheets")).sort((a, b) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, "")));
  if (!sheets.length) throw new UserError("This is not a valid Excel file.");
  return sheets.map((s) => [...strFromU8(f[s]).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
    [...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
      const inner = c[2] ?? "", v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      return /t="s"/.test(c[1]) ? shared[Number(v)] ?? "" : /t="inlineStr"/.test(c[1]) ? plain(inner) : decode(v ?? "");
    }).join(" | ")).join("\n")).join("\n\n");
}
export async function extract(name: string, b: Uint8Array): Promise<string> {
  const e = ext(name);
  let t: string;
  if (e === "pdf") {
    const { extractText, getDocumentProxy } = await import("npm:unpdf@3.1.0");
    const r = await extractText(await getDocumentProxy(b), { mergePages: false });
    t = (r.text as string[]).join("\n\n");
  } else if (e === "docx") t = docx(b);
  else if (e === "xlsx") t = xlsx(b);
  else if (e === "csv" || e === "txt") { t = new TextDecoder("utf-8").decode(b); if (t.includes("\uFFFD")) t = new TextDecoder("windows-1254").decode(b); }
  else throw new UserError("Only PDF, DOCX, XLSX, CSV and TXT files can be read.");
  t = t.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!t) throw new UserError(e === "pdf" ? "No text was found. Scanned pages need text recognition (OCR) first." : "The file contains no text.");
  return t.slice(0, MAX_TEXT);
}
/** Pieces of about 900 characters that end at paragraph or sentence borders. */
export function chunk(t: string, size = 900): string[] {
  const parts = t.split(/\n\s*\n/).flatMap((p) => p.length <= size ? [p] : p.match(new RegExp(`[\\s\\S]{1,${size}}(?:[.!?\\n]|\\s|$)`, "g")) ?? [p]);
  const out: string[] = [];
  for (const p of parts.map((p) => p.trim()).filter(Boolean)) {
    if (out.length && out[out.length - 1].length + p.length < size) out[out.length - 1] += "\n" + p; else out.push(p);
  }
  return out;
}
export async function index(doc: { id: string; company_id: string }, t: string) {
  await db.from("knowledge_chunks").delete().eq("document_id", doc.id);
  const rows = chunk(t).map((content, position) => ({ document_id: doc.id, company_id: doc.company_id, position, content }));
  for (let i = 0; i < rows.length; i += 200) ok(await db.from("knowledge_chunks").insert(rows.slice(i, i + 200)).select("id"));
  ok(await db.from("company_documents").update({ status: "ready", error: null, char_count: t.length }).eq("id", doc.id).select("id"));
}
/** Stores a text the server wrote itself (demonstration documents). */
export async function store(company_id: string, user: string, d: { name: string; folder: string; category: string; tags: string[]; text: string }) {
  const bytes = new TextEncoder().encode(d.text), id = crypto.randomUUID(), storage_path = `${company_id}/${id}/document.txt`;
  ok(await db.storage.from(BUCKET).upload(storage_path, bytes, { contentType: "text/plain" }));
  ok(await db.from("company_documents").insert({ id, company_id, name: d.name, folder: d.folder, category: d.category, tags: d.tags, size_bytes: bytes.length, storage_path, uploaded_by: user, is_demo: true }).select("id"));
  await index({ id, company_id }, d.text);
}
export async function removeDocument(id: string, company_id: string) {
  const { data } = await db.from("company_documents").select("storage_path").eq("id", id).eq("company_id", company_id).maybeSingle();
  if (!data) return;
  if (data.storage_path) ok(await db.storage.from(BUCKET).remove([data.storage_path]));
  ok(await db.from("company_documents").delete().eq("id", id).select("id"));
}
