const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./fixtures/red-destination-audit-v171.json');
const followup=require('./fixtures/red-b02n-pa88-20261225.json');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const date=process.env.TEST_QUERY_DATE||'2026-12-24';
const cases=[
  {stop:'PI234',time:'19:00',expected:[['421','San Carlos De Apoquindo'],['I12','Pueblito La Farfan']]},
  {stop:'PD1429',time:'19:00',expected:[['D10','(M) Carlos Valdovino']]},
  {stop:'PE1282',time:'19:00',expected:[['E18','(M) Bellavista De La Florida'],['F25','(M) Bellavista De La Florida']]},
  {stop:'PG1583',time:'19:00',expected:[['F05','Pie Andino'],['G22','(M) La Cisterna'],['228','Estacion San Bernardo']],opposite:[['228','(M) La Cisterna']],aliases:[['228','Angelmó']]},
  {stop:'PG1585',time:'19:00',expected:[['G18','(M) Lo Ovalle'],['G12','Av. Lo Espejo']],opposite:[['G12','(M) Lo Ovalle']],aliases:[['G12','Cementerio Metropolitano']]},
  {stop:'PA88',time:'23:58',expected:[['B02n','© El Barrero - Plaza Italia']]},
  {stop:'PA88',time:'00:40',followup:true,expected:[['B02n','© El Barrero - Plaza Italia']]},
  {stop:'PF89',time:'19:00',expected:[['F03','Plaza San Bernardo']],aliases:[['F03','San Bernardo']]}
];
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
 try{
  for(const width of [390,1280])for(const sample of cases){
   const entry=sample.followup?followup:fixture.stops.find(x=>x.stop===sample.stop);
   const testDate=sample.followup?(process.env.TEST_QUERY_DATE||'2026-12-25'):date;
   const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/'+sample.stop)return route.fulfill({json:{date:testDate,time:sample.time,services:entry.services.map(s=>({...s,buses:s.buses||[]}))}});
    return u.origin===new URL(url).origin?route.continue():route.abort();
   });
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install({time:new Date(testDate+'T'+sample.time+':00-03:00')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.locator('#arrivalQuery').fill(sample.stop);
   await page.locator('#arrivalQuery').press('Enter');
   const result=page.locator('#arrivalResults');
   await page.waitForFunction(()=>document.querySelector('#arrivalStatus')?.textContent.includes('Predicción RED'));
   await page.locator('#arrivalScheduled').check();
   await result.getByText(/Estimaciones independientes de RED/).waitFor();
   const read=code=>result.locator('tbody tr').evaluateAll((rows,service)=>rows.filter(r=>r.cells[0].querySelector('.transport-badge')?.textContent.trim().toLowerCase()===service.toLowerCase()).map(r=>({destination:r.cells[0].querySelector('small').textContent,live:r.cells[1].textContent,planned:r.cells[2]?.textContent})),code);
   for(const [code,destination] of sample.expected){
    const rows=await read(code),matched=rows.filter(r=>r.destination.startsWith(destination)&&r.live!=='Sin predicción');
    assert.equal(matched.length,1,JSON.stringify({sample,code,rows}));assert.match(matched[0].planned,/\d\d:\d\d:\d\d/);
    assert.equal(rows.filter(r=>r.live!=='Sin predicción').length,1,JSON.stringify({sample,code,rows}));
    if(sample.followup){
     assert.equal(rows.length,1);assert.match(matched[0].live,/Mas de 40 min/);
     if(testDate==='2026-12-25')assert.deepEqual(matched[0].planned.match(/\d\d:\d\d:\d\d/g),['01:08:03','01:36:59','02:06:59']);
    }
   }
   for(const [code,red] of sample.aliases||[]){
    const rows=await read(code);assert.ok(rows.some(r=>r.destination.includes('RED: '+red)&&r.live!=='Sin predicción'));
   }
   for(const [code,dest] of sample.opposite||[]){
    const rows=await read(code);assert.ok(rows.some(r=>r.destination===dest&&r.live==='Sin predicción'&&/\d\d:\d\d:\d\d/.test(r.planned)),JSON.stringify({sample,rows}));
   }
   for(const [code,red,planned] of sample.separate||[]){
    const rows=await read(code);
    assert.ok(rows.some(r=>r.destination===red&&r.planned==='—'),JSON.stringify({sample,code,rows}));
    assert.ok(rows.some(r=>r.destination===planned&&r.live==='Sin predicción'&&/\d\d:\d\d:\d\d/.test(r.planned)),JSON.stringify({sample,code,rows}));
   }
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({stop:sample.stop,width,matched:sample.expected.length,keptSeparate:sample.separate?.length||0}));
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
