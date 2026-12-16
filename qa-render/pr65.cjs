const {chromium}=require('playwright');
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const METRO='/data.json', RED='/redts-data.json.gz.b64', payloads=[METRO,RED];
const root=process.cwd(), tests=[];
let baseline=false;
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');const name=u.pathname==='/'?'/index.html':u.pathname;
 const file=path.resolve(root,'.'+(baseline&&['/app.js','/index.html'].includes(name)?'/qa-render/baseline'+name:name));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
async function test(name,body){try{const detail=await body();tests.push({test:name,status:'pass',detail:detail||''});}catch(e){tests.push({test:name,status:'fail',detail:e.message});}}
const button=(p,name)=>p.locator('.mode-button[data-mode="'+name+'"]');
async function page(browser,origin,{width=1280,failOnce=false,sw=false}={}){
 const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:sw?'allow':'block'});
 const p=await context.newPage(), hits={[METRO]:0,[RED]:0};
 await context.route('**/*', async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==origin)return r.abort();
  if(payloads.includes(u.pathname)){
   hits[u.pathname]++;
   if(failOnce&&hits[u.pathname]===1)return r.fulfill({status:503,body:'temporary test'});
  }
  return r.continue();
 });
 await p.goto(origin+'/',{waitUntil:'load'});
 await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '),null,{timeout:15000});
 return {context,p,hits};
}
async function workbook(p,kind){
 await button(p,kind).click();
 const id=kind==='sheets'?'#tableWrap':'#redtsTableWrap';
 await p.locator(id+' table tbody tr').first().waitFor({timeout:12000});
 return p.locator(id).evaluate(el=>{
  const rows=[...el.querySelectorAll('table tbody tr')];
  return [rows.length,rows.slice(0,3).map(x=>x.innerText.trim().replace(/\s+/g,' '))];
 });
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true}), origin='http://127.0.0.1:'+server.address().port;
 let reference;
 try{
 await test('Línea base: libros cargados antes de abrir los paneles',async()=>{
  baseline=true; const q=await page(browser,origin);
  try{
   assert.deepEqual(q.hits,{[METRO]:1,[RED]:1});
   reference=[await workbook(q.p,'sheets'),await workbook(q.p,'redts')];
   assert(reference.every(row=>row[0]>0));return 'Metro y RED: una descarga inicial cada uno.';
  }finally{await q.context.close();baseline=false;}
 });
 for(const width of [1280,390])await test('Candidato: carga bajo demanda y datos intactos, '+width+' px',async()=>{
  const q=await page(browser,origin,{width});
  try{
   assert.deepEqual(q.hits,{[METRO]:0,[RED]:0});
   await button(q.p,'planner').click();assert.deepEqual(q.hits,{[METRO]:0,[RED]:0});
   const metro=await workbook(q.p,'sheets');assert.deepEqual(q.hits,{[METRO]:1,[RED]:0});
   const red=await workbook(q.p,'redts');assert.deepEqual(q.hits,{[METRO]:1,[RED]:1});
   if(reference)assert.deepEqual([metro,red],reference);
   await workbook(q.p,'sheets');await workbook(q.p,'redts');
   assert.deepEqual(q.hits,{[METRO]:1,[RED]:1});
   return 'Sin descargas al inicio; una por panel y sin repetir. Filas Metro: '+metro[0]+', RED: '+red[0]+'.';
  }finally{await q.context.close();}
 });
 await test('Interrupción y reintento al reabrir paneles',async()=>{
  const q=await page(browser,origin,{failOnce:true});
  try{
   const m=q.p.waitForResponse(r=>new URL(r.url()).pathname===METRO&&r.status()===503);
   await button(q.p,'sheets').click();await m;
   await q.p.getByText('No se pudo cargar la tabla Excel',{exact:true}).waitFor();
   await button(q.p,'arrivals').click();await workbook(q.p,'sheets');
   const warned=q.p.waitForEvent('console',{predicate:m=>m.type()==='warning'&&m.text().includes('No se pudo cargar la tabla RED')});
   await button(q.p,'redts').click();await warned;
   const redPanel=q.p.locator('#redtsTableWrap');
   await redPanel.getByText('No se pudo cargar la tabla RED',{exact:true}).waitFor();
   await redPanel.getByRole('button',{name:'Reintentar',exact:true}).click();
   await redPanel.locator('table tbody tr').first().waitFor({timeout:12000});
   assert.equal(q.hits[METRO],2);assert.equal(q.hits[RED],2);
   return 'Errores visibles y ambos reintentos correctos.';
  }finally{await q.context.close();}
 });
 await test('PWA sin conexión: primer acceso a RED sin el libro en caché',async()=>{
  const q=await page(browser,origin,{sw:true});
  try{
   await q.p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
   await q.p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:10000});
   await q.context.setOffline(true);
   await button(q.p,'redts').click();
   const redPanel=q.p.locator('#redtsTableWrap');
   await redPanel.getByText('No se pudo cargar la tabla RED',{exact:true}).waitFor({timeout:8000});
   await q.context.setOffline(false);
   await redPanel.getByRole('button',{name:'Reintentar',exact:true}).click();
   await redPanel.locator('table tbody tr').first().waitFor({timeout:12000});
   return 'El libro no consultado no está disponible sin red; se muestra el aviso y se recupera al volver la conexión.';
  }finally{await q.context.close();}
 });
 await test('PWA sin conexión: persistencia de libros consultados',async()=>{
  const q=await page(browser,origin,{sw:true});
  try{
   await q.p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
   await q.p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:10000});
   await q.p.reload({waitUntil:'load'});
   await workbook(q.p,'sheets');await workbook(q.p,'redts');
   await q.p.waitForFunction(async()=>{const k=(await caches.keys()).find(s=>s.startsWith('horarios-'));if(!k)return false;const c=await caches.open(k);return Boolean(await c.match('/data.json'))&&Boolean(await c.match('/redts-data.json.gz.b64'));},null,{timeout:12000});
   await q.context.setOffline(true);await q.p.goto(origin+'/?refresh=qa65-offline',{waitUntil:'domcontentloaded'});
   const m=await workbook(q.p,'sheets'), r=await workbook(q.p,'redts');
   if(reference)assert.deepEqual([m,r],reference);
   return 'Tras abrir cada libro con conexión, leen sus tablas completas sin red.';
  }finally{await q.context.close();}
 });
 }finally{await browser.close();await new Promise(r=>server.close(r));}
 console.log(JSON.stringify({tests,rawBytesDeferred:payloads.reduce((n,p)=>n+fs.statSync(path.join(root,p.slice(1))).size,0)}));
})().catch(e=>{console.error(e.message);server.close();process.exitCode=1;});
