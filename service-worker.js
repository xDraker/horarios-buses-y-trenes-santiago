// PWA con soporte sin conexión.
// - Páginas y datos (GTFS, buses, Excel): red primero con respaldo en caché,
//   así se ve el horario más reciente con conexión y sigue funcionando sin ella.
// - Archivos versionados (?v=...): caché primero, porque su URL cambia al publicar.
// Sube APP_ASSET_VERSION en cada publicación para renovar la caché.
const APP_ASSET_VERSION = '20261203-columnas-movil-sin-arrastre';
const CACHE = 'horarios-' + APP_ASSET_VERSION;
const NETWORK_TIMEOUT_MS = 3500;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('horarios-') && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

function cacheResponse(key, response) {
  if (!response || !response.ok || response.type !== 'basic') return;
  const copy = response.clone();
  caches.open(CACHE).then(cache => cache.put(key, copy)).catch(() => {});
}

// Red primero; si tarda más de NETWORK_TIMEOUT_MS o falla, usa la caché.
// La descarga continúa en segundo plano y deja la caché actualizada.
function networkFirst(event, request, key) {
  const network = fetch(request).then(response => {
    cacheResponse(key, response);
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  return caches.match(key).then(cached => {
    if (!cached) return network;
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));
    return Promise.race([network.catch(() => null), timeout]).then(response => response || cached);
  });
}

function cacheFirst(request) {
  return caches.match(request).then(cached => {
    if (cached) return cached;
    return fetch(request).then(response => {
      cacheResponse(request, response);
      return response;
    });
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // No interceptar APIs externas: que el navegador gestione CORS y errores de red.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Una sola entrada para la página, aunque la URL traiga ?refresh=... o #hash.
    event.respondWith(networkFirst(event, request, self.registration.scope));
  } else if (url.searchParams.has('v')) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(event, request, request.url));
  }
});
