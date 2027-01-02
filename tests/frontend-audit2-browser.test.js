'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const marker=JSON.parse(fs.readFileSync('gtfs-source.json'));
const rail=JSON.parse(fs.readFileSync('gtfs-data.json'));
const efe=JSON.parse(fs.readFileSync('efe-trips.json'));
const bus=JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync('bus-data.json.gz'))).m;
const workbook=JSON.parse(fs.readFileSync('data.json'));
const dateFmt=s=>{const x=String(s).replaceAll('-','');return x.slice(6)+'/'+x.slice(4,6)+'/'+x.slice(0,4);};
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
 try{
  const context=await browser.newContext({viewport:{width:320,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],hits=[];page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',r=>{const url=r.request().url();if(!url.startsWith(site))return r.abort();hits.push(new URL(url).pathname);return r.continue()});
  // Verify that a declared metadata marker is not the label of a loaded rail or bus dataset.
  let markerHits=0;
  await page.route('**/gtfs-source.json',r=>{markerHits++;return r.fulfill({json:{...marker,version:'V-MARKER-FIXTURE'}});});
  await page.clock.setFixedTime(new Date('2026-12-28T07:30:00-03:00'));
  await page.goto(site,{waitUntil:'domcontentloaded'});
  await page.locator('#sourcesCoverage summary').click();
  await page.waitForFunction(()=>document.querySelector('#railFeedCoverage').textContent.includes('V-MARKER-FIXTURE'));
  assert.match(await page.locator('#railFeedCoverage').innerText(),/GTFS ferroviario \(metadatos\)/);
  assert.equal(await page.locator('#busFeedCoverage').innerText(),'GTFS de buses (metadatos): V-MARKER-FIXTURE · '+dateFmt(marker.feedStart)+' a '+dateFmt(marker.feedEnd));
  assert.equal(markerHits,1,'El marcador interceptado se solicita una sola vez.');
  await page.waitForFunction(date=>document.querySelector('#efeFeedCoverage')?.textContent.includes(date),dateFmt(efe.date));
  assert.match(await page.locator('#efeFeedCoverage').innerText(),new RegExp('EFE: horarios para '+dateFmt(efe.date)));
  assert.equal(hits.filter(x=>x.endsWith('/efe-trips.json')).length,1);
  assert.equal(hits.filter(x=>x.endsWith('/bus-data.json.gz')).length,0);
  assert.doesNotMatch(await page.locator('main').innerText(),/V171\.20261114/);
  assert.doesNotMatch(await page.locator('#busCalendarNote').textContent(),/14 de noviembre|31 de diciembre de 2026/);
  await selectMode(page,'daily');await page.waitForFunction(()=>!!gtfs);
  assert.equal(await page.locator('#railFeedCoverage').innerText(),'GTFS ferroviario: '+rail.version+' · '+dateFmt(rail.feedStart)+' a '+dateFmt(rail.feedEnd));
  assert.equal(hits.filter(x=>x.endsWith('/efe-trips.json')).length,1,'EFE reutiliza la solicitud del pie');
  assert.match(await page.locator('#busFeedCoverage').innerText(),/GTFS de buses \(metadatos\): V-MARKER-FIXTURE/);
  assert.equal(markerHits,1,'El modo ferroviario reutiliza el marcador.');
  await page.locator('#dailyMode').selectOption('metro');
  await page.locator('#dailyStation').fill('Baquedano');
  await page.locator('#dailyDate').fill('2026-12-28');
  await page.locator('#dailyFromNow').uncheck();
  await page.locator('#dailySearch').click();
  await page.locator('#dailyResults tbody tr').first().waitFor();
  if(rail.version==='V173.20261226'&&await page.evaluate(()=>gtfs.l5ExpressAdjustment==='estimated')){
   assert.doesNotMatch(await page.locator('#dailyResults .other-routes').first().innerText(),/estimaciones/);
   assert.doesNotMatch(await page.locator('#dailyResults tbody').innerText(),/Estimado · ajuste L5/);
   assert.doesNotMatch(await page.locator('#dailyResults').innerText(),/cambio de paradas/);
   await page.locator('#dailyExpress').uncheck();
   assert.doesNotMatch(await page.locator('#dailyResults .other-routes').first().innerText(),/estimaciones/);
   assert.doesNotMatch(await page.locator('#dailyResults tbody').innerText(),/Estimado · ajuste L5/);
   await selectMode(page,'arrivals');await page.locator('#arrivalMode').selectOption('metro');
   await page.locator('#arrivalQuery').fill('Pedrero');await page.locator('#searchArrivals').click();
   await page.locator('#arrivalResults tbody tr').first().waitFor();
   assert.match(await page.locator('#arrivalResults .arrival-operational').innerText(),/Horarios programados y estimaciones/);
  }
  await selectMode(page,'bus');await page.waitForFunction(()=>!!busData,null,{timeout:60000});
  assert.equal(await page.locator('#busFeedCoverage').innerText(),'GTFS de buses: '+bus.source+' · '+dateFmt(bus.feedStart)+' a '+dateFmt(bus.feedEnd));
  assert.equal(await page.locator('#railFeedCoverage').innerText(),'GTFS ferroviario: '+rail.version+' · '+dateFmt(rail.feedStart)+' a '+dateFmt(rail.feedEnd));
  await page.evaluate(()=>showBusGtfsCoverage({source:'V-BUS-FIXTURE',feedStart:'20270101',feedEnd:'20270201'}));
  assert.equal(await page.locator('#busFeedCoverage').innerText(),'GTFS de buses: V-BUS-FIXTURE · 01/01/2027 a 01/02/2027');
  assert.match(await page.locator('#railFeedCoverage').innerText(),new RegExp(rail.version.replaceAll('.','\\.')));
  await page.evaluate(()=>showBusGtfsCoverage({source:'V-LATE-MARKER',feedStart:'20260101',feedEnd:'20260102'},false,false));
  await page.evaluate(()=>showBusGtfsCoverage(null,true));
  assert.match(await page.locator('#busFeedCoverage').innerText(),/V-BUS-FIXTURE/);
  await page.evaluate(()=>showBusGtfsCoverage(busData.m));
  await selectMode(page,'sheets');await page.locator('#tableWrap table').waitFor();
  let cases=0;
  for(const width of [320,375,390,600,601,1280]){
   await page.setViewportSize({width,height:844});
   for(const [index,sheet] of workbook.sheets.entries()){
    if(!sheet.name.startsWith('Combinaciones'))continue;
    await page.locator('#sheetSelect').selectOption(String(index));
    const geometry=await page.locator('#tableWrap table').evaluate(table=>{
      const rows=[...table.rows],title=rows[0].cells[0],rect=title.getBoundingClientRect();
      const words=title.textContent.trim().split(/\s+/);
      // CSS must not split the first word in the heading across lines.
      // Los símbolos decorativos no contienen texto: medir el nodo que contiene el título.
      const walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT);let textNode;
      while((textNode=walker.nextNode())&&!textNode.textContent.trim()){}
      if(!textNode)throw Error('Título sin nodo textual');
      const start=textNode.textContent.indexOf(words[0]);
      if(start<0)throw Error('Primera palabra no encontrada');
      const range=document.createRange();range.setStart(textNode,start);range.setEnd(textNode,start+words[0].length);
      return {title:title.textContent,colspan:title.colSpan,wordRects:range.getClientRects().length,
       titleWidth:rect.width,tableWidth:table.getBoundingClientRect().width,
       cellFonts:[...table.querySelectorAll('tbody td,tbody th')].map(c=>parseFloat(getComputedStyle(c).fontSize)),
       dataRows:rows.filter(r=>r.dataset.excelKind==='data').map(r=>Array.from(r.cells,c=>c.textContent)),
       globalOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
       localOverflow:table.parentElement.scrollWidth-table.parentElement.clientWidth};
    });
    assert.equal(geometry.title,sheet.rows[0][0].v);
    assert.equal(geometry.colspan,3,sheet.name);assert.equal(geometry.wordRects,1,sheet.name);
    assert.ok(Math.abs(geometry.titleWidth-geometry.tableWidth)<3,sheet.name);
    assert.equal(geometry.globalOverflow,0);if(width<=600){assert.ok(geometry.localOverflow<=1);assert.ok(geometry.cellFonts.every(x=>x===13));}
    assert.ok(geometry.dataRows.every(row=>row.length===3));
    cases++;
   }
  }
  assert.equal(await page.locator('#sheetsPanel .sub').innerText(),'Selecciona una línea o combinación y busca una estación.');
  await selectMode(page,'redts');
  assert.equal(await page.locator('#redtsPanel .sub').innerText(),'Busca un recorrido y selecciona el tipo de día.');
  assert.equal(await page.locator('#redtsPanel .sub').evaluate(e=>getComputedStyle(e).textWrap),'pretty');
  assert.deepEqual(errors,[]);
  console.log('Audit 2: independent rail/bus feed labels, lazy startup, L5 mixed source, '+cases+' combination sheet/width cases, words/semantic colspan and 13px mobile.');
  await context.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
