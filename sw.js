const CACHE_PREFIX = 'storysound-release-';
const CACHE = CACHE_PREFIX + '021';
const assets = [
  './', 'index.html', 'app.js?v=021', 'manifest.json', 'icon192.png', 'icon512.png',
  'audio/latido.wav', 'audio/uivo.wav', 'audio/batidas.wav', 'audio/chuva.wav',
  'audio/creditos.html'
];

self.addEventListener('install', event => {
  const requests = assets.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const obsolete = keys.filter(key => key !== CACHE &&
      (key.startsWith(CACHE_PREFIX) || key === 'storysound-v01' || key === 'storysound-v02'));
    await Promise.all(obsolete.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    // Keep byte-range requests on the network. The app decodes complete WAVs.
    if (request.headers.has('range')) return fetch(request);
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode !== 'navigate') return fetch(request);

    // A launch URL with tracking parameters can still open the downloaded app.
    try { return await fetch(request); }
    catch {
      const launchURL = new URL(self.registration.scope);
      if (new URL(request.url).pathname === launchURL.pathname) {
        const page = await cache.match(launchURL.href);
        if (page) return page;
      }
      return Response.error();
    }
  })());
});
