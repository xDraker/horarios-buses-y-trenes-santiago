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
async function collect(browser,origin,version,width){
  const c=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
  const errors=[];
  await c.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin)return r.continue();
    if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/PA433')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{date:'18-12-2026',time:'14:10',services:[{service:'QA1',destination:'Destino de prueba',buses:[{eta:'4 min',distance:315}]}]}});
    return r.abort();
  });
  const p=await c.newPage();
  await p.clock.setFixedTime(new Date('2026-12-18T17:10:00Z'));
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
    await mode(p,'arrivals');
    await fields(p,'arrivalMode').selectOption('bus');
    await fields(p,'arrivalQuery').fill('PA433');
    await fields(p,'arrivalQuery').press('Enter');
    await p.locator('#arrivalResults tbody tr').first().waitFor();
    const live=await fields(p,'arrivalResults').innerText();
    assert.match(live,/QA1/);assert.match(live,/4 min/);
    assert.doesNotMatch(live,/Programado/);
    await fields(p,'arrivalScheduled').check();
    await p.getByRole('columnheader',{name:'Programado',exact:true}).waitFor();
    await p.waitForFunction(()=>!document.querySelector('#arrivalResults').textContent.includes('Cargando horarios programados'));
    const combined=await fields(p,'arrivalResults').innerText();
    assert.match(combined,/QA1/);
    assert.match(combined,/Programado/i);
    const normalize=x=>x.split('\n').slice(0,9).join('\n');
    assert.deepEqual(errors,[]);
    return {values,core,live:normalize(live),combined:normalize(combined)};
  }finally{await c.close();}
}

(async()=>{
 await new Promise(r=>serve.listen(0,'127.0.0.1',r));let browser;
 try{
   browser=await chromium.launch({headless:true});
   const url='http://127.0.0.1:'+serve.address().port;
   for(const width of [1280,390]){
     const control=await collect(browser,url,'control',width);
     const candidate=await collect(browser,url,'candidate',width);
     assert.deepEqual(candidate,control);
     assert.ok(candidate.values[date].firstNotice&&candidate.values[date].planNotice);
     console.log(width+' px: misma predicción RED simulada y opción de horarios programados; mismos resultados de Metro (incluido 25/12), Planificador, Nos, Rancagua y EFE. Sin llamadas al predictor real.');
   }
 } finally{await browser?.close();await new Promise(r=>serve.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1;});
