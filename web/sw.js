/* PriceScope service worker: offline shell + phone price alarms (Web Push) */
const CACHE = 'pricescope-v16';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'i18n.js', 'i18n-v3.js', 'i18n-es.js', 'i18n-it.js', 'i18n-ru.js', 'i18n-ar.js', 'i18n-extra.js', 'i18n-v4.js', 'i18n-v5.js', 'i18n-v6.js', 'i18n-v7.js', 'i18n-v8.js', 'i18n-v9.js', 'quick.js', 'account.js',
  'core.js', 'api.js', 'site.js', 'shopify.js', 'stats.js', 'app.js', 'app-plus.js', 'core-hud.js', 'hud.js', 'hud.css', 'admin.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first for our own files (always fresh after a deploy), cache as offline fallback.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // no-cache: always ask the server (a quick 304 if nothing changed), so a new release shows up at once
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'PriceScope';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: d.tag || 'pricescope-alarm',
    renotify: true,
    requireInteraction: !!d.alarm,
    vibrate: [300, 120, 300, 120, 600],
    data: { url: d.url || './#app' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './#app', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
