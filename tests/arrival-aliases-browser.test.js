const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
const cases=[
  {stop:'PC495',service:'501',direction:'2',live:'Metro Pque. Bustamante',po:'(M) Parque Bustamante'},
  {stop:'PC467',service:'504',direction:'1',live:'Hosp. Dipreca',po:'Hospital Dipreca'}
];

(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [390,1280])for(const sample of cases){
      const context=await browser.newContext({viewport:{width,height:820},timezoneId:'America/Santiago',serviceWorkers:'block'});
      await context.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/'+sample.stop){
          const service={service:sample.service,destination:sample.live,direction:sample.direction,buses:[{eta:'Entre 4 Y 8 min',distance:977}]};
          return route.fulfill({json:{date:'18-12-2026',time:'19:12',services:[service]}});
        }
        return u.origin===new URL(url).origin?route.continue():route.abort();
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-18T22:12:00Z')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
      await page.locator('#arrivalQuery').fill(sample.stop);
      await page.locator('#arrivalQuery').press('Enter');
      const results=page.locator('#arrivalResults');
      await results.getByText(sample.live,{exact:true}).waitFor();
      const read=()=>results.locator('tbody tr').evaluateAll((rows,service)=>rows.filter(r=>r.cells[0].querySelector('.transport-badge')?.textContent.trim()===service).map(r=>({destination:r.cells[0].querySelector('small').textContent,live:r.cells[1].textContent,planned:r.cells[2]?.textContent})),sample.service);
      assert.equal((await read()).length,1);
      const check=page.locator('#arrivalScheduled');
      await check.check();
      await results.getByText(/Estimaciones independientes de RED/).waitFor();
      const together=await read();
      const scheduled=together.find(r=>r.destination===sample.po);
      assert.ok(scheduled,JSON.stringify(together));
      assert.match(scheduled.planned,/\d\d:\d\d:\d\d/);
      if(baseline){
        assert.equal(together.length,2,JSON.stringify(together));
        assert.equal(scheduled.live,'Sin predicción');
        assert.match(together.find(r=>r.destination===sample.live).live,/Entre 4 Y 8 min/);
      }else{
        assert.equal(together.length,1,JSON.stringify(together));
        assert.match(scheduled.live,/Entre 4 Y 8 min/);
      }
      await check.uncheck();
      await results.getByText(sample.live,{exact:true}).waitFor();
      assert.equal(await results.getByRole('columnheader').count(),2);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({stop:sample.stop,service:sample.service,width,rows:together.length,live:together.find(r=>r.live.includes('Entre')).live,scheduled:scheduled.planned,destination:scheduled.destination}));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
