const {selectMode}=require('./helpers/navigation.cjs');
// First/last buses: replay a compact extract of V171.20261114, or the full feed locally.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const baseline = process.env.BUS_CHRISTMAS_BASE_APP;
const holiday = '2026-12-25';
const fixture = gzipSync(JSON.stringify({
  r: [['G37', 'Estacion San Bernardo - El Romeral'], ['G15', '(M) La Cisterna - Santo Tomas']],
  d: ['El Romeral', 'Santo Tomas'],
  v: ['D', 'F', 'L', 'S', 'V'],
  c: Object.fromEntries([
    ['D', [0, 0, 0, 0, 0, 0, 1]],
    ['F', [0, 0, 0, 0, 0, 0, 0]],
    ['L', [1, 1, 1, 1, 1, 0, 0]],
    ['S', [0, 0, 0, 0, 0, 1, 0]],
    ['V', [0, 0, 0, 0, 1, 0, 0]]
  ].map(([id, days]) => [id, {start:'20261114', end:'20261231', days}])),
  e: {'20261225':{D:1,F:1,L:2}},
  m: {feedStart:'2026-11-14',feedEnd:'2026-12-31'},
  s: [
    ['PG741','Est. San Bernardo','',null,null,[0,2,3].map(i => [0,0,i,23400,82800,25200,32400,82800,82800])],
    ['PG212','(M) La Cisterna','',null,null,[2,3].map(i => [1,1,i,18000,85500,19800,19800,85200,85200])]
  ]
}));
const types = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'};
const serve = http.createServer((req, res) => {
  const url = new URL(req.url,'http://127.0.0.1');
  const [, version, ...parts] = url.pathname.split('/');
  const asset = parts.join('/') || 'index.html';
  if (asset === 'bus-data.json.gz' && process.env.BUS_CHRISTMAS_REAL_FEED !== '1') {
    res.end(fixture);
    return;
  }
  const railFixture = asset === 'gtfs-data.json' && process.env.BUS_CHRISTMAS_REAL_FEED !== '1';
  const file = asset === 'app.js' && version === 'baseline' ? baseline
    : path.resolve(root, railFixture ? 'tests/fixtures/metro-navidad-v171.json' : asset);
  if (!file || (file !== baseline && !file.startsWith(root + path.sep)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {'Content-Type':types[path.extname(asset)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});
const dates = ['2026-12-24', holiday, '2026-12-26', '2026-12-27'];
async function readPage(browser, origin, version, width) {
  const context = await browser.newContext({serviceWorkers:'block',viewport:{width,height:820}});
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const field = id => page.locator('#' + id);
    await page.goto(origin + '/' + version + '/', {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => !document.querySelector('#searchRoute').disabled);
    await selectMode(page,'bus');
    await page.waitForFunction(() => typeof busData !== 'undefined' && Boolean(busData));
    // El fixture V171 caduca el 31/12/2026; fijar una fecha de su rango
    // antes de buscar el servicio para que el filtro de paradero sea visible.
    await field('busDate').fill(dates[0]);
    await field('busSearchMode').selectOption('service');
    await field('busSearchInput').fill('G37');
    await field('busStopFilterInput').fill('PG741');
    function busRow(destination, stop) {
      return page.locator('#busResults tbody tr')
        .filter({has:page.locator('td:nth-child(2)', {hasText:destination})})
        .filter({has:page.locator('td:nth-child(4)', {hasText:stop})});
    }
    const timings = [];
    for (const date of dates) {
      await field('busDate').fill(date);
      const row = busRow(/^El Romeral$/i, /^PG741$/i);
      const times = [];
      for (const departure of ['first','last']) {
        await field('busDepartureMode').selectOption(departure);
        times.push(await row.locator('.bus-time').innerText());
      }
      timings.push(times);
    }
    await field('busDate').fill(holiday);
    await field('busSearchInput').fill('G15');
    await field('busStopFilterInput').fill('PG212');
    for (const departure of ['first','last']) {
      await field('busDepartureMode').selectOption(departure);
      assert.equal(await busRow(/^Santo Tomas$/i, /^PG212$/i).count(), 0, 'do not add missing holiday trips');
    }
    assert.deepEqual(errors, []);
    return {timings, note:await field('busCalendarNote').innerText()};
  } finally {
    await context.close();
  }
}
(async () => {
  await new Promise(resolve => serve.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true, ...(process.env.CHROMIUM_BIN ? {executablePath:process.env.CHROMIUM_BIN} : {})});
    const origin = 'http://127.0.0.1:' + serve.address().port;
    for (const width of [390,1280]) {
      const candidate = await readPage(browser,origin,'candidate',width);
      assert.deepEqual(candidate.timings, [
        ['06:30:00','23:00:00'], ['09:00:00','23:00:00'],
        ['07:00:00','23:00:00'], ['09:00:00','23:00:00']
      ]);
      assert.match(candidate.note, /Navidad: se usan horarios estimados de domingo y festivos/);
      if (baseline) {
        const control = await readPage(browser,origin,'baseline',width);
        assert.deepEqual(control.timings[1], ['06:30:00','23:00:00']);
        for (const i of [0,2,3]) assert.deepEqual(candidate.timings[i],control.timings[i]);
      }
      console.log('Chromium ' + width + ' px: G37 festivo, fechas vecinas sin cambios y G15 sin salidas inventadas.');
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => serve.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
