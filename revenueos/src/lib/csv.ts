type Cell = string | number | boolean | null | undefined;
/** Text that a spreadsheet would run as a formula gets a leading apostrophe. */
const cell = (v: Cell) => {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (header: string[], rows: Cell[][]) => [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export function download(name: string, content: string, type = "text/csv") {
  // The byte order mark makes Excel read accents and Arabic correctly.
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? `\ufeff${content}` : content], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "revenueos";
