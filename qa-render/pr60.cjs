const {chromium}=require('playwright');
const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const assert=require('node:assert/strict');
const dir=process.cwd();
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.gz':'application/gzip'};
let old=true, legalStatus=200;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'); const key=url.pathname==='/'?'/index.html':url.pathname;
 if(key==='/aviso-legal.html'&&legalStatus!==200){res.writeHead(legalStatus,{'Content-Type':'text/plain'});res.end('controlled response');return;}
 const file=path.resolve(dir,'.'+(old&&key==='/service-worker.js'?'/qa-render/service-worker-main.js':key));
 if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
const sw=async p=>{await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:12000});};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext();
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  let p=await context.newPage();
  await p.goto(origin+'/');
  await sw(p);
  await p.reload();
  await p.goto(origin+'/aviso-legal.html');
  await p.goto(origin+'/');
  await context.setOffline(true);
  await p.goto(origin+'/aviso-legal.html');
  assert.match(await p.title(),/Horarios de Buses y Trenes/i,'main reproduced wrong cached page');
  console.log('PASS baseline reproduces cached Home instead of Aviso legal');
  await context.setOffline(false);
  await p.goto(origin+'/');
  old=false;
  await p.evaluate(()=>navigator.serviceWorker.getRegistration().then(r=>r.update()));
  await p.waitForFunction(()=>navigator.serviceWorker.getRegistration().then(r=>Boolean(r?.waiting)),null,{timeout:12000});
  console.log('PASS update waits until the previous tab closes');
  await p.close();
  p=await context.newPage();
  await p.goto(origin+'/');
  await sw(p);
  await p.waitForFunction(async()=>!(await caches.keys()).includes('horarios-20261212-sticky-arrivals'),null,{timeout:12000});
  await p.goto(origin+'/index.html?refresh=1');
  await p.goto(origin+'/aviso-legal.html');
  await p.goto(origin+'/?refresh=2');
  await context.setOffline(true);
  await p.goto(origin+'/aviso-legal.html?refresh=3');
  assert.match(await p.title(),/aviso|legal/i);
  await p.goto(origin+'/index.html?refresh=4');
  assert.match(await p.title(),/Horarios de Buses y Trenes/i);
  console.log('PASS offline Home and Aviso legal remain distinct; index alias and refresh normalize');
  await context.setOffline(false);
  legalStatus=503;
  let r=await p.goto(origin+'/aviso-legal.html');
  assert.equal(r.status(),200);assert.match(await p.title(),/aviso|legal/i);
  legalStatus=404;
  r=await p.goto(origin+'/aviso-legal.html');assert.equal(r.status(),404);
  console.log('PASS upstream 503 falls back to cache and 404 remains 404');
  await context.close();
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack||e.message);server.close();process.exitCode=1;});
