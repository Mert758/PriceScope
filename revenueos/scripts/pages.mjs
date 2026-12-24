// GitHub Pages serves files only. Every address of the app gets its own copy of index.html, so that
// reloading or sharing any page works. The result goes into web/revenueos, which is not committed.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), out = at("../web/revenueos/");
const source = readFileSync(at("src/nexus/departments.ts"), "utf8");
const departments = [...source.matchAll(/^ {2}\{ id: "(\w+)"/gm)].map((m) => `departments/${m[1]}`);
if (departments.length !== 20) throw new Error(`expected 20 departments, found ${departments.length}`);
const pages = ["", "overview", "analyst", "recommendations", "financials", "products", "customers", "cashflow", "reports", "sales", "expenses", "import", "projects", "departments", ...departments, "help", "settings", ...["profile", "business", "team", "billing", "data"].map((x) => `settings/${x}`)];
const routes = ["contact", "privacy", "terms", "signup", "login", "forgot", "reset", "verify", "admin", ...["demo", "app"].flatMap((r) => pages.map((p) => `${r}/${p}`))];

rmSync(out, { recursive: true, force: true });
cpSync(at("dist"), out, { recursive: true });
for (const f of ["_headers", "_redirects"]) rmSync(`${out}${f}`, { force: true });
const html = readFileSync(`${out}index.html`);
for (const r of routes) { mkdirSync(`${out}${r}`, { recursive: true }); writeFileSync(`${out}${r}/index.html`.replace("//", "/"), html); }
console.log(`${routes.length} pages written to web/revenueos`);
