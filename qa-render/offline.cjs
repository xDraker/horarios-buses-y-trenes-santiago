const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const context=await browser.newContext();
 const p=await context.newPage();
 const origin='http://127.0.0.1:4173';
 await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await p.goto(origin+'/');
 await p.waitForFunction(()=>!!navigator.serviceWorker?.controller,{},{timeout:12000}).catch(async()=>{
  await p.reload(); await p.waitForFunction(()=>!!navigator.serviceWorker?.controller,{},{timeout:12000});
 });
 await p.goto(origin+'/aviso-legal.html');
 await p.goto(origin+'/');
 await context.setOffline(true);
 await p.goto(origin+'/aviso-legal.html');
 assert.match(await p.title(),/aviso|legal/i);
 await p.goto(origin+'/');
 assert.match(await p.title(),/Horarios de Buses y Trenes/i);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
