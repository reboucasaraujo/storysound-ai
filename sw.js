const CACHE_PREFIX = 'storysound-release-';
const CACHE = CACHE_PREFIX + '0713';
const assets = [
  './', 'index.html', 'app.js?v=0713', 'reading-profiles.js?v=075',
  'manifest.json', 'icon192.png', 'icon512.png', 'book-catalog.js?v=0713',
  'book-catalog.json?v=0713', 'audio/creditos.html?v=0713', 'sound-library.js?v=0713',
  'audio/agua.wav?v=071', 'audio/aplausos.wav?v=071', 'audio/batidas.wav?v=071',
  'audio/batidas-2.wav?v=071', 'audio/campainha.wav?v=071', 'audio/cavalo.wav?v=071',
  'audio/chuva.wav?v=071', 'audio/folhas.wav?v=071', 'audio/gato.wav?v=071',
  'audio/latido.wav?v=071', 'audio/latido-2.wav?v=071', 'audio/mar.wav?v=071',
  'audio/papel.wav?v=071', 'audio/passaros.wav?v=071', 'audio/passos.wav?v=071',
  'audio/passos-2.wav?v=071', 'audio/porta.wav?v=071', 'audio/risada.wav?v=071',
  'audio/sino.wav?v=071', 'audio/trovao.wav?v=071', 'audio/uivo.wav?v=071',
  'audio/vento.wav?v=071', 'audio/vento-rajada.wav?v=071'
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
    if (request.mode !== 'navigate') {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      const relative = request.url.slice(self.registration.scope.length);
      if (response.ok && (/^audio\/[a-z0-9-]+\.wav\?v=(?:075|0711|0712|0713)$/.test(relative) || relative === 'audio/sopro.wav?v=0710')) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    }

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
