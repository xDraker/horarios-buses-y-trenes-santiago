// PWA con soporte sin conexión.
// - Páginas y datos (GTFS, buses, Excel): red primero con respaldo en caché,
//   así se ve el horario más reciente con conexión y sigue funcionando sin ella.
// - Archivos versionados (?v=...): caché primero, porque su URL cambia al publicar.
// Sube APP_ASSET_VERSION en cada publicación para renovar la caché.
const APP_ASSET_VERSION = '20270101-lineas-circulares';
const CACHE = 'horarios-' + APP_ASSET_VERSION;
const NETWORK_TIMEOUT_MS = 3500;

// La descarga completa es voluntaria y se alterna entre dos paquetes.
// El puntero se publica solo tras comprobar todos los archivos.
const OFFLINE_SLOTS = [CACHE + '-offline-a', CACHE + '-offline-b'];
const OFFLINE_KEY = new URL('__horarios_offline_package__', self.registration.scope).href;
const OFFLINE_FILES = [
  './', 'aviso-legal.html', 'favicon.png', 'ai-label-symbol-assisted.svg',
  'ai-label-assisted-es.svg', 'transit-icon.svg',
  'gtfs-source.json', 'gtfs-data.json', 'bus-data.json.gz', 'po-data.json',
  'po-official-source.json', 'po-special-data.json.gz',
  'efe-trips.json', 'data.json', 'redts-data.json.gz.b64',
  'redts-first-departures.json.gz.b64', 'gtfs-data.json.gz.b64',
  ...['theme.js', 'app.js', 'avisos.js', 'transit-clock.js', 'visitor-counter.js', 'offline-download.js',
    'styles.css', 'manifest.json', 'favicon.png', 'apple-touch-icon.png',
    'icon-192.png', 'icon-512.png'].map(file => file + '?v=' + APP_ASSET_VERSION)
];
const offlineURL = file => new URL(file, self.registration.scope).href;
const OFFLINE_URLS = OFFLINE_FILES.map(offlineURL);
let offlineDownloading = false;


// No usar skipWaiting: se activa al cerrarse las pestañas anteriores.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('horarios-') && name !== CACHE && !OFFLINE_SLOTS.includes(name)).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

function cacheResponse(key, response) {
  if (!response.ok || response.type !== 'basic' || response.redirected) return Promise.resolve();
  const copy = response.clone();
  return caches.open(CACHE).then(cache => cache.put(key, copy)).catch(() => {});
}

async function offlineMetadata() {
  try {
    const record = await (await caches.open(CACHE)).match(OFFLINE_KEY);
    if (!record) return null;
    const meta = await record.json();
    return meta.version === APP_ASSET_VERSION && OFFLINE_SLOTS.includes(meta.cacheName) ? meta : null;
  } catch {
    return null;
  }
}

async function offlineStatus() {
  const meta = await offlineMetadata();
  if (!meta) return null;
  try {
    if (!(await caches.keys()).includes(meta.cacheName)) return null;
    const keys = new Set((await (await caches.open(meta.cacheName)).keys()).map(request => request.url));
    return OFFLINE_URLS.every(url => keys.has(url)) ? meta : null;
  } catch {
    return null;
  }
}

async function cachedResponse(key) {
  try {
    // La instantánea completa tiene prioridad cuando la red no responde:
    // nunca mezclarla deliberadamente con datos de visitas parciales.
    const meta = await offlineStatus();
    if (meta) {
      const saved = await (await caches.open(meta.cacheName)).match(key);
      if (saved) return saved;
    }
    return await (await caches.open(CACHE)).match(key);
  } catch {
    try { return await (await caches.open(CACHE)).match(key); }
    catch { return undefined; }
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

// Solo se descargan URLs conocidas del propio origen; nunca predicciones o estadísticas.
async function withFreshResponse(file, action) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(offlineURL(file), {
      cache: 'no-store', credentials: 'same-origin', signal: controller.signal
    });
    if (!response.ok || response.type !== 'basic' || response.redirected) {
      throw new Error('Respuesta no válida para ' + file);
    }
    return await action(response);
  } finally {
    clearTimeout(timer);
  }
}

async function checkOfflineAsset(file, bytes, details) {
  const name = file.split('?')[0];
  if (!bytes.byteLength) throw new Error('Archivo vacío: ' + name);
  if (name.endsWith('.png')) {
    const b = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength));
    if (b.length !== 8 || b[0] !== 137 || b[1] !== 80 || b[2] !== 78 || b[3] !== 71) throw new Error('Imagen inválida');
    return;
  }
  if (name === 'po-special-data.json.gz') {
    const data = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    if (data.schema !== 1 || !Array.isArray(data.packages) || data.packages.some(p => !Array.isArray(p.groups) || !p.downloadedAt)) throw new Error('PO especial inválido');
    return;
  }
  if (name.endsWith('.gz')) {
    const b = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
    if (b.length !== 2 || b[0] !== 31 || b[1] !== 139) throw new Error('Datos de buses inválidos');
    // El generador deja la metadata al final. Validar el stream entero y
    // conservar solo la cola, sin materializar 40 MB de JSON en memoria.
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder();
    let tail = '';
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        tail = (tail + decoder.decode(chunk.value,{stream:true})).slice(-8192);
      }
      tail += decoder.decode();
    } finally { reader.releaseLock(); }
    const marker = tail.lastIndexOf('"m":');
    if (marker < 0) throw new Error('Metadata RED ausente');
    const {m} = JSON.parse('{'+tail.slice(marker));
    if (m.source !== details.feedVersion || m.feedStart !== details.feedStart.replaceAll('-','') ||
        m.feedEnd !== details.feedEnd.replaceAll('-','')) throw new Error('GTFS de buses y marcador no coinciden');
    return;
  }
  const text = new TextDecoder().decode(bytes);
  if (name === './') {
    if (!text.includes('app.js?v=' + APP_ASSET_VERSION) ||
        !text.includes('offline-download.js?v=' + APP_ASSET_VERSION)) throw new Error('Versión de la aplicación modificada');
    details.home = text;
  } else if (name === 'aviso-legal.html') {
    if (!text.includes('Aviso legal')) throw new Error('Aviso legal inválido');
    if (!text.includes('theme.js?v=' + APP_ASSET_VERSION)) throw new Error('Versión del aviso legal modificada');
  } else if (name.endsWith('.b64')) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text.trim())) throw new Error('Datos comprimidos inválidos');
  } else if (name.endsWith('.json')) {
    const data = JSON.parse(text);
    if (name === 'gtfs-source.json') {
      if (!data.version || !/^\d{4}-\d{2}-\d{2}$/.test(data.feedStart) || !/^\d{4}-\d{2}-\d{2}$/.test(data.feedEnd) || data.feedStart > data.feedEnd) throw new Error('Vigencia GTFS inválida');
      details.marker = text;
      details.feedVersion = data.version; details.feedStart = data.feedStart; details.feedEnd = data.feedEnd;
    } else if (name === 'gtfs-data.json') {
      if (data.feedStart !== details.feedStart || data.feedEnd !== details.feedEnd || !data.trips?.length) throw new Error('GTFS ferroviario y marcador no coinciden');
    } else if (name === 'po-official-source.json') {
      if (!data.source || !/^[a-f0-9]{64}$/.test(data.sha256)) throw new Error('Metadatos PO inválidos');
    } else if (name === 'po-data.json') {
      if (!data.routes?.length) throw new Error('PO sin recorridos');
    } else if (name === 'data.json') {
      if (!data.sheets?.length) throw new Error('Excel Metro sin hojas');
    } else if (name === 'efe-trips.json') {
      if (!Array.isArray(data.trips) || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) throw new Error('Datos EFE inválidos');
      details.efeDate = data.date;
    } else if (name === 'manifest.json') {
      if (data.start_url !== './' || !data.icons?.length) throw new Error('Manifest inválido');
    }
  } else if (/^\s*<!doctype html|^\s*<html/i.test(text)) {
    throw new Error('Se recibió una página en lugar de ' + name);
  }
}

async function downloadOfflinePackage(progress) {
  const previous = await offlineMetadata();
  const target = OFFLINE_SLOTS.find(name => name !== previous?.cacheName);
  await caches.delete(target);
  const cache = await caches.open(target);
  const details = {bytes: 0};
  try {
    for (const [index,file] of OFFLINE_FILES.entries()) {
      await withFreshResponse(file, async response => {
        const bytes = await response.clone().arrayBuffer();
        await checkOfflineAsset(file, bytes, details);
        await cache.put(offlineURL(file), response);
        details.bytes += bytes.byteLength;
      });
      progress(index + 1, OFFLINE_FILES.length);
    }
    // DTPM o Pages pueden publicar mientras se descarga. No certificar una
    // instantánea de dos revisiones diferentes.
    for (const [file, expected] of [['gtfs-source.json', details.marker], ['./', details.home]]) {
      if (await withFreshResponse(file, response => response.text()) !== expected) throw new Error('Datos actualizados durante la descarga');
    }
    const files = new Set((await cache.keys()).map(request => request.url));
    if (!OFFLINE_URLS.every(url => files.has(url))) throw new Error('Descarga incompleta');
    const meta = {
      version: APP_ASSET_VERSION, cacheName: target, savedAt: new Date().toISOString(),
      feedVersion: details.feedVersion, feedStart: details.feedStart, feedEnd: details.feedEnd,
      efeDate: details.efeDate, bytes: details.bytes, total: OFFLINE_FILES.length
    };
    // Único punto de confirmación. Se conserva cualquier paquete previo si falla.
    await (await caches.open(CACHE)).put(OFFLINE_KEY, new Response(JSON.stringify(meta), {
      headers: {'Content-Type': 'application/json'}
    }));
    if (previous?.cacheName) await caches.delete(previous.cacheName).catch(() => {});
    return meta;
  } catch (error) {
    await caches.delete(target).catch(() => {});
    throw error;
  }
}

self.addEventListener('message', event => {
  const port = event.ports?.[0], data = event.data;
  if (!port || !['offline-status','offline-download'].includes(data?.type)) return;
  const send = message => { try { port.postMessage(message); } catch { /* Cliente cerrado. */ } };
  if (data.version !== APP_ASSET_VERSION) {
    send({type:'version-mismatch'});
    return;
  }
  if (data.type === 'offline-status') {
    event.waitUntil(offlineStatus().then(meta => send({type:'status',meta})));
    return;
  }
  if (offlineDownloading) { send({type:'busy'}); return; }
  offlineDownloading = true;
  event.waitUntil((async () => {
    try {
      send({type:'progress',completed:0,total:OFFLINE_FILES.length});
      const meta = await downloadOfflinePackage((completed,total)=>send({type:'progress',completed,total}));
      send({type:'complete',meta});
    } catch (error) {
      send({type:'error',reason:error?.name==='QuotaExceededError'?'storage':'download',meta:await offlineStatus()});
    } finally {
      offlineDownloading = false;
    }
  })());
});
