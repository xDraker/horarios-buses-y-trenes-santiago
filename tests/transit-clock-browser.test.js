const {selectMode}=require('./helpers/navigation.cjs');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  // Chrome cannot contact external providers even through a service worker.
  const browser = await chromium.launch({
    headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const origin = 'http://127.0.0.1:4173';
    const errors = [];
    const external = [];
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(new URL(route.request().url()).hostname);
      return route.abort();
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-12-19T14:36:31Z'));
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    const scripts = await page.locator('script[src]').evaluateAll(elements => elements.map(element => element.src));
    const clock = scripts.find(url => new URL(url).pathname.endsWith('/transit-clock.js'));
    const app = scripts.find(url => new URL(url).pathname.endsWith('/app.js'));
    assert.ok(clock && app && scripts.indexOf(clock) < scripts.indexOf(app));
    assert.ok(new URL(clock).searchParams.get('v'));
    assert.ok(new URL(app).searchParams.get('v'));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(async ([clockURL, appURL, homeURL]) =>
      Boolean(await caches.match(clockURL) && await caches.match(appURL) && await caches.match(homeURL)),
    [clock, app, origin + '/']);
    const snapshot = async () => {
      await page.waitForFunction(() => document.querySelector('#gtfsSource').textContent.startsWith('GTFS '));
      await selectMode(page,'planner');
      await page.waitForFunction(()=>!document.querySelector('#searchRoute').disabled);
      return page.evaluate(() => ({
        plannerTime: document.querySelector('#plannerTime').value,
        santiago: globalThis.TransitClock.santiagoNow(new Date('2026-12-19T15:00:00Z')),
        overnight: globalThis.TransitClock.formatTime(90930)
      }));
    };
    const online = await snapshot();
    assert.deepEqual(online, {
      plannerTime: '11:36', santiago: { date: '2026-12-19', seconds: 43200 }, overnight: '01:15 (+1 día)'
    });
    await page.waitForFunction(async()=>!!await caches.match('gtfs-data.json'));
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.deepEqual(await snapshot(), online);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log('transit-clock: orden de scripts, reloj y recarga PWA sin conexión OK');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
