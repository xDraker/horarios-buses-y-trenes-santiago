const assert=require('node:assert/strict');
const {chromium,firefox,webkit}=require('playwright');
const stamp='2026-12-29T18:00:00Z';
const fixture={schema:1,metro:{status:'ok',observedAt:stamp,notices:[
{id:'metro:l1',operator:'metro',title:'Línea 1 · Los Héroes',detail:'Estación sin detención',status:'active',source:'Metro',url:'https://www.metro.cl/',observedAt:stamp},
{id:'metro:l5',operator:'metro',title:'Línea 5 · Baquedano',detail:'Incidencia anterior',status:'resolved',source:'Metro',url:'https://www.metro.cl/',observedAt:stamp,resolvedAt:stamp}
]},red:{status:'ok',observedAt:stamp,nos:{state:'Sin alteraciones',detail:''},notices:[
{id:'red:211',operator:'red',title:'211 · Santiago',detail:'<img src=x onerror=alert(1)> Desvío anunciado',status:'published',period:'29 Dic 2026 - Hasta que terminen las obras',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp}
]}};
(async()=>{
 const names=process.env.TEST_ENGINE?[process.env.TEST_ENGINE]:['chromium'];
 const browser=await ({chromium,firefox,webkit}[names[0]]).launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
 try{
 for(const width of [320,375,390,430,768,1440]){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',timezoneId:'Pacific/Honolulu'});
  let failed=false,requests=0;
  await ctx.route('**/*',r=>{if(r.request().url().endsWith('/api/notices')){requests++;return failed?r.abort():r.fulfill({json:fixture,headers:{'Access-Control-Allow-Origin':'*'}});}
   return r.request().url().startsWith('http://127.0.0.1:4173/')?r.continue():r.abort();});
  const page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-29T18:00:00Z')});
  await page.goto('http://127.0.0.1:4173/');
  assert.equal(requests,0);
  await page.locator('[data-mode=avisos]').click();
  await page.getByText('Estación sin detención').waitFor();
  assert.equal(requests,1);
  assert.match(await page.locator('#avisosPanel #newYearNotice').innerText(),/Año Nuevo 2027/);
  const disclosure=page.locator('#avisosPanel #newYearNotice details');
  const toggle=disclosure.locator('summary');
  const compact=await disclosure.boundingBox();
  assert.equal(await disclosure.evaluate(el=>el.open),false);
  assert.match(await toggle.innerText(),/Mostrar/);
  await toggle.click();
  assert.equal(await disclosure.evaluate(el=>el.open),true);
  assert.ok((await disclosure.boundingBox()).height>compact.height);
  assert.match(await toggle.innerText(),/Ocultar/);
  await toggle.click();
  assert.equal(await disclosure.evaluate(el=>el.open),false);
  console.log('Aviso compacto '+width+'px: '+compact.height+'px.');

  assert.match(await page.locator('#noticeResults').innerText(),/15:00/);
  assert.equal(await page.locator('#noticeResults img').count(),0);
  await page.locator('#noticeOperator').selectOption('metro');
  assert.equal(await page.getByText('211 · Santiago').count(),0);
  await page.locator('#noticeStatusFilter').selectOption('ended');
  assert.ok(await page.locator('#avisosPanel #newYearNotice').isHidden());
  await page.getByText('Normalización observada',{exact:true}).waitFor();
  await page.locator('#noticeOperator').selectOption('efe');
  assert.match(await page.locator('#noticeResults').innerText(),/sin fuente automatizada verificada/);
  await page.locator('#noticeOperator').selectOption('all');
  await page.locator('#noticeStatusFilter').selectOption('current');
  failed=true;
  await page.locator('#noticeRefresh').click();
  await page.getByText('No se pudieron actualizar los avisos.',{exact:false}).waitFor();
  assert.match(await page.locator('#noticeResults').innerText(),/Información guardada/);
  assert.doesNotMatch(await page.locator('#noticeResults').innerText(),/Sin incidencias informadas/);
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  await page.locator('[data-mode=arrivals]').click();
  assert.ok(await page.locator('#avisosPanel').isHidden());
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('Avisos: '+width+' px, filtros, hora Santiago, caché, fallo, navegación.');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
