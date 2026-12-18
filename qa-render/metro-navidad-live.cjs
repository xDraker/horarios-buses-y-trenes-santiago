const assert=require('node:assert/strict');
const fs=require('node:fs');
const { chromium }=require('playwright');
const http=require('node:http'),path=require('node:path');
const base=process.env.CHRISTMAS_BASE_APP;
const types={'.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'};
const fields=(p,id)=>p.locator('#'+id);
const mode=(p,name)=>p.locator('.mode-button[data-mode="'+name+'"]').click();
const date='2026-12-25';
const dates=['2026-12-18','2026-12-24',date,'2026-12-27'];
const serve=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const prefix=u.pathname.startsWith('/control/')?'/control':'/candidate';
  const root=process.cwd(), p=u.pathname.slice(prefix.length)||'/';
  const gtfsFixture=process.env.CHRISTMAS_REAL_FEED!=='1'&&p==='/gtfs-data.json';
  const file=p==='/app.js'&&prefix==='/control'?base:path.resolve(root,'.'+(gtfsFixture?'/tests/fixtures/metro-navidad-v171.json':p==='/'?'/index.html':p));
  if(!file||(file!==base&&!file.startsWith(root+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){
    res.writeHead(404);res.end();return;
  }
  res.writeHead(200,{'Content-Type':types[path.extname(p==='/'?'/index.html':p)]||'application/octet-stream'});
  fs.createReadStream(file).pipe(res);
});
async function collect(browser,origin,version,width){
  const c=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
  const errors=[];
  await c.route('**/*',r=>(() => { const u=new URL(r.request().url()); if(u.origin!==origin || /\/api\//.test(u.pathname))return r.abort(); if(u.pathname==='/app.js'&&version==='control')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(base)}); return r.continue(); })());
  const p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  const values={};
  try{
    await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
    for(const d of dates){
      await mode(p,'last');
      await fields(p,'trainDepartureMode').selectOption('first');
      await fields(p,'lastStationInput').fill('Los Dominicos');
      await fields(p,'lastDate').fill(d);
      await fields(p,'showLastTrains').click();
      await p.locator('#lastTrainResults tr').nth(1).waitFor();
      const first=await p.locator('#lastTrainResults tbody tr').allTextContents();
      const firstNotice=(await fields(p,'lastTrainResults').innerText()).includes('Metro en Navidad');
      await fields(p,'trainDepartureMode').selectOption('last');
      await fields(p,'showLastTrains').click();
      await p.locator('#lastTrainResults tr').nth(1).waitFor();
      const last=await p.locator('#lastTrainResults tbody tr').allTextContents();
      await mode(p,'planner');
      await fields(p,'originInput').fill('Los Dominicos');
      await fields(p,'destinationInput').fill('Hernando de Magallanes');
      await fields(p,'plannerDate').fill(d);
      await fields(p,'plannerTime').fill('05:20');
      await p.getByRole('button',{name:'Buscar recorrido'}).click();
      await p.locator('#plannerResults .route-card').first().waitFor();
      const plan=await p.locator('#plannerResults .route-card').allTextContents();
      const planNotice=(await fields(p,'plannerResults').innerText()).includes('Metro en Navidad');
      values[d]={first,last,plan,firstNotice,planNotice};
    }
    const core=await p.evaluate(()=>{
      const dates=['2026-12-18','2026-12-24','2026-12-25','2026-12-27'];
      const outputs=dates.map(d=>({
        date:d,
        rail:upcomingDepartures(resolveStation('Nos').key,'tren',d,0,12).map(x=>[x.trip[0],x.departure]),
        regional:upcomingDepartures(resolveStation('Rancagua').key,'rancagua',d,0,12).map(x=>[x.trip[0],x.departure]),
        efe:efeFor('rancagua',d)?efeRows('Estación Central',d,0,8).map(x=>x.departure):[],
        metro:upcomingDepartures(resolveStation('Los Dominicos').key,'metro',d,0,Infinity).map(x=>[x.trip[1],x.departure])
      }));
      return outputs;
    });
    assert.deepEqual(errors,[]);
    return {values,core};
  }finally{await c.close();}
}

(async()=>{
const origin='https://horariosbustrenmetrostgo.runs-on.dev';
const crypto=require('node:crypto');
const res=await fetch(origin+'/app.js?v=20261218-metro-navidad',{cache:'no-store'});
assert.ok(res.ok,'app.js HTTP '+res.status);
const bytes=Buffer.from(await res.arrayBuffer());
assert.equal(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'e6ffbbac29c16f1ee7b2b925477a95fda01aaa22','live app.js identity');
const index=await fetch(origin+'/',{cache:'no-store'});
assert.ok(index.ok);
assert.match(await index.text(),/app\.js\?v=20261218-metro-navidad/);
const browser=await chromium.launch({headless:true});
try{
for(const width of [1280,390]){
const candidate=await collect(browser,origin,'live',width);
const x=candidate.values[date];
assert.ok(x.firstNotice&&x.planNotice);
for(const v of [...x.first,...x.plan])assert.doesNotMatch(v,/05:25|06:58/);
const day=candidate.core.find(x=>x.date===date);
assert.ok(day.metro.length>0&&day.metro.every(([id,sec])=>id!=='V'&&sec>=27000));
const control=await collect(browser,origin,'control',width);
assert.ok(control.values[date].first.some(x=>x.includes('05:25')));
assert.ok(control.values[date].plan.some(x=>x.includes('05:25')));
for(const d of dates.filter(d=>d!==date))assert.deepEqual(candidate.values[d],control.values[d],d);
assert.deepEqual(candidate.core.map(({metro,...x})=>x),control.core.map(({metro,...x})=>x));
for(const d of dates.filter(d=>d!==date))assert.deepEqual(candidate.core.find(x=>x.date===d).metro,control.core.find(x=>x.date===d).metro,d);
console.log(width+' px: Metro 25/12 sin el 05:25 incorrecto ni salidas antes de 07:30; aviso en Primeros trenes y Planificador. Sin cambios el 18, 24 y 27 ni en Nos, Rancagua y EFE.');
}
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});