// PWA con soporte sin conexión.
// - Páginas y datos (GTFS, buses, Excel): red primero con respaldo en caché,
//   así se ve el horario más reciente con conexión y sigue funcionando sin ella.
// - Archivos versionados (?v=...): caché primero, porque su URL cambia al publicar.
// Sube APP_ASSET_VERSION en cada publicación para renovar la caché.
const APP_ASSET_VERSION = '20261224-excel-table-semantics';
const CACHE = 'horarios-' + APP_ASSET_VERSION;
const NETWORK_TIMEOUT_MS = 3500;

// No usar skipWaiting: se activa al cerrarse las pestañas anteriores.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('horarios-') && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

function cacheResponse(key, response) {
  if (!response.ok || response.type !== 'basic' || response.redirected) return Promise.resolve();
  const copy = response.clone();
  return caches.open(CACHE).then(cache => cache.put(key, copy)).catch(() => {});
}

async function cachedResponse(key) {
  try {
    return await (await caches.open(CACHE)).match(key);
  } catch {
    return undefined;
  }
}

function navigationKey(url) {
  const scope = new URL(self.registration.scope);
  if (url.pathname === scope.pathname + 'index.html') url.pathname = scope.pathname;
  url.searchParams.delete('refresh');
  url.hash = '';
  return url.href;
}

// El evento mantiene vivo al worker hasta finalizar la escritura, incluso si el
// usuario ya recibió un resultado en caché.
function fetchAndStore(event, request, key) {
  let write = Promise.resolve();
  const network = fetch(request).then(response => {
    write = cacheResponse(key, response);
    return response;
  });
  event.waitUntil(network.then(() => write, () => {}));
  return network;
}

function networkFirst(event, request, key) {
  const network = fetchAndStore(event, request, key);
  const outcome = network.then(response => ({response}), error => ({error}));
  return cachedResponse(key).then(async cached => {
    if (!cached) return network;
    let timer;
    try {
      const timeout = new Promise(resolve => { timer = setTimeout(() => resolve({}), NETWORK_TIMEOUT_MS); });
      const {response} = await Promise.race([outcome, timeout]);
      // No enmascarar 404/403: solo fallos transitorios del servidor.
      return response && response.status < 500 ? response : cached;
    } finally {
      clearTimeout(timer);
    }
  });
}

function cacheFirst(event, request) {
  // Registrar waitUntil sin esperar la lectura: la validación del evento
  // no depende de que la promesa de caché resuelva a tiempo.
  const result = cachedResponse(request).then(async cached => {
    if (cached) return {response: cached};
    const response = await fetch(request);
    return {response, write: cacheResponse(request, response)};
  });
  event.waitUntil(result.then(({write}) => write, () => {}));
  return result.then(({response}) => response);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // No interceptar APIs externas: que el navegador gestione CORS y errores de red.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(event, request, navigationKey(url)));
  } else if (url.searchParams.has('v')) {
    event.respondWith(cacheFirst(event, request));
  } else {
    event.respondWith(networkFirst(event, request, request.url));
  }
});
