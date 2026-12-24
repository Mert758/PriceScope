// GitHub Pages serves files only. Every address of the app gets its own copy of index.html, so that
// reloading or sharing any page works. The result goes into web/nexo, which is not committed.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), out = at("../web/nexo/");
const source = readFileSync(at("src/nexus/departments.ts"), "utf8");
const departments = [...source.matchAll(/^ {2}\{ id: "(\w+)"/gm)].map((m) => `departments/${m[1]}`);
if (departments.length !== 20) throw new Error(`expected 20 departments, found ${departments.length}`);
const pages = ["", "overview", "analyst", "recommendations", "financials", "products", "customers", "cashflow", "reports", "sales", "expenses", "import", "projects", "departments", ...departments, "help", "settings", ...["profile", "business", "team", "billing", "ai", "data"].map((x) => `settings/${x}`)];
const routes = ["contact", "privacy", "terms", "signup", "login", "forgot", "reset", "verify", "admin", ...["demo", "app"].flatMap((r) => pages.map((p) => `${r}/${p}`))];

rmSync(out, { recursive: true, force: true });
cpSync(at("dist"), out, { recursive: true });
for (const f of ["_headers", "_redirects"]) rmSync(`${out}${f}`, { force: true });
const html = readFileSync(`${out}index.html`);
for (const r of routes) { mkdirSync(`${out}${r}`, { recursive: true }); writeFileSync(`${out}${r}/index.html`.replace("//", "/"), html); }
// The app was briefly published under its first name. Old links lead to the new address.
const old = at("../web/revenueos/");
rmSync(old, { recursive: true, force: true }); mkdirSync(old, { recursive: true });
writeFileSync(`${old}index.html`, `<!doctype html><meta charset="utf-8"><title>NEXO</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=../nexo/"><a href="../nexo/">NEXO</a>\n`);
console.log(`${routes.length} pages written to web/nexo`);
