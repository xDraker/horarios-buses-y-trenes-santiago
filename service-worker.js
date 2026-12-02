// PWA online-first. Las consultas usan datos GTFS disponibles en red.
const APP_ASSET_VERSION = '20261203';
self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  // No interceptar peticiones a APIs externas. El navegador debe gestionarlas
  // directamente para evitar que un fallo CORS/red se convierta en un error
  // de FetchEvent.respondWith del service worker.
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  // La aplicación requiere Internet por ahora: mismo origen, siempre red.
  event.respondWith(fetch(event.request));
});
