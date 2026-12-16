(() => {
  'use strict';
  const panel = document.getElementById('visitorStats');
  const site = panel?.dataset.goatcounterSite;
  if (location.origin !== 'https://horariosbustrenmetrostgo.runs-on.dev'
      || !['/', '/index.html'].includes(location.pathname)
      || !site || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(site)
      || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1'
      || panel.dataset.visitorStarted) return;
  panel.dataset.visitorStarted = '1';
  const base = 'https://' + site + '.goatcounter.com';
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = base + '/count';
  script.dataset.goatcounterSettings = JSON.stringify({no_onload: true, no_events: true});
  let counted = false;
  script.addEventListener('load', () => {
    if (counted) return;
    counted = true;
    window.goatcounter?.count?.({path: '/', referrer: '', title: 'Horarios de Buses y Trenes en Santiago'});
  }, {once: true});
  document.head.appendChild(script);

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const day = ['year', 'month', 'day'].map(key => parts.find(part => part.type === key).value).join('-');
  async function read(id, suffix) {
    try {
      const response = await fetch(base + '/counter/TOTAL.json' + suffix, {
        credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      if (!response.ok) return;
      const {count} = await response.json();
      if (!(Number.isSafeInteger(count) && count >= 0)
          && !(typeof count === 'string' && /^\d[\d.,\s]*$/.test(count))) return;
      document.getElementById(id).textContent = String(count);
      panel.hidden = false;
    } catch {
      // Statistics are optional; do not interfere with transport.
    }
  }
  void read('visitorTotal', '');
  void read('visitorToday', '?start=' + day + '&end=' + day);
})();
