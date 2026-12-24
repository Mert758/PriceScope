/*
 * https://nexooffice.pages.dev on Cloudflare Pages. The workflow pages.yml builds the site for this address and publishes the files
 * next to the other site; this worker hands them out under the own name. A push to main is therefore live without a new deployment.
 */
const FILES = "https://mert758.github.io/PriceScope/nexo-site";
const SECURITY = {
  "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(self), geolocation=()", "strict-transport-security": "max-age=31536000",
};
const load = (path, request) => fetch(FILES + path, { method: request.method, redirect: "manual", headers: request.headers.has("if-none-match") ? { "if-none-match": request.headers.get("if-none-match") } : {}, cf: { cacheEverything: true, cacheTtl: 120 } });

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD", ...SECURITY } });
    const url = new URL(request.url), file = /\.[a-z0-9]{2,5}$/i.test(url.pathname);
    let r = await load(url.pathname, request), status = r.status;
    // A folder without its slash: the same address with one, here and not at the origin.
    if (status >= 300 && status < 400 && status !== 304 && !url.pathname.endsWith("/")) return new Response(null, { status: 301, headers: { location: `${url.pathname}/${url.search}`, ...SECURITY } });
    if (status === 404) {
      if (file) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store", ...SECURITY } });
      // The app shows its own page for an address that does not exist.
      r = await load("/index.html", new Request(request.url, { method: request.method }));
    }
    const headers = new Headers(SECURITY);
    for (const h of ["content-type", "etag", "last-modified"]) if (r.headers.has(h)) headers.set(h, r.headers.get(h));
    // File names in /assets/ change with their content.
    headers.set("cache-control", status === 200 && url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : status === 200 || status === 304 ? "public, max-age=0, must-revalidate" : "no-store");
    if (status === 404) headers.set("x-robots-tag", "noindex");
    return new Response(r.body, { status, headers });
  },
};
