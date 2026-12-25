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
  // Mantener un límite también en navegadores sin AbortSignal.timeout().
  let signal;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    signal = AbortSignal.timeout(6000);
  } else if (typeof AbortController !== 'undefined') {
    const controller = new AbortController();
    signal = controller.signal;
    setTimeout(() => controller.abort(), 6000);
  }
  // API de píxel documentada: sin JS de terceros ni parámetros de navegación.
  void fetch(base + '/count?' + new URLSearchParams({p: page}), {
    ...options, mode: 'no-cors', cache: 'no-store', signal,
  }).catch(() => {});
  // The public counter accepts date-only UTC bounds. An end date equal
  // to the start cuts off the day's later hours at 00:00 UTC.
  const day = new Date().toISOString().slice(0, 10);
  // This exclusive path was activated on Dec 19, 2026 (UTC).
  // An explicit earlier lower bound avoids the stale unbounded lookup.
  const firstDay = '2026-12-18';
  async function read(id, suffix) {
    const metric = document.getElementById(id);
    if (!metric) return;
    try {
      const response = await fetch(base + '/counter/' + encodeURIComponent(page) + '.json' + suffix, {
        ...options, signal,
      });
      if (response.ok) {
        const {count} = await response.json();
        const validNumber = Number.isSafeInteger(count) && count >= 0;
        const validText = typeof count === 'string' && count.length <= 32
          && /^(?:\d+|\d{1,3}([., \u00a0\u202f])\d{3}(?:\1\d{3})*)$/.test(count);
        if (validNumber || validText) {
          metric.textContent = String(count);
          metric.dataset.visitorState = 'available';
          panel.hidden = false;
          return;
        }
      }
    } catch {
      // La métrica es opcional y no afecta al resto de la página.
    }
    metric.textContent = 'Sin datos';
    metric.dataset.visitorState = 'unavailable';
    // Si fallan ambas lecturas, el panel sigue oculto.
  }
  void read('visitorTotal', '?start=' + firstDay);
  void read('visitorToday', '?start=' + day);
})();
