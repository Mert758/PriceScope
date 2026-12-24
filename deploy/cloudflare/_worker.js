/* https://pricescope.pages.dev on Cloudflare Pages.
   The workflow pages.yml builds the site for this address (deploy/build-site.sh) and publishes the files under /pricescope-site/;
   this worker hands them out, so every push to main is live here too, without a second upload. */
const FILES = 'https://mert758.github.io/PriceScope/pricescope-site';
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()' };

export default {
  async fetch(req) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    const url = new URL(req.url), path = url.pathname === '/' ? '/index.html' : url.pathname;
    if (path === '/index.html' && url.pathname !== '/') return Response.redirect(url.origin + '/' + url.search, 301);
    if (!/^\/[\w./-]+$/.test(path) || path.includes('..')) return new Response('Not found', { status: 404, headers: SAFE });
    const ask = new Headers(); for (const h of ['if-none-match', 'if-modified-since', 'range']) if (req.headers.get(h)) ask.set(h, req.headers.get(h));
    let r;
    try { r = await fetch(FILES + path, { method: req.method, headers: ask, redirect: 'manual', cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 120, '300-599': 0 } } }); }
    catch { r = null; }
    if (!r || r.status >= 500) return new Response('PriceScope is briefly unavailable. Please reload in a moment.', { status: 503, headers: { 'Retry-After': '30', 'Content-Type': 'text/plain; charset=utf-8' } });
    if (r.status === 404 || (r.status >= 300 && r.status < 400 && r.status !== 304)) return Response.redirect(url.origin + '/', 302);
    const h = new Headers(SAFE); for (const k of ['content-type', 'etag', 'last-modified', 'content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) h.set(k, r.headers.get(k));
    if (r.headers.get('content-encoding')) h.delete('content-length');
    h.set('Cache-Control', /\.(png|jpg|exe)$/.test(path) ? 'public, max-age=86400' : 'no-cache');   // code is always checked for a newer version
    return new Response(r.body, { status: r.status, headers: h });
  },
};
