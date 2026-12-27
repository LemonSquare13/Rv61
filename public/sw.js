// Offline support: network muna (para laging bago), cache pag walang internet
const CACHE = 'blocky-v130';
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
const FILES = ['./', './game.js', './cable.js', './bots.js', './sticker.js', './custom.js', './director.js', './offline.js', './mode.js', './three.js', './tv.jpg', CDN,
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;700&display=swap'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))));
});
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('blocky-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  const fixed = req.url === CDN || url.hostname.startsWith('fonts.'); // hindi nagbabago: cache muna
  if (req.method !== 'GET' || (url.origin !== location.origin && !fixed)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = () => cache.match(req, { ignoreSearch: url.origin === location.origin });
    if (fixed) { const hit = await saved(); if (hit) return hit; }
    try {
      const res = await fetch(req, { signal: AbortSignal.timeout(4000) });
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (error) {
      const hit = await saved();
      if (hit) return hit;
      throw error;
    }
  })());
});
