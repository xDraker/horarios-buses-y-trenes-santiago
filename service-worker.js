// PWA online-first: no almacena horarios ni datos GTFS sin conexión.
self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  // La aplicación requiere Internet por ahora. Todas las solicitudes van a la red
  // y nunca se responde con horarios antiguos almacenados en caché.
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
