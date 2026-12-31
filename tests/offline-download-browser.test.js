const {chooseTheme}=require('./helpers/theme.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const browsers=require('playwright');
const engine=process.env.TEST_ENGINE||'chromium';
assert.ok(['chromium','firefox','webkit'].includes(engine));
const {selectMode}=require('./helpers/navigation.cjs');

const root=path.resolve(__dirname,'..');
const marker=JSON.parse(fs.readFileSync(path.join(root,'gtfs-source.json')));
const efe=JSON.parse(fs.readFileSync(path.join(root,'efe-trips.json')));
const assets=['gtfs-source.json','gtfs-data.json','bus-data.json.gz','po-data.json','po-official-source.json','po-special-data.json.gz','efe-trips.json','data.json','redts-data.json.gz.b64','redts-first-departures.json.gz.b64','gtfs-data.json.gz.b64'];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.gz':'application/gzip','.b64':'text/plain'};
const version=fs.readFileSync(path.join(root,'service-worker.js'),'utf8').match(/APP_ASSET_VERSION = '([^']+)'/)[1];
const requests=[],served=[];
let fail=null, badBody=null, staleLegal=false, originUnavailable=false, markerFlip=false, markerReads=0;
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  requests.push(u.pathname);
  if(originUnavailable){res.writeHead(503);return res.end('Origin unavailable');}
  const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if (rel===fail){res.writeHead(503);return res.end('Unavailable');}
  if (rel===badBody){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<html>missing</html>');}
  if(staleLegal&&rel==='aviso-legal.html'){
    res.writeHead(200,{'Content-Type':'text/html'});
    return res.end(fs.readFileSync(path.join(root,rel),'utf8').replace('theme.js?v='+version,'theme.js?v=stale'));
  }
  if(markerFlip&&rel==='gtfs-source.json'&&++markerReads>1){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({...marker,version:marker.version+'-changed'}));}
  const file=path.resolve(root,rel);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end('missing');}
  served.push(u.pathname);
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});
const plus=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const today=new Date().toISOString().slice(0,10);
const queryDate=today<marker.feedStart?marker.feedStart:today>marker.feedEnd?marker.feedEnd:today;

async function metadata(page) {
  return page.evaluate(async version=>{
    const cache=await caches.open('horarios-'+version);
    const response=await cache.match(new URL('__horarios_offline_package__',location.origin+'/').href);
    if(!response)return null;
    const meta=await response.json();
    const keys=(await (await caches.open(meta.cacheName)).keys()).map(k=>new URL(k.url).pathname+new URL(k.url).search);
    return {...meta,keys};
  },version);
}
async function ready(page) {
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  await page.locator('#downloadOffline').waitFor();
}
async function clickAndWait(page,text) {
  await page.locator('#downloadOffline').click();
  await page.waitForFunction(pattern=>new RegExp(pattern).test(document.querySelector('#offlineStatus')?.textContent||''),text.source,{timeout:180000});
  await page.waitForFunction(()=>!document.getElementById('downloadOffline').disabled);
}
async function assertData(page) {
  const sources=page.locator('#sourcesCoverage');
  if(!await sources.evaluate(el=>el.open))await sources.locator('summary').click();
  await selectMode(page,'daily');
  await page.locator('#dailyMode').selectOption('metro');
  await page.locator('#dailyStation').fill('Los Héroes');
  await page.locator('#dailyDate').fill(queryDate);
  await page.locator('#dailySearch').click();
  await page.locator('#dailyResults tbody tr').first().waitFor({timeout:30000});
  await page.locator('#dailyMode').selectOption('tren');
  await page.locator('#dailyStation').fill('Nos');
  await page.locator('#dailySearch').click();
  await page.locator('#dailyResults tbody tr').first().waitFor({timeout:30000});
  if(efe.trips.length){
    await page.locator('#dailyMode').selectOption('rancagua');
    await page.locator('#dailyDate').fill(efe.date);
    await page.locator('#dailyStation').fill('Estación Central');
    await page.locator('#dailySearch').click();
    await page.locator('#dailyResults tbody tr').first().waitFor({timeout:30000});
    assert.match(await page.locator('#dailyResults').innerText(),/EFE/i);
    assert.ok((await page.locator('#efeFeedCoverage').innerText()).includes(efe.date.split('-').reverse().join('/')),'Fecha real EFE preservada offline');
  }
  await selectMode(page,'last');
  await page.locator('#lastStationInput').fill('Los Héroes');
  await page.locator('#lastDate').fill(queryDate);
  await page.locator('#showLastTrains').click();
  await page.locator('#lastTrainResults tbody tr').first().waitFor({timeout:30000});
  await selectMode(page,'planner');
  await page.locator('#originInput').fill('Los Dominicos');
  await page.locator('#destinationInput').fill('Hernando de Magallanes');
  await page.locator('#plannerDate').fill(queryDate);
  await page.locator('#plannerTime').fill('12:00');
  await page.locator('#searchRoute').click();
  await page.locator('#plannerResults .route-card').first().waitFor({timeout:30000});
  await selectMode(page,'po');
  await page.locator('#poRoute').fill('T469');
  await page.locator('#poSearch').click();
  await page.locator('#poResults').getByText('G09',{exact:true}).first().waitFor({timeout:30000});
  await selectMode(page,'bus');
  await page.locator('#busSearchInput').fill('G37');
  await page.locator('#busStopFilterInput').fill('PG741');
  await page.locator('#busDate').fill(queryDate);
  await page.locator('#busResults tbody tr').first().waitFor({timeout:30000});
  await selectMode(page,'sheets');
  await page.locator('#tableWrap table').waitFor({timeout:30000});
  await page.locator('#sheetSelect').selectOption('0');
  await page.locator('#searchInput').fill('Héroes');
  assert.match(await page.locator('#tableWrap').innerText(),/Los Héroes/);
  await selectMode(page,'redts');
  await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
  assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
  assert.equal(await page.evaluate(()=>redtsSelectedDay===redtsAutomaticDay()),true);
  await page.locator('#redtsSearchInput').fill('211');
  assert.match(await page.locator('#redtsResultCount').innerText(),/\d+ de \d+ registros/);
  await selectMode(page,'arrivals');
  await page.locator('#arrivalMode').selectOption('metro');
  await page.locator('#arrivalQuery').fill('Los Héroes');
  await page.locator('#searchArrivals').click();
  await page.locator('#arrivalResults tbody tr').first().waitFor({timeout:30000});
  for(const [mode,id,phrase] of [
    ['arrivals','arrivalMethodDisclosure',/no representan la ubicación ni el retraso real/],
    ['daily','dailyMethodDisclosure',/00:00 y las 23:59/],
    ['last','lastMethodDisclosure',/no es una hora exacta confirmada/],
    ['planner','plannerMethodDisclosure',/pickup_type y drop_off_type/]
  ]){
    await selectMode(page,mode);
    const details=page.locator('#'+id),summary=details.locator('summary');
    assert.equal(await details.evaluate(e=>e.open),false);
    await summary.click();
    assert.ok(await details.locator('p').isVisible());
    assert.match(await details.locator('p').innerText(),phrase);
    await summary.click();
    assert.equal(await details.locator('p').isVisible(),false);
  }
}

(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const site='http://127.0.0.1:'+server.address().port+'/';
  let browser;
  try {
    browser=await browsers[engine].launch(engine==='chromium'&&process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
    // HTTP failure on first attempt must not claim a complete download.
    let context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow',timezoneId:'America/Santiago'});
    let page=await context.newPage();
    await page.goto(site,{waitUntil:'load'});await ready(page);
    assert.equal(await metadata(page),null);
    fail='po-data.json';
    await clickAndWait(page,/No se pudo completar/);
    assert.equal(await metadata(page),null,'No metadata for a partial package');
    await context.close();fail=null;

    // Fresh profile: download without visiting any data tabs first.
    context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow',timezoneId:'America/Santiago'});
    const errors=[];page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    let noticesDuringOutage=0;
    // WebKit's portable offline fixture keeps navigator.onLine true while
    // the origin returns 503. The app must not make external notice requests
    // under either kind of disconnection, even from contextual rail panels.
    const noticesUrl='https://red-transporte-backend.onrender.com/api/notices';
    context.on('request',req=>{if(originUnavailable&&req.url()===noticesUrl)noticesDuringOutage++;});
    await page.clock.setFixedTime(new Date(queryDate+'T12:00:00-03:00'));
    requests.length=0;
    await page.goto(site,{waitUntil:'load'});await ready(page);
    assert.ok(!requests.includes('/gtfs-data.json')&&!requests.includes('/bus-data.json.gz')&&!requests.includes('/redts-data.json.gz.b64'));
    assert.equal(await page.locator('#offlineDownloadInfo').isVisible(),false);
    assert.equal(await metadata(page),null);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    // Includes the install button Safari shows when not installed and the theme icon.
    await page.locator('#installPwa').evaluate(button=>{button.hidden=false;});
    for(const width of [320,375,390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      const bounds=await page.locator('.top-actions').evaluate(el=>{
        const header=el.closest('.top').getBoundingClientRect();
        return [...el.querySelectorAll('button')].filter(b=>!b.hidden&&b.getClientRects().length).map(b=>{
          const r=b.getBoundingClientRect();
          const style=getComputedStyle(b);
          return {id:b.id,width:r.width,height:r.height,fontSize:style.fontSize,padding:style.padding,inside:r.left>=header.left&&r.right<=header.right&&r.top>=header.top&&r.bottom<=header.bottom};
        });
      });
      assert.ok(bounds.every(b=>b.inside),JSON.stringify({width,bounds}));
      assert.equal(bounds.length,4);
      const actions=bounds.filter(b=>b.id!=='themeToggle'),theme=bounds.find(b=>b.id==='themeToggle');
      assert.ok(actions.every(b=>b.height>=44&&b.height===actions[0].height&&b.fontSize===actions[0].fontSize&&b.padding===actions[0].padding),JSON.stringify({width,bounds}));
      assert.ok(theme.width>=44&&theme.height===actions[0].height,JSON.stringify({width,bounds}));
    }
    await page.locator('#installPwa').evaluate(button=>{button.hidden=true;});
    await page.setViewportSize({width:390,height:844});
    await clickAndWait(page,/Descarga completa/);
    const pack=await metadata(page);
    assert.equal(pack.feedVersion,marker.version);assert.equal(pack.feedEnd,marker.feedEnd);assert.equal(pack.efeDate,efe.date);
    assert.equal(pack.total,pack.keys.length);assert.ok(pack.bytes>10*1024*1024);
    for(const file of assets)assert.ok(pack.keys.includes('/'+file),file);
    for(const file of ['theme.js','app.js','offline-download.js','transit-clock.js','visitor-counter.js','manifest.json','styles.css','icon-192.png','icon-512.png','apple-touch-icon.png','favicon.png'])assert.ok(pack.keys.includes('/'+file+'?v='+version),file);
    assert.ok(pack.keys.includes('/')&&pack.keys.includes('/aviso-legal.html'));
    if(process.env.EVIDENCE_DIR){fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,engine+'-offline-complete-390.png')});}

    // A refreshed download that receives an HTML fallback for a JSON asset
    // must preserve the original complete snapshot.
    badBody='data.json';
    await clickAndWait(page,/Se conserva la descarga anterior/);
    const after=await metadata(page);
    assert.equal(after.savedAt,pack.savedAt);assert.equal(after.cacheName,pack.cacheName);
    badBody=null;
    // Una portada nueva con aviso legal de otra versión rompería el tema
    // sin conexión; rechazar la actualización y conservar la descarga válida.
    staleLegal=true;
    await clickAndWait(page,/Se conserva la descarga anterior/);
    assert.equal((await metadata(page)).savedAt,pack.savedAt);
    assert.equal((await metadata(page)).cacheName,pack.cacheName);
    staleLegal=false;
    markerReads=0;markerFlip=true;
    await clickAndWait(page,/Se conserva la descarga anterior/);
    assert.ok(markerReads>=2,'Debe comprobarse de nuevo el marcador GTFS');
    assert.equal((await metadata(page)).savedAt,pack.savedAt);
    markerFlip=false;
    // Playwright network emulation can still let service-worker requests reach
    // the origin (including Chromium depending on the build); WPE WebKit may
    // abort offline navigation before its worker. Deny all successful origin
    // responses in every engine, and assert the actual offline UI where supported.
    await chooseTheme(page,'dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    originUnavailable=true;
    // Simular una caída del origen manteniendo navigator.onLine=true antes
    // de la desconexión emulada: el aviso contextual debe abstenerse de
    // consultar el backend aun teniendo la aplicación en la caché.
    assert.equal(await page.evaluate(()=>navigator.onLine),true);
    await selectMode(page,'planner');
    await page.waitForFunction(()=>document.querySelector('#noticeLoadStatus')?.textContent.includes('No se pudieron actualizar'));
    assert.equal(noticesDuringOutage,0);
    await selectMode(page,'arrivals');
    if(engine!=='webkit')await context.setOffline(true);
    requests.length=0;served.length=0;
    // New navigation in the same isolated device cache: every mode must work.
    await page.reload({waitUntil:'domcontentloaded'});
    if(engine==='webkit')await page.getByRole('button',{name:'Actualizar offline'}).waitFor();
    else {
      await page.waitForFunction(()=>/Sin conexión.*Descarga completa/.test(document.querySelector('#offlineStatus')?.textContent));
      assert.equal(await page.evaluate(()=>navigator.onLine),false,'Browser must report offline');
    }
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','La preferencia se conserva sin conexión');
    await assertData(page);
    // El paquete descargado incluye ambos anexos; seleccionar una fecha
    // especial y volver al ordinario no requiere comunicación con el origen.
    await selectMode(page,'redts');
    if(await page.locator('#redtsSpecialDate option[value="2026-12-29"]').count()){
      await page.locator('#redtsSpecialDate').selectOption('2026-12-29');
      await page.locator('#redtsExactSearch').check();
      await page.locator('#redtsSearchInput').fill('410');
      assert.match(await page.locator('#redtsTableWrap tr[data-po-annex="especial"]:not([hidden])').first().innerText(),/U5/);
      await page.locator('#redtsSpecialDate').selectOption('');
      assert.equal(await page.locator('#redtsTableWrap tr[data-po-annex]').count(),0);
    }

    const start=marker.feedStart.split('-').reverse().join('/'),end=marker.feedEnd.split('-').reverse().join('/');
    assert.equal(await page.locator('#railFeedCoverage').innerText(),'GTFS ferroviario: '+marker.version+' · '+start+' a '+end);
    assert.equal(await page.locator('#busFeedCoverage').innerText(),'GTFS de buses: '+marker.version+' · '+start+' a '+end);
    await page.getByRole('link',{name:'Aviso legal'}).click();
    await page.getByRole('heading',{name:'Aviso legal y exención de responsabilidad'}).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','Aviso legal conserva tema');
    await page.getByRole('link',{name:/Volver a Horarios/}).click();
    await page.locator('#downloadOffline').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await chooseTheme(page,'light');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    await page.clock.setFixedTime(new Date(queryDate+'T02:00:00-03:00'));
    await chooseTheme(page,'auto');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    assert.equal(await page.locator('html').getAttribute('data-theme-preference'),'auto');
    await page.getByRole('link',{name:'Aviso legal'}).click();
    await page.getByRole('heading',{name:'Aviso legal y exención de responsabilidad'}).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','Tema solar offline también en aviso legal');
    await page.getByRole('link',{name:/Volver a Horarios/}).click();
    await page.locator('#downloadOffline').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme-preference'),'auto');
    await page.clock.setFixedTime(new Date(plus(marker.feedEnd,1)+'T12:00:00-03:00'));
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>/GTFS vencido/.test(document.querySelector('#offlineStatus')?.textContent));
    assert.deepEqual(errors,[]);
    assert.equal(noticesDuringOutage,0,'No consulta externa de avisos mientras el origen está inaccesible');
    assert.equal(served.length,0,'No successful origin response during disconnected queries');
    // Attempted requests are diagnostic: no successful network response,
    // intact cached results and the offline UI are the portable acceptance criteria.
    const attempted=requests.length;
    originUnavailable=false;
    if(engine!=='webkit')await context.setOffline(false);
    await page.evaluate(async name=>{const cache=await caches.open(name);await cache.delete(new URL('data.json',location.origin+'/').href);},pack.cacheName);
    await page.reload({waitUntil:'domcontentloaded'});
    const missingStatus=await page.evaluate(async version=>{
      const registration=await navigator.serviceWorker.ready;
      return new Promise(resolve=>{
        const channel=new MessageChannel();
        channel.port1.onmessage=e=>{channel.port1.close();resolve(e.data);};
        registration.active.postMessage({type:'offline-status',version},[channel.port2]);
      });
    },version);
    assert.equal(missingStatus.meta,null,'A partially evicted pack is not ready');
    await page.getByRole('button',{name:'Descargar offline'}).waitFor();
    console.log(engine+' '+browser.version()+': paquete íntegro '+pack.total+' archivos, '+pack.bytes+' bytes, 8 modos, EFE, Metro, RED, PO, planificador, legal; fallo inicial y actualización fallida seguros; aviso de vigencia; '+attempted+' intentos de red sin respuesta satisfactoria.');
    await context.close();
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
