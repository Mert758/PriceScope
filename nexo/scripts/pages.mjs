// Writes one HTML file per address, so that every page can be opened, reloaded and shared on a host that only serves files,
// and gives search engines what they read: title, description, languages, sitemap.
// Works on dist, after "vite build". Afterwards it leaves small pages under the first addresses that lead to the new one.
// The public address comes from VITE_SITE_URL in .env.production. It is the only thing to change for another domain.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), out = at("dist/");
// Cloudflare Pages names the single build, https://1a2b3c.project.pages.dev; without the first part it is the address of the site.
const pagesDev = process.env.CF_PAGES_URL?.replace(/^https:\/\/[^.]+\.(?=[^.]+\.pages\.dev)/, "https://");
const SITE = (process.env.VITE_SITE_URL ?? pagesDev ?? /^VITE_SITE_URL=(\S+)/m.exec(readFileSync(at(".env.production"), "utf8"))[1]).replace(/\/?$/, "/");
const LANGS = ["en", "tr", "de", "es", "ar"], text = {};
const vite = await createServer({ configFile: false, root: at("."), appType: "custom", logLevel: "error", server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
for (const l of LANGS) text[l] = (await vite.ssrLoadModule(`/src/i18n/${l}.ts`)).default;
await vite.close();

const source = readFileSync(at("src/nexus/departments.ts"), "utf8");
const departments = [...source.matchAll(/^ {2}\{ id: "(\w+)"/gm)].map((m) => `departments/${m[1]}`);
if (departments.length !== 21) throw new Error(`expected 21 departments, found ${departments.length}`);
const pages = ["", "overview", "analyst", "recommendations", "financials", "products", "customers", "cashflow", "reports", "sales", "expenses", "import", "projects", "departments", ...departments, "help", "settings", ...["profile", "business", "team", "billing", "ai", "social", "data"].map((x) => `settings/${x}`)];

const html = readFileSync(at("dist/index.html"), "utf8").replace(/\s*<meta name="description"[^>]*>/, "").replace(/<!-- seo -->[\s\S]*?<!-- \/seo -->/, ""), esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** `listed`: may appear in search results. `body`: what is there before the app has started, also for readers without scripts. */
function page(path, { title, description = "", lang = "en", listed = false, body = "", more = "", canonical = path }) {
  const seo = listed ? `<meta name="description" content="${esc(description)}" /><link rel="canonical" href="${SITE}${canonical}" />
    <meta property="og:type" content="website" /><meta property="og:site_name" content="NEXO" /><meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(description)}" /><meta property="og:url" content="${SITE}${canonical}" /><meta property="og:image" content="${SITE}og.png" /><meta name="twitter:card" content="summary_large_image" />${more}` : `<meta name="robots" content="noindex" />`;
  const file = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>\n    <!-- seo -->${seo}<!-- /seo -->`).replace(/<html lang="\w+"/, `<html lang="${lang}"${lang === "ar" ? ' dir="rtl"' : ""}`).replace('<div id="root"></div>', `<div id="root">${body}</div>`).replace("</head>", body ? "  <style>@media (scripting: enabled) { #root > main:only-child { visibility: hidden; } }</style>\n  </head>" : "</head>");
  mkdirSync(`${out}${path}`, { recursive: true });
  writeFileSync(`${out}${path}${path && !path.endsWith("/") ? "/" : ""}index.html`, file);
}

// English is the start page itself.
const home = (l) => (l === "en" ? "" : `${l}/`);
const alternates = [...LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE}${home(l)}" />`), `<link rel="alternate" hreflang="x-default" href="${SITE}" />`].join("");
const landing = (path, lang) => {
  const { land: t } = text[lang], q = [1, 2, 3, 4, 5, 6].map((n) => [t[`q${n}`], t[`a${n}`]]);
  const data = { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "NEXO", applicationCategory: "BusinessApplication", operatingSystem: "Web, Windows, macOS, Android", description: t.sub, url: `${SITE}${home(lang)}`, inLanguage: lang, image: `${SITE}og.png` };
  page(path, { lang, listed: true, canonical: home(lang), title: `NEXO: ${t.headline}`, description: t.sub, more: `${alternates}<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`,
    body: `<main style="max-width:60rem;margin:0 auto;padding:4rem 1.5rem"><h1>${esc(t.headline)}</h1><p>${esc(t.sub)}</p><h2>${esc(t.featTitle)}</h2>${[1, 2, 3, 4, 5, 6].map((n) => `<h3>${esc(t[`f${n}`])}</h3><p>${esc(t[`f${n}b`])}</p>`).join("")}<h2>${esc(t.faqTitle)}</h2>${q.map(([a, b]) => `<h3>${esc(a)}</h3><p>${esc(b)}</p>`).join("")}</main>` });
};
landing("", "en");
for (const l of LANGS) landing(`${l}/`, l);
const en = text.en;
page("contact", { listed: true, title: `${en.contact.title} | NEXO`, description: en.contact.sub, canonical: "contact/" });
page("privacy", { listed: true, title: `${en.foot.privacy} | NEXO`, description: "Which data NEXO processes and why.", canonical: "privacy/" });
page("terms", { listed: true, title: `${en.foot.terms} | NEXO`, description: "The terms for using NEXO.", canonical: "terms/" });
page("demo", { listed: true, title: `${en.land.demo} | NEXO`, description: en.demo.banner, canonical: "demo/" });
const quiet = ["signup", "login", "forgot", "reset", "verify", "admin", ...["demo", "app"].flatMap((r) => pages.filter((p) => p || r === "app").map((p) => `${r}/${p}`.replace(/\/$/, "")))];
for (const r of quiet) page(r, { title: "NEXO" });

const listed = [...LANGS.map(home), "demo/", "contact/", "privacy/", "terms/"], day = new Date().toISOString().slice(0, 10);
writeFileSync(`${out}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.map((p) => `  <url><loc>${SITE}${p}</loc><lastmod>${day}</lastmod></url>`).join("\n")}\n</urlset>\n`);
// Proves to IndexNow (Bing, Yandex and others) that a notice about new pages comes from this site. Not a secret.
writeFileSync(`${out}c4b1e0f27a5d4f6e9b38d2a7f0613c85.txt`, "c4b1e0f27a5d4f6e9b38d2a7f0613c85");
writeFileSync(`${out}robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
// First addresses on GitHub Pages. The rest of the address is kept, so that links into the app still arrive.
for (const old of ["nexo", "revenueos"]) {
  const dir = at(`../web/${old}/`);
  rmSync(dir, { recursive: true, force: true });
  const go = (path) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>NEXO</title><link rel="canonical" href="${SITE}${path}"><meta name="robots" content="noindex"><script>location.replace(${JSON.stringify(SITE)}+location.pathname.split("/${old}/")[1]+location.search+location.hash)</script><meta http-equiv="refresh" content="1;url=${SITE}${path}"><a href="${SITE}${path}">NEXO</a></html>\n`;
  for (const p of old === "nexo" ? [...listed, "en/", ...quiet.map((q) => `${q}/`)] : [""]) { mkdirSync(`${dir}${p}`, { recursive: true }); writeFileSync(`${dir}${p}index.html`, go(p)); }
}
console.log(`${quiet.length + 10} pages for ${SITE}`);
