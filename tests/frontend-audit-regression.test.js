const {chooseTheme}=require('./helpers/theme.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const browsers = require('playwright');
const {selectMode} = require('./helpers/navigation.cjs');

const site = process.env.TEST_SITE_URL || 'http://127.0.0.1:4173/';
const engine = process.env.TEST_ENGINE || 'chromium';
const widths = [320,375,376,390,412,430,600,601,768,1024,1280,1440];
const modes = ['arrivals','daily','po','planner','last','bus','sheets','redts','avisos'];
const workbook = JSON.parse(zlib.gunzipSync(Buffer.from(
  fs.readFileSync('redts-data.json.gz.b64','utf8').trim(),'base64')));
const rows = workbook.sheets[0].rows;
const canonical = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const headers = ['codigousuarioservicio','codigousuario','codigoservicio','codigodeservicio'];
const header = rows.findIndex(row => row.some(cell => headers.includes(canonical(cell.v))));
assert.ok(header >= 0);
const codeCol = rows[header].findIndex(cell => headers.includes(canonical(cell.v)));
const expected = (q, exact) => rows.slice(header+1).filter(row => {
  const code = String(row[codeCol]?.v ?? '').toUpperCase().replace(/\s/g,'');
  return /^[A-Z0-9]+$/.test(code) && (exact ? code === q : code.includes(q));
}).length;
const physicalRecordCount = expected('',false);

async function screenshot(page,name) {
  if (!process.env.EVIDENCE_DIR) return;
  fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,engine+'-'+name+'.png'),animations:'disabled'});
}

async function overflow(page) {
  return page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
}

async function verifyRed(page) {
  const count=page.locator('#redtsResultCount');
  await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
  if(await page.locator('#redtsSpecialField').isVisible())await page.locator('#redtsSpecialDate').selectOption('');
  assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
  assert.equal(await page.evaluate(()=>redtsSelectedDay===redtsAutomaticDay()),true);
  // Este oráculo usa todos los días del PO ordinario, no el día automático.
  await page.locator('#redtsDaySelect').selectOption('todos');
  for(const [query,exact,want] of [
    ['211',false,expected('211',false)],['211',true,expected('211',true)],
    ['211c',false,expected('211C',false)],['21:15',false,0]
  ]){
    await page.locator('#redtsExactSearch').setChecked(exact);
    await page.locator('#redtsSearchInput').fill(query);
    assert.equal(await count.innerText(),want+' de '+physicalRecordCount+' registros');
    assert.ok(await page.locator('#redtsTableWrap th[scope=col]').first().isVisible());
    assert.equal(await overflow(page),0);
  }
  await page.locator('#redtsSearchInput').fill('211');
  // A03: inspect the same data and provenance before and after a theme change.
  const source=page.locator('#redtsSourceDisclosure'),summary=page.locator('#redtsScheduleSummary');
  assert.match(await summary.innerText(),/Horario ordinario/);
  assert.equal(await source.evaluate(e=>e.open),false);
  const rowsBefore=await page.locator('#redtsTableWrap tr:not([hidden])').allTextContents();
  await source.locator('summary').focus();await page.keyboard.press('Enter');
  assert.ok(await page.locator('#redtsSourceDetails').isVisible());
  assert.match(await page.locator('#redtsSourceDetails').innerText(),/tabla Excel de RED Movilidad.*no acredita la vigencia/s);
  const theme=await page.locator('html').getAttribute('data-theme');
  const preference=await page.locator('html').getAttribute('data-theme-preference');
  await chooseTheme(page,theme==='light'?'dark':'light');
  assert.notEqual(await page.locator('html').getAttribute('data-theme'),theme);
  assert.equal(await source.evaluate(e=>e.open),true);
  assert.deepEqual(await page.locator('#redtsTableWrap tr:not([hidden])').allTextContents(),rowsBefore);
  assert.equal(await overflow(page),0);
  await chooseTheme(page,preference);
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  await source.locator('summary').click();
  assert.equal(await page.locator('#redtsSourceDetails').isVisible(),false);
}

async function verifyMetro(page) {
  await page.locator('#tableWrap table').waitFor({timeout:30000});
  await page.locator('#sheetSelect').selectOption('0');
  await page.locator('#searchInput').fill('Héroes');
  assert.match(await page.locator('#tableWrap').innerText(),/Los Héroes/);
  assert.ok(await page.locator('#tableWrap th[scope=col]').first().isVisible());
  const broken = await page.locator('#tableWrap td[headers]').evaluateAll(cells =>
    cells.filter(cell=>!cell.closest('tr').hidden).flatMap(cell=>
      cell.getAttribute('headers').split(/\s+/).filter(id=>{
        const head=document.getElementById(id);
        return !head||head.tagName!=='TH'||head.closest('tr').hidden;
      })));
  assert.deepEqual(broken,[]);
}


const methodNotes={
  arrivals:['arrivalMethodDisclosure','¿Cómo interpretar los datos?',/no representan la ubicación ni el retraso real/],
  daily:['dailyMethodDisclosure','Horarios programados GTFS / EFE',/00:00 y las 23:59/],
  planner:['plannerMethodDisclosure','¿Cómo se calculan las conexiones?',/pickup_type y drop_off_type/],
  last:['lastMethodDisclosure','¿Cómo se calculan las primeras y últimas salidas?',/no es una hora exacta confirmada/]
};
async function verifyMethod(page,mode){
  const [id,title,body]=methodNotes[mode];
  const note=page.locator('#'+id),summary=note.locator('summary'),text=note.locator('p');
  assert.equal(await note.evaluate(e=>e.open),false);
  assert.equal(await text.isVisible(),false);
  assert.equal(await summary.locator('strong').innerText(),title);
  assert.ok(await summary.locator('.sources-show').isVisible());
  const targetSize=await summary.evaluate(el=>({height:el.getBoundingClientRect().height,minHeight:getComputedStyle(el).minHeight,width:innerWidth}));
  assert.ok(targetSize.height>=44,JSON.stringify({mode,...targetSize}));
  const collapsed=await note.boundingBox();
  await summary.focus();await page.keyboard.press('Enter');
  assert.equal(await note.evaluate(e=>e.open),true);
  assert.equal(await text.isVisible(),true);
  assert.match(await text.innerText(),body);
  assert.ok(await summary.locator('.sources-hide').isVisible());
  assert.ok((await note.boundingBox()).height>collapsed.height);
  assert.equal(await overflow(page),0);
  await summary.click();
  assert.equal(await note.evaluate(e=>e.open),false);
  assert.equal(await text.isVisible(),false);
  assert.ok(await summary.locator('.sources-show').isVisible());
}

async function runMatrix(browser) {
  for(const width of widths) {
    const ctx=await browser.newContext({
      viewport:{width,height:width<=430?844:900},
      timezoneId:'America/Santiago',serviceWorkers:'block'
    });
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*',route=>route.request().url().startsWith(site)?route.continue():route.abort());
    try{
      await page.clock.install({time:new Date('2026-12-24T20:30:00Z')});
      await page.goto(site,{waitUntil:'domcontentloaded'});
      assert.match(await page.locator('#arrivalResults').innerText(),/código de parada.*PA1/i);
      assert.equal(await page.locator('.mode-button').count(),9);
      const home = await page.evaluate(()=>{
        const nav=document.querySelector('.mode-switch'),cta=document.querySelector('#searchArrivals');
        const buttons=[...nav.querySelectorAll('button')].filter(b=>b.getClientRects().length);
        return {navHeight:Math.round(nav.getBoundingClientRect().height),ctaBottom:Math.round(cta.getBoundingClientRect().bottom),
          viewport:innerHeight,tap:Math.round(Math.min(...buttons.map(b=>b.getBoundingClientRect().height)))};
      });
      assert.ok(home.ctaBottom<=home.viewport,JSON.stringify(home));
      assert.ok(home.tap>=44,JSON.stringify(home));
      const labels=await page.locator('.category-row > button > span').evaluateAll(nodes=>nodes.map(el=>{
        const range=document.createRange();range.selectNodeContents(el);
        const text=range.getBoundingClientRect(),button=el.closest('button').getBoundingClientRect();
        return {label:el.textContent,size:parseFloat(getComputedStyle(el).fontSize),fits:text.left>=button.left-1&&text.right<=button.right+1};
      }));
      assert.equal(labels.length,5);
      assert.ok(labels.every(label=>label.size>=12&&label.fits),JSON.stringify(labels));
      if([390,1440].includes(width))await screenshot(page,'home-'+width);
      for(const mode of modes) {
        await selectMode(page,mode);
        assert.ok(await page.locator('#'+mode+'Panel').isVisible());
        assert.equal(await page.locator('.mode-button[aria-pressed=true]').count(),1);
        assert.equal(await page.locator('.mode-button[aria-pressed=true]').getAttribute('data-mode'),mode);
        for(const other of modes.filter(x=>x!==mode))assert.ok(!(await page.locator('#'+other+'Panel').isVisible()));
        assert.equal(await overflow(page),0,engine+' '+width+' '+mode);
        if(methodNotes[mode])await verifyMethod(page,mode);
        if ([320,390,1440].includes(width) && mode==='sheets')await verifyMetro(page);
        if ([320,390,1440].includes(width) && mode==='redts')await verifyRed(page);
        if (width===390 && ['sheets','redts'].includes(mode))await screenshot(page,mode+'-'+width);
      }
      if(width===390){
        await selectMode(page,'arrivals');
        const note=page.locator('#arrivalMethodDisclosure');
        await note.locator('summary').click();
        await selectMode(page,'daily');
        assert.equal(await page.locator('#dailyMethodDisclosure').evaluate(e=>e.open),false);
        await selectMode(page,'arrivals');
        assert.equal(await note.evaluate(e=>e.open),true);
        await note.locator('summary').click();
      }
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({engine,version:browser.version(),width,panels:modes.length,...home}));
    } finally { await ctx.close(); }
  }
}

async function verifyOffline(browser) {
  // Real service worker lifecycle on the local secure context (not an installed iPhone).
  const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'America/Santiago'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',route=>route.request().url().startsWith(site)?route.continue():route.abort());
  try{
    await page.goto(site,{waitUntil:'load'});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:30000});
    await page.reload({waitUntil:'load'});
    await selectMode(page,'redts');
    await verifyRed(page);
    await page.waitForFunction(async()=>{
      const names=await caches.keys();
      if(!names.some(x=>x.startsWith('horarios-')))return false;
      const keys=await (await caches.open(names.find(x=>x.startsWith('horarios-')))).keys();
      return ['redts-data.json.gz.b64','app.js','styles.css'].every(file=>keys.some(k=>new URL(k.url).pathname.endsWith('/'+file)))&&keys.some(k=>new URL(k.url).pathname==='/');
    },null,{timeout:30000});
    await ctx.setOffline(true);
    await page.reload({waitUntil:'domcontentloaded'});
    if(!(await page.locator('#redtsPanel').isVisible()))await selectMode(page,'redts');
    await verifyRed(page);
    for(const mode of Object.keys(methodNotes)){await selectMode(page,mode);await verifyMethod(page,mode);}
    assert.deepEqual(errors,[]);
    console.log(engine+': caché real y tabla RED operativa sin red');
  } finally { await ctx.close(); }
}

(async()=>{
  assert.ok(['chromium','firefox','webkit'].includes(engine));
  const browser=await browsers[engine].launch(engine==='chromium'&&process.env.TEST_BROWSER_PATH?
    {executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{await runMatrix(browser);if(engine==='chromium')await verifyOffline(browser);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
