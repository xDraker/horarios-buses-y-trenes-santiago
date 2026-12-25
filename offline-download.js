// Descarga voluntaria de datos y recursos propios, a través del service worker.
(() => {
  const button = document.getElementById('downloadOffline');
  const panel = document.getElementById('offlineDownloadInfo');
  const status = document.getElementById('offlineStatus');
  const progress = document.getElementById('offlineProgress');
  const progressText = document.getElementById('offlineProgressText');
  if (!button || !panel || !status || !progress || !progressText) return;
  const version = new URL(document.currentScript.src).searchParams.get('v');
  const supported = 'serviceWorker' in navigator && 'caches' in window && 'MessageChannel' in window;
  let busy = false, saved = null;
  button.hidden = false;
  const today = () => globalThis.TransitClock.santiagoNow().date;
  const dateLabel = value => value ? value.split('-').reverse().join('/') : 'sin fecha';
  const formatBytes = bytes => new Intl.NumberFormat('es-CL',{maximumFractionDigits:1}).format(bytes / 1000000) + ' MB';
  const show = text => {
    panel.hidden = false;
    button.setAttribute('aria-expanded','true');
    status.textContent = text;
  };
  const isExpired = () => saved && today() > saved.feedEnd;
  const isFuture = () => saved && today() < saved.feedStart;
  function describe() {
    return 'Descarga completa ('+formatBytes(saved.bytes)+'). GTFS '+saved.feedVersion+
      ': '+dateLabel(saved.feedStart)+' al '+dateLabel(saved.feedEnd)+
      '; EFE: '+dateLabel(saved.efeDate)+'.';
  }
  function refreshButton() {
    button.textContent = busy ? 'Descargando…' : saved ? 'Actualizar offline' : 'Descargar offline';
    button.disabled = busy || navigator.onLine === false;
    button.setAttribute('aria-busy', String(busy));
  }
  function showSaved() {
    if (saved) {
      const prefix = navigator.onLine === false ? 'Sin conexión. ' : '';
      show(prefix + describe() + (isExpired() ? ' GTFS vencido; actualiza con conexión.' : isFuture() ? ' El GTFS aún no entra en vigencia.' : ''));
    } else if (navigator.onLine === false) {
      show('Sin conexión. No hay una descarga completa; pueden quedar datos consultados anteriormente.');
    } else if (!panel.hidden) {
      show('No hay una descarga completa guardada. Vuelve a descargar los horarios.');
    }
  }
  function workerReady() {
    if (!supported) return Promise.reject(new Error('unsupported'));
    return new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>reject(new Error('worker')),12000);
      navigator.serviceWorker.ready.then(registration=>{
        clearTimeout(timer);
        if (registration.active) resolve(registration.active);
        else reject(new Error('worker'));
      },error=>{clearTimeout(timer);reject(error);});
    });
  }
  async function request(type, onProgress) {
    const worker = await workerReady();
    return new Promise((resolve,reject)=>{
      const channel = new MessageChannel();
      let timer;
      const close = () => {clearTimeout(timer);channel.port1.close();};
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(()=>{close();reject(new Error('worker'));},type==='offline-status'?5000:90000);
      };
      channel.port1.onmessage = event => {
        const message = event.data;
        if (message?.type === 'progress') {
          arm();
          if (onProgress) onProgress(message);
        } else {
          close();
          resolve(message);
        }
      };
      arm();
      try { worker.postMessage({type,version},[channel.port2]); }
      catch(error) {close();reject(error);}
    });
  }
  async function inspect() {
    if (busy || !supported) return;
    try {
      const response=await request('offline-status');
      if (busy || response?.type!=='status') return;
      saved=response.meta;
      refreshButton();
      if (navigator.onLine===false || isExpired() || isFuture() || !panel.hidden) showSaved();
    } catch { /* The initial view remains compact; report failure on demand. */ }
  }
  button.addEventListener('click',async()=>{
    if (busy || navigator.onLine===false) return;
    if (!supported) { show('Este navegador no permite preparar la descarga sin conexión.'); return; }
    busy=true;refreshButton();
    show('Descargando horarios y tablas (aprox. 20 MB). Mantén abierta la aplicación.');
    progress.hidden=false;progressText.hidden=false;
    progress.removeAttribute('value');progressText.textContent='Preparando…';
    let checkedWorker=false;
    try {
      const handshake=await request('offline-status');
      if (handshake?.type!=='status') {
        show('La aplicación necesita actualizarse. Cierra y vuelve a abrir todas sus pestañas antes de descargar.');
        return;
      }
      checkedWorker=true;
      saved=handshake.meta;
      const response=await request('offline-download',({completed,total})=>{
        progress.max=total;progress.value=completed;
        progressText.textContent=completed+' de '+total+' archivos';
      });
      if (response?.type==='complete') {
        saved=response.meta;
        showSaved();
      } else if (response?.type==='error') {
        saved=response.meta;
        const message=response.reason==='storage'?'No hay espacio suficiente para descargar todos los archivos.':'No se pudo completar la descarga. Revisa tu conexión e inténtalo de nuevo.';
        show(message+(saved?' Se conserva la descarga anterior.':''));
      } else if (response?.type==='busy') {
        show('Ya hay una descarga en curso en otra pestaña.');
      } else {
        show('La aplicación necesita actualizarse. Cierra y vuelve a abrir todas sus pestañas antes de descargar.');
      }
    } catch {
      show(checkedWorker?'No se pudo confirmar la descarga. Revisa tu conexión e inténtalo de nuevo.':'No se pudo preparar la descarga. Recarga la aplicación o cierra y vuelve a abrir sus pestañas.');
    } finally {
      busy=false;progress.hidden=true;progressText.hidden=true;refreshButton();
    }
  });
  window.addEventListener('online',()=>{refreshButton();inspect();});
  window.addEventListener('offline',()=>{refreshButton();if(!busy)showSaved();});
  // Revisar el espacio real en Cache Storage cada vez que se vuelve a la PWA.
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)inspect();});
  refreshButton();
  if(navigator.onLine===false)showSaved();
  if(supported)inspect();
})();
