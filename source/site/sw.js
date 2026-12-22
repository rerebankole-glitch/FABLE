// FABLE offline cache. Version bump = new deploy; old caches are cleared on activate.
const VERSION = 'fable-__BUILD_ID__';
const GAME_ENTRY = './game/index.html?v=__BUILD_ID__';
const SITE_ASSETS = []; // GENERATED_BY_BUILD
const GAME_ASSETS = []; // GENERATED_BY_BUILD
const CORE = [...new Set(['./', './index.html', './play.html', './privacy.html', './style.css', './font.css', './manifest.webmanifest', './assets/logo.svg', './assets/icon.svg', './game/index.html', GAME_ENTRY, ...SITE_ASSETS, ...GAME_ASSETS])];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Network first, caching successful responses so a new deploy appears immediately and later works offline.
  // Never answer a missing script/image with the HTML play page: that masks a real offline cache miss.
  e.respondWith(fetch(e.request).then((r) => {
    // Only store whole, complete responses. A 206 partial (media range requests, once iOS Safari asks
    // for one) or a 200 whose body only holds the requested byte range must never enter the cache: the
    // Cache API rejects a 206 outright (an unhandled rejection here) and a truncated 200 would be
    // replayed to the <audio> element forever, so the soundtrack would stop working offline.
    if (r.ok && r.status === 200 && !e.request.headers.has('range') && r.type !== 'opaque') {
      const copy = r.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy)).catch(() => { /* cache is best-effort */ });
    }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./play.html').then((p) => p || caches.match('./index.html')).then((p) => p || Response.error()) : Response.error()))));
});
