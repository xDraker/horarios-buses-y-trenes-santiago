const assert=require('node:assert/strict');
const fs=require('node:fs');
const { chromium }=require('playwright');
const http=require('node:http'),path=require('node:path');
const roots={control:path.resolve(process.argv[2]),candidate:path.resolve(process.argv[3])};
const types={'.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'};
const fields=(p,id)=>p.locator('#'+id);
const mode=(p,name)=>p.locator('.mode-button[data-mode="'+name+'"]').click();
const date='2026-12-25';
const dates=['2026-12-18','2026-12-24',date,'2026-12-27'];
const serve=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const prefix=u.pathname.startsWith('/control/')?'/control':'/candidate';
  const root=roots[prefix.slice(1)], p=u.pathname.slice(prefix.length)||'/';
  const file=path.resolve(root,'.'+(p==='/'?'/index.html':p));
  if(!file||(!file.startsWith(root+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){
    res.writeHead(404);res.end();return;
  }
  res.writeHead(200,{'Content-Type':types[path.extname(p==='/'?'/index.html':p)]||'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});

const assertWait=async(p,selector,regex)=>{
 for(let i=0;i<80;i++){if(regex.test(await p.locator(selector).textContent()))return;await new Promise(r=>setTimeout(r,100));}
 throw Error(selector+' did not match '+regex+': '+JSON.stringify(await current(p)));
};
function installRED(){
 const fetch0=window.fetch.bind(window);
 const pending=[],behavior={ignoreAbort:false};
 function snapshot(){return pending.map(r=>({stop:r.stop,resolved:r.resolved,aborted:r.aborted}));}
 window.__qaRED={pending,snapshot,behavior,answer(i,{status=200,services=[]}={}){
   const r=pending[i]; if(!r)throw Error('petición simulada inexistente '+i);
   if(r.resolved)return false;
   r.resolved=true;r.resolve(new Response(JSON.stringify({date:'18-12-2026',time:'14:11',services}),{status,headers:{'Content-Type':'application/json'}}));return true;
 },disconnect(i){const r=pending[i];r.resolved=true;r.reject(new TypeError('QA desconectado'));}};
 window.fetch=(input,settings)=>{
   const u=new URL(typeof input==='string'?input:input.url,location.href);
   if(u.hostname!=='red-transporte-backend.onrender.com'||!u.pathname.startsWith('/api/predictions/'))return fetch0(input,settings);
   return new Promise((resolve,reject)=>{
     const signal=settings?.signal;
     const row={stop:decodeURIComponent(u.pathname.split('/').at(-1)),resolve,reject,resolved:false,aborted:false};pending.push(row);
     const ignore=behavior.ignoreAbort;
     const abort=()=>{row.aborted=true;if(!ignore&&!row.resolved){row.resolved=true;reject(new DOMException('QA abortado','AbortError'))}};
     if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
   })
 };
}
const get=(p,id)=>p.locator('#'+id);
const current=async p=>p.evaluate(()=>({q:document.querySelector('#arrivalQuery').value,text:document.querySelector('#arrivalStatus').textContent,rows:document.querySelector('#arrivalResults').textContent,spin:!!document.querySelector('#arrivalStatus .red-wait-spinner'),busy:document.querySelector('#arrivalStatus').getAttribute('aria-busy'),calls:window.__qaRED.snapshot()}));
const count=async(p,n)=>p.waitForFunction(n=>window.__qaRED.pending.length>=n,n);
const fill=(p,s)=>get(p,'arrivalQuery').fill(s);
const submit=async(p,s)=>{await fill(p,s);await get(p,'arrivalQuery').press('Enter')};
const reply=(p,i,name)=>p.evaluate(({i,name})=>window.__qaRED.answer(i,{services:[{service:name,destination:'Destino QA',buses:[{eta:'4 min'}]}]}),{i,name});
const A='PA433',B='PC7',old='QA-VIEJO',fresh='QA-NUEVO';
async function scenario(browser,origin,version,width,run){
 const context=await browser.newContext({viewport:{width,height:810},serviceWorkers:'block',timezoneId:'America/Santiago'});
 await context.addInitScript(installRED);
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.install({time:new Date('2026-12-18T17:10:00Z')});
 try{
   await p.goto(origin+'/'+version+'/',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
   const result=await run(p);assert.deepEqual(errors,[]);
   return result;
 } finally{await context.close()}
}
async function legacy(p){
 await p.evaluate(()=>window.__qaRED.behavior.ignoreAbort=true);
 await p.evaluate(stop=>document.querySelector('#arrivalQuery').value=stop,A);
 await get(p,'searchArrivals').click();
 await count(p,1);await reply(p,0,old);
 await assertWait(p,'#arrivalResults',/QA-VIEJO/);
 await p.clock.fastForward(60000);await count(p,2);
 await fill(p,B);await reply(p,1,old);
 const s=await current(p);
 assert.match(s.rows,/QA-VIEJO/);assert.match(s.text,/Consultando RED/i);
 return 'main: al editar B seguían visibles filas de A y el mensaje Consultando RED.';
}
async function editAndCadence(p){
 await p.evaluate(()=>window.__qaRED.behavior.ignoreAbort=true);
 await submit(p,A);await count(p,1);await reply(p,0,old);
 await assertWait(p,'#arrivalResults',/QA-VIEJO/);
 await p.clock.fastForward(60000);await count(p,2);
 await get(p,'arrivalQuery').press('Enter');
 assert.equal((await current(p)).calls.length,2,'sin peticiones simultáneas al mismo paradero');
 await fill(p,B);
 let s=await current(p);
 assert.equal(s.calls[1].aborted,true,'edición cancela A');
 assert.doesNotMatch(s.rows,/QA-VIEJO|Buscando próximas/i);
 assert.doesNotMatch(s.text,/Consultando|Esperando respuesta/i);
 assert.equal(s.spin,false);assert.notEqual(s.busy,'true');
 await p.clock.fastForward(61000);
 assert.equal((await current(p)).calls.length,2,'no consulta código editado sin enviarlo');
 await get(p,'arrivalQuery').press('Enter');await count(p,3);
 await reply(p,2,fresh);await assertWait(p,'#arrivalResults',/QA-NUEVO/);
 await reply(p,1,old);
 s=await current(p);assert.match(s.rows,/QA-NUEVO/);assert.doesNotMatch(s.rows,/QA-VIEJO/);
 await p.clock.fastForward(60000);await count(p,4);
 assert.equal((await current(p)).calls[3].stop,B);
 await fill(p,'');s=await current(p);assert.equal(s.calls[3].aborted,true);
 assert.doesNotMatch(s.rows,/QA-NUEVO|Buscando próximas/i);assert.equal(s.spin,false);
 await p.clock.fastForward(61000);assert.equal((await current(p)).calls.length,4);
 return 'Candidato: los 60 s se mantienen, no hay solapamiento ni petición al escribir/vaciar; A tardío no pisa B.';
}
async function outcomes(p){
 await submit(p,A);await count(p,1);
 await p.evaluate(()=>{const el=document.querySelector('#arrivalScheduled');el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}))});
 await p.clock.fastForward(30050);
 await p.waitForFunction(()=>window.__qaRED.snapshot()[0].aborted&&!document.querySelector('#arrivalStatus').hasAttribute('aria-busy'));
 let s=await current(p);
 assert.match(s.text,/tiempo|tard|plazo|no respondió/i);assert.equal(s.spin,false);
 assert.doesNotMatch(s.rows,/Buscando próximas/i,'no deja carga visual después del error');
 await get(p,'refreshArrivals').click();await count(p,2);
 await p.evaluate(()=>window.__qaRED.answer(1,{status:503}));await assertWait(p,'#arrivalStatus',/proveedor|indisponible|no disponible/i);
 await get(p,'refreshArrivals').click();await count(p,3);
 await p.evaluate(()=>window.__qaRED.disconnect(2));await assertWait(p,'#arrivalStatus',/conex|conectar|red de datos/i);
 await get(p,'refreshArrivals').click();await count(p,4);
 await p.evaluate(()=>window.__qaRED.answer(3));await assertWait(p,'#arrivalStatus',/no informó|sin servicios|no hay servicios/i);
 await get(p,'refreshArrivals').click();await count(p,5);
 await reply(p,4,fresh);await assertWait(p,'#arrivalResults',/QA-NUEVO/);
 await p.getByRole('columnheader',{name:'Programado',exact:true}).waitFor();
 await get(p,'refreshArrivals').click();await count(p,6);
 await p.evaluate(()=>window.__qaRED.answer(5,{status:503}));
 await assertWait(p,'#arrivalStatus',/conservan|últim|desactualiz/i);
 assert.match((await current(p)).rows,/QA-NUEVO/);
 return 'Plazo vencido, proveedor 503, conexión, sin servicios y recuperación diferenciados; programados y últimas predicciones del mismo paradero se conservan.';
}

async function visibility(p){
 await submit(p,A);await count(p,1);await reply(p,0,fresh);
 await assertWait(p,'#arrivalResults',/QA-NUEVO/);
 await p.evaluate(()=>{window.__qaHidden=true;Object.defineProperty(document,'hidden',{configurable:true,get(){return window.__qaHidden}});document.dispatchEvent(new Event('visibilitychange'))});
 await p.clock.fastForward(61000);
 assert.equal((await current(p)).calls.length,1,'no consulta oculta');
 await p.evaluate(()=>{window.__qaHidden=false;document.dispatchEvent(new Event('visibilitychange'))});
 await count(p,2);assert.equal((await current(p)).calls[1].stop,A);
 await reply(p,1,fresh);
 return 'Se pausa en pestaña oculta y consulta al volver sin cambiar paradero.';
}
async function panelRegression(p){
 await submit(p,A);await count(p,1);
 await get(p,'arrivalMode').selectOption('metro');
 await p.waitForFunction(()=>window.__qaRED.snapshot()[0].aborted);
 await submit(p,'Los Dominicos');
 await assertWait(p,'#arrivalStatus',/programad/i);
 assert.equal((await current(p)).calls.length,1,'Metro no usa RED');
 await p.locator('.mode-button[data-mode="last"]').click();
 await get(p,'trainDepartureMode').selectOption('first');
 await get(p,'lastStationInput').fill('Los Dominicos');
 await get(p,'lastDate').fill('2026-12-25');
 await get(p,'showLastTrains').click();
 await assertWait(p,'#lastTrainResults',/Metro en Navidad/);
 assert.doesNotMatch((await get(p,'lastTrainResults').innerText()),/05:25/);
 return 'Metro funciona sin consultar RED; aviso Navidad preservado.';
}
(async()=>{
 await new Promise(r=>serve.listen(0,'127.0.0.1',r));let browser;
 try{
   browser=await chromium.launch({headless:true});
   const origin='http://127.0.0.1:'+serve.address().port;
   console.log(await scenario(browser,origin,'control',1280,legacy));
   for(const w of [1280,390]){
     for(const [name,run] of [['Edición y refresco',editAndCadence],['Plazo y recuperación',outcomes],['Pestaña oculta',visibility],['Metro y Navidad',panelRegression]]){
       try{console.log(w+' px / '+name+': '+await scenario(browser,origin,'candidate',w,run))}
       catch(e){e.message=w+' px / '+name+': '+e.message;throw e}
     }
   }
 } finally{await browser?.close();await new Promise(r=>serve.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
