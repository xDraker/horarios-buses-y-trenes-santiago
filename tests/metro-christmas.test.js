const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const { chromium }=require('playwright');
const http=require('node:http'),path=require('node:path');
const base=process.env.CHRISTMAS_BASE_APP;
const types={'.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'};
const fields=(p,id)=>p.locator('#'+id);
const mode=(p,name)=>selectMode(p,name);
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
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  const values={};
  try{
    await p.goto(origin+'/'+version+'/',{waitUntil:'domcontentloaded'});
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
  await new Promise(r=>serve.listen(0,'127.0.0.1',r));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
    const url='http://127.0.0.1:'+serve.address().port;
    const widths=base?[1280,390]:[1280];
    for(const width of widths){
      const candidate=await collect(browser,url,'candidate',width);
      const x=candidate.values[date];
      assert.ok(x.firstNotice&&x.planNotice);
      for(const v of [...x.first,...x.plan])assert.doesNotMatch(v,/05:25|06:58/);
      const day=candidate.core.find(x=>x.date===date);
      assert.ok(day.metro.length>0&&day.metro.every(([id,sec])=>id!=='V'&&sec>=27000));
      if(base){
        const control=await collect(browser,url,'control',width);
        assert.ok(control.values[date].first.some(x=>x.includes('05:25')));
        assert.ok(control.values[date].plan.some(x=>x.includes('05:25')));
        for(const d of dates.filter(d=>d!==date))assert.deepEqual(candidate.values[d],control.values[d],d);
        assert.deepEqual(candidate.core.map(({metro,...x})=>x),control.core.map(({metro,...x})=>x));
        for(const d of dates.filter(d=>d!==date))assert.deepEqual(candidate.core.find(x=>x.date===d).metro,control.core.find(x=>x.date===d).metro,d);
      }
      console.log('Chromium '+width+' px: Navidad sin viernes hábil ni salidas anteriores a 07:30; '+(base?'18, 24 y 27 dic, Tren Nos, Rancagua y EFE sin cambios frente al control.':'candidato correcto.'));
    }
  }finally{await browser?.close();await new Promise(r=>serve.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
