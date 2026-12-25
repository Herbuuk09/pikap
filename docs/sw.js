// Uygulama dosyalarını telefonda tutar: Pikap internetsiz açılır. Yeni sürüme yalnızca kullanıcı onaylayınca geçilir.
const CACHE = 'pikap-cd8998b7ecc7';
const FILES = ["index.html","css/inter.css","css/styles.css","css/mobile.css","js/storage.js","js/bubble.js","js/account.js","js/mobile.js","js/track-model.js","js/app.js","css/web.css","js/web-native.js","manifest.webmanifest","ikon-180.png","ikon-192.png","ikon-512.png"];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async file => {
    const response = await fetch(`${file}?v=cd8998b7ecc7`, { cache: 'reload' }); // Sunucu önbelleğindeki eski dosya karışmasın.
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    await cache.put(file, response);
  }));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('pikap-') && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('message', event => { if (event.data === 'etkinlestir') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  if (new URL(event.request.url).pathname.endsWith('/gizlilik.html')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(event.request.mode === 'navigate' ? 'index.html' : event.request) || fetch(event.request);
  })());
});
