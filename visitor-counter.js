(() => {
  'use strict';
  const panel = document.getElementById('visitorStats');
  const site = panel?.dataset.goatcounterSite;
  if (location.origin !== 'https://horariosbustrenmetrostgo.runs-on.dev'
      || !['/', '/index.html'].includes(location.pathname)
      || !site || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(site)
      || window.top !== window.self || document.prerendering
      || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1'
      || panel.dataset.visitorStarted) return;
  panel.dataset.visitorStarted = '1';
  const base = 'https://' + site + '.goatcounter.com';
  const page = '/horarios-santiago/inicio';
  const options = {credentials: 'omit', referrerPolicy: 'no-referrer'};
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(6000) : undefined;
  // API de píxel documentada: sin JS de terceros ni parámetros de navegación.
  void fetch(base + '/count?' + new URLSearchParams({p: page}), {
    ...options, mode: 'no-cors', cache: 'no-store', signal,
  }).catch(() => {});
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const day = ['year', 'month', 'day'].map(key => parts.find(part => part.type === key).value).join('-');
  async function read(id, suffix) {
    try {
      const response = await fetch(base + '/counter/' + encodeURIComponent(page) + '.json' + suffix, {
        ...options, signal,
      });
      if (!response.ok) return;
      const {count} = await response.json();
      if (!(Number.isSafeInteger(count) && count >= 0)
          && !(typeof count === 'string' && /^\d[\d.,\s]*$/.test(count) && count.length <= 32)) return;
      document.getElementById(id).textContent = String(count);
      panel.hidden = false;
    } catch {
      // Statistics are optional; do not interfere with transport.
    }
  }
  void read('visitorTotal', '');
  void read('visitorToday', '?start=' + day + '&end=' + day);
})();
