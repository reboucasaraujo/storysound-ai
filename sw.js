const CACHE_PREFIX = 'storysound-release-';
const CACHE = CACHE_PREFIX + '070';
const assets = [
  './', 'index.html', 'app.js?v=070', 'reading-profiles.js?v=070', 'manifest.json', 'icon192.png', 'icon512.png',
  'audio/latido.wav', 'audio/latido-2.wav', 'audio/uivo.wav', 'audio/batidas.wav',
  'audio/batidas-2.wav', 'audio/passos.wav', 'audio/passos-2.wav', 'audio/porta.wav?v=041',
  'audio/passaros.wav', 'audio/trovao.wav', 'audio/chuva.wav', 'audio/mar.wav', 'audio/creditos.html?v=050',
  'book-catalog.js?v=070', 'book-catalog.json?v=050',
  'audio/gato.wav', 'audio/agua.wav', 'audio/campainha.wav',
  'audio/papel.wav', 'audio/folhas.wav', 'audio/aplausos.wav'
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
    if (request.mode !== 'navigate') return (await cache.match(request)) || fetch(request);

    // Prefer the current page online so the installed app can pick up new controls.
    let online;
    try {
      online = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(1800) });
      if (online.ok) return online;
    } catch {
      // The cached release is still available offline or on a slow connection.
    }

    const cached = await cache.match(request);
    if (cached) return cached;
    const launchURL = new URL(self.registration.scope);
    if (new URL(request.url).pathname === launchURL.pathname) {
      const page = await cache.match(launchURL.href);
      if (page) return page;
    }
    return online || Response.error();
  })());
});
