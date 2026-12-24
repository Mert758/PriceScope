// PDF and DOCX files, made in the browser from the stored report.
import type { ReportContent } from "@engine/report.ts";
import { fmt, money } from "@engine/util.ts";
import bold from "dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url";
import regular from "dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url";
import { BASIS } from "../components/Output.tsx";

type Block = { k: "h1" | "h2" | "h3" | "p" | "note" | "li"; t: string };
/** One outline for both file types, so they never differ. */
export function outline(title: string, c: ReportContent): Block[] {
  const b: Block[] = [], add = (k: Block["k"], ...t: string[]) => t.forEach((x) => b.push({ k, t: x }));
  const val = (v: number | string, u?: string) => typeof v === "string" ? v : u === "money" ? money(v, c.currency) : u === "percent" ? `${fmt(v, 1)}%` : u === "days" ? `${fmt(v)} days` : fmt(v, 2);
  add("h1", title); add("note", `${c.company}, ${c.date}. ${c.engine === "rules" ? "Rule-based report, no AI model was used." : "Rule-based calculation with AI analysis."}`);
  if (c.is_demo) add("note", "FICTIONAL DEMONSTRATION DATA: company, figures and names are invented.");
  add("h2", "Executive summary"); add("p", ...c.summary); for (const d of c.documents ?? []) { add("h2", d.title); for (const l of d.lines) { if ("h" in l) add("h3", l.h); else if ("p" in l) add("p", ...l.p.split("\n").filter(Boolean)); else if ("li" in l) add("li", l.li); else if ("todo" in l) add("li", `[ ] ${l.todo}`); else for (const r of l.table.rows) add("li", r.map((v, i) => `${l.table.head[i] ? `${l.table.head[i]}: ` : ""}${v}`).join(", ")); } } add("h2", "Objective"); add("p", c.objective, `Expected result: ${c.outcome}`);
  add("h2", "Departments involved"); add("li", ...c.departments.map((d) => `${d.name}, ${d.confidence}% confidence`));
  add("h2", "Department findings"); for (const s of c.sections) { add("h3", s.department); add("li", ...s.findings.map((f) => `${f.text} [${BASIS[f.basis].label}: ${f.source}]`)); add("note", ...s.notes); }
  if (c.conflicts.length) { add("h2", "Contradictions between departments"); add("li", ...c.conflicts.map((x) => `${x.label}: ${x.positions}. ${x.resolution || "Not resolved yet."}`)); }
  if (c.data.length) { add("h2", "Supporting data"); for (const d of c.data) { add("h3", d.department); add("li", ...d.points.map((p) => `${p.label}: ${val(p.value, p.unit)}`)); } }
  add("h2", "Recommendations"); add("li", ...c.recommendations.map((r) => `${r.text} (${r.priority} priority, ${r.departments.join(", ")})`));
  add("h2", "Risks"); add("li", ...(c.risks.length ? c.risks.map((r) => `${r.text} (${r.severity}, ${r.department})`) : ["None reported."]));
  if (c.steps.length) { add("h2", "Implementation steps"); add("li", ...c.steps.map((s, i) => `${i + 1}. ${s.text} (${s.department})`)); }
  add("h2", "Unresolved issues"); add("li", ...(c.unresolved.length ? c.unresolved.map((u) => `${u.text} (${u.department})`) : ["None."]));
  if (c.quality.length) { add("h2", "Quality check notes"); add("li", ...c.quality.map((q) => `${q.text} (${q.department})`)); }
  return b;
}
const file = (t: string, e: string) => `${t.normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report"}.${e}`;
function save(blob: Blob, name: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

export async function exportPdf(title: string, c: ReportContent) {
  const { jsPDF } = await import("jspdf"), doc = new jsPDF({ unit: "pt", format: "a4" });
  for (const [style, url] of [["normal", regular], ["bold", bold]] as const) {   // the built-in fonts have no ş, ğ or ₺
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = "";
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    doc.addFileToVFS(`${style}.ttf`, btoa(s)); doc.addFont(`${style}.ttf`, "DejaVu", style);
  }
  const M = 56, W = doc.internal.pageSize.getWidth() - 2 * M, end = doc.internal.pageSize.getHeight() - 60; let y = M;
  const S = { h1: [19, "bold", 0, 8], h2: [13, "bold", 18, 6], h3: [10.5, "bold", 10, 3], p: [10, "normal", 0, 5], note: [9, "normal", 0, 4], li: [10, "normal", 0, 3] } as const;
  for (const { k, t } of outline(title, c)) {
    const [size, style, before, after] = S[k], x = k === "li" ? M + 12 : M, lh = size * 1.4;
    doc.setFont("DejaVu", style).setFontSize(size).setTextColor(k === "note" ? "#55657f" : k === "h2" ? "#1f5eff" : "#13233f");
    const lines = doc.splitTextToSize(t, W - (x - M)) as string[]; y += before;
    if (y + lh * (k.startsWith("h") ? 3 : 1) > end) { doc.addPage(); y = M; }
    lines.forEach((l, i) => { if (y + lh > end) { doc.addPage(); y = M; } if (k === "li" && i === 0) doc.text("•", M, y + size); doc.text(l, x, y + size); y += lh; });
    y += after;
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) { doc.setPage(i).setFont("DejaVu", "normal").setFontSize(8).setTextColor("#55657f"); doc.text(`OmniCorp AI${c.is_demo ? ", fictional demonstration data" : ""}`, M, end + 30); doc.text(`${i} / ${doc.getNumberOfPages()}`, M + W, end + 30, { align: "right" }); }
  save(doc.output("blob"), file(title, "pdf"));
}
export async function exportDocx(title: string, c: ReportContent) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx"), L = { h1: HeadingLevel.TITLE, h2: HeadingLevel.HEADING_1, h3: HeadingLevel.HEADING_2 } as const;
  const children = outline(title, c).map(({ k, t }) => k in L ? new Paragraph({ text: t, heading: L[k as keyof typeof L] }) : new Paragraph({ bullet: k === "li" ? { level: 0 } : undefined, spacing: { after: 100 }, children: [new TextRun({ text: t, italics: k === "note" })] }));
  save(await Packer.toBlob(new Document({ creator: "OmniCorp AI", title, styles: { default: { document: { run: { font: "Calibri", size: 22 } } } }, sections: [{ children }] })), file(title, "docx"));
}
