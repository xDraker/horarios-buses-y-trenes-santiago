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
 await p.clock.install({time:new Date('2026-12-18T17:35:00Z')});
 try{
   await p.goto(origin+'/'+version+'/',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
   const result=await run(p);assert.deepEqual(errors,[]);
   return result;
 } finally{await context.close()}
}

const fixtures=[
  {service:'103',destination:'San Joaquín',direction:'1',buses:[{eta:'En menos de 4 min',distance:1222}]},
  {service:'117',destination:'Departamental Ote.',direction:'1',buses:[{eta:'En menos de 2 min',distance:536},{eta:'Entre 13 Y 17 min',distance:2390}]}
];
const snap=async p=>p.locator('#arrivalResults tbody tr').evaluateAll(rows=>rows.map(r=>({service:r.querySelector('td:first-child .transport-badge')?.textContent.trim(),labels:r.cells[0].textContent,live:r.cells[1].textContent,scheduled:r.cells[2]?.textContent})));
const getRows=(rows,service)=>rows.filter(r=>r.service===service);
const times=s=>(s??'').match(/\d{2}:\d{2}(:\d{2})?/g)||[];
const hasTime=s=>times(s).length>0;
const reference={};
async function sendFixture(p, data=fixtures){
 await p.evaluate(stop=>document.querySelector('#arrivalQuery').value=stop,'PC7');
 await get(p,'searchArrivals').click();await count(p,1);
 await p.evaluate(services=>window.__qaRED.answer(0,{services}),data);
 await assertWait(p,'#arrivalResults',/En menos de/);
}
async function combined(p){
 await get(p,'arrivalScheduled').check();
 await assertWait(p,'#arrivalResults',/Estimaciones independientes de RED/i);
 return snap(p);
}
async function control(p){
 await sendFixture(p);
 const rows=await combined(p);
 for(const service of ['103','117']){
   const r=getRows(rows,service);
   assert.equal(r.length,2,JSON.stringify(r));
   assert.ok(r.some(x=>x.live.includes('En menos de')&&!hasTime(x.scheduled)));
   assert.ok(r.some(x=>x.live.includes('Sin predicción')&&hasTime(x.scheduled)));
   reference[service]=r.flatMap(x=>times(x.scheduled));
 }
 return 'main reproduce captura PC7: 103 y 117 se duplican entre en vivo y programado.';
}
async function candidate(p){
 await sendFixture(p);
 let rows=await snap(p);
 assert.equal(rows.length,2);
 assert.ok(rows.every(r=>r.scheduled===undefined),'programados apagados: solo dos columnas');
 rows=await combined(p);
 for(const service of ['103','117']){
   const r=getRows(rows,service);
   assert.equal(r.length,1,JSON.stringify(r));
   assert.match(r[0].live,/En menos de/);assert.ok(hasTime(r[0].scheduled),JSON.stringify(r));
   assert.deepEqual(times(r[0].scheduled),reference[service],'No cambia las horas PO/GTFS');
 }
 const labels=getRows(rows,'103')[0].labels;
 assert.match(labels,/San Joaquín/i);
 assert.match(labels,/San Luis de Macul/i);
 assert.ok(labels.search(/San Luis de Macul/i)<labels.search(/San Joaquín/i),'El destino programado es el rótulo principal del 103');
 const label117=getRows(rows,'117')[0].labels;
 assert.match(label117,/Departamental Oriente/);assert.doesNotMatch(label117,/Departamental Ote\./);
 await get(p,'arrivalScheduled').uncheck();
 rows=await snap(p);
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.scheduled===undefined));
 assert.match(getRows(rows,'103')[0].labels,/San Joaquín/i);
 assert.doesNotMatch(getRows(rows,'103')[0].labels,/San Luis de Macul/i);
 assert.match(getRows(rows,'117')[0].labels,/Departamental Ote\./);
 return 'PC7: una fila por servicio con el destino programado como principal y mismas horas; RED original visible si difiere. Sin programados mantiene etiquetas RED.';
}
async function unverified(p){
 await sendFixture(p,[{...fixtures[0],destination:'Terminal de prueba distinto'},fixtures[1]]);
 const rows=await combined(p);
 const r=getRows(rows,'103');
 assert.equal(r.length,2,JSON.stringify(r));
 assert.ok(r.some(x=>x.live.includes('En menos de')&&!hasTime(x.scheduled)));
 assert.ok(r.some(x=>x.live.includes('Sin predicción')&&hasTime(x.scheduled)));
 return 'Un mismo número con un destino no verificado queda separado.';
}
async function wrongDirection(p){
 await sendFixture(p,[{...fixtures[0],direction:'2'},fixtures[1]]);
 const r=getRows(await combined(p),'103');
 assert.equal(r.length,2,JSON.stringify(r));
 assert.ok(r.some(x=>x.live.includes('En menos de')&&!hasTime(x.scheduled)));
 assert.ok(r.some(x=>x.live.includes('Sin predicción')&&hasTime(x.scheduled)));
 return 'El 103 no se agrupa con sentido API distinto del verificado.';
}
(async()=>{
 await new Promise(r=>serve.listen(0,'127.0.0.1',r));let browser;
 try{
   browser=await chromium.launch({headless:true});
   const origin='http://127.0.0.1:'+serve.address().port;
   console.log(await scenario(browser,origin,'control',1280,control));
   for(const w of [1280,390,320]){
     for(const [name,run] of [['Captura PC7',candidate],['Destino no verificado',unverified],['Sentido distinto',wrongDirection]]){
       try{console.log(w+' px / '+name+': '+await scenario(browser,origin,'candidate',w,run))}
       catch(e){e.message=w+' px / '+name+': '+e.message;throw e}
     }
   }
 } finally{await browser?.close();await new Promise(r=>serve.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
