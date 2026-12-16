const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='https://horariosbustrenmetrostgo.runs-on.dev';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const context=await browser.newContext();
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const p=await context.newPage();
 const response=await p.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:22000});
 assert.equal(response.status(),200);
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:15000});
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>Boolean(document.getElementById('gtfsSource')?.textContent.startsWith('GTFS ')),null,{timeout:15000});
 await p.goto(origin+'/aviso-legal.html',{waitUntil:'domcontentloaded'});
 assert.match(await p.title(),/aviso|legal/i);
 await p.goto(origin+'/index.html?refresh=qa-postmerge',{waitUntil:'domcontentloaded'});
 await context.setOffline(true);
 let res=await p.goto(origin+'/aviso-legal.html',{waitUntil:'domcontentloaded'});
 assert(res?.fromServiceWorker());
 assert.match(await p.title(),/aviso|legal/i);
 res=await p.goto(origin+'/?refresh=qa-offline',{waitUntil:'domcontentloaded'});
 assert(res?.fromServiceWorker());
 assert.match(await p.title(),/Horarios de Buses y Trenes/i);
 console.log('PASS producción: GTFS carga; Aviso legal e Inicio distintos sin conexión, servidos por el worker');
 await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});