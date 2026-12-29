const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./fixtures/red-103-pc8-20261229.json');
const url='http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
 try {
  for(const width of [320,390,1280]){
   const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/PC8')
      return route.fulfill({json:{date:fixture.date,time:fixture.time,services:fixture.services}});
    return u.origin===new URL(url).origin?route.continue():route.abort();
   });
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.clock.install({time:new Date(fixture.date+'T'+fixture.time+':00-03:00')});
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.locator('#arrivalQuery').fill(fixture.stop);
   await page.locator('#arrivalQuery').press('Enter');
   await page.waitForFunction(()=>document.querySelector('#arrivalStatus')?.textContent.includes('Predicción RED'));
   await page.locator('#arrivalScheduled').check();
   await page.locator('#arrivalResults').getByText(/Estimaciones independientes de RED/).waitFor();
   const rows=await page.locator('#arrivalResults tbody tr').evaluateAll(rows=>rows.map(r=>({code:r.cells[0].querySelector('.transport-badge')?.textContent.trim(),destination:r.cells[0].querySelector('small')?.textContent,live:r.cells[1].textContent,planned:r.cells[2]?.textContent})));
   const service=rows.filter(r=>r.code==='103');
   assert.equal(service.length,1,JSON.stringify(rows));
   assert.match(service[0].destination,/San Luis De Macul/);
   assert.match(service[0].destination,/RED: San Joaquín/);
   assert.match(service[0].live,/No hay buses que se dirijan al paradero/);
   assert.match(service[0].planned,/\d\d:\d\d:\d\d/);
   const control=rows.filter(r=>r.code==='117');
   assert.equal(control.length,1);
   assert.match(control[0].live,/Entre 18 Y 22 min/);
   assert.match(control[0].planned,/\d\d:\d\d:\d\d/);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({width,rows}));
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
