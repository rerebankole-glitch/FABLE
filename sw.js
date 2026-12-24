// FABLE offline cache. Version bump = new deploy; old caches are cleared on activate.
const VERSION = 'fable-e8f84253fbd7';
const GAME_ENTRY = './game/index.html?v=e8f84253fbd7';
const SITE_ASSETS = ["./assets/apple-touch-icon.png","./assets/icon-192.png","./assets/icon-512-maskable.png","./assets/icon-512.png","./assets/icon.svg","./assets/logo.svg","./assets/og.jpg","./assets/shot-creative.webp","./assets/shot-inventory.webp","./assets/shot-marketplace.svg","./assets/shot-mining.webp","./assets/shot-night.webp","./assets/shot-overworld.webp","./assets/shot-sunset.webp","./assets/shot-title.webp"]; // GENERATED_BY_BUILD
const GAME_ASSETS = ["./game/assets/city-sunset-BjQ2A3BA.webp","./game/assets/index-C-LzK0uG.js","./game/assets/medieval-Bt6Ww-m1.webp","./game/assets/rlcraft--qCTaoWI.webp","./game/assets/shot-creative-DGnopl4j.webp","./game/assets/shot-mining-DBJ7sEQE.webp","./game/assets/shot-night-DlpwegjH.webp","./game/assets/shot-overworld-BM6FFXFm.webp","./game/assets/shot-sunset-C-odWxyw.webp","./game/assets/skyblock-C-cIC9lr.webp","./game/assets/style-DBxbl12d.css","./game/assets/world-sunset-Uxvt9Rlz.webp"]; // GENERATED_BY_BUILD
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
