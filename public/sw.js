// Offline support: network muna (para laging bago), cache pag walang internet
const CACHE = 'blocky-v209';
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const FILES = ['./', './game.js', './cable.js', './sticker.js', './custom.js', './offline.js', './mode.js', './batch.js', './three.js', CDN,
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
  if (url.pathname.startsWith('/relay') || url.pathname.startsWith('/mod/')) return; // huwag i-cache ang video at Mod Menu
  const fixed = req.url === CDN || url.hostname.startsWith('fonts.'); // hindi nagbabago: cache muna
  if (req.method !== 'GET' || (url.origin !== location.origin && !fixed)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = () => cache.match(req, { ignoreSearch: url.origin === location.origin });
    if (fixed) { const hit = await saved(); if (hit) return hit; }
    const fresh = fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    e.waitUntil(fresh.catch(() => {}));
    try { // network muna, pero 1.5 segundo lang bago gamitin ang naka-save
      return await Promise.race([fresh, new Promise((_, no) => setTimeout(no, 1500))]);
    } catch {
      return (await saved()) || fresh;
    }
  })());
});
