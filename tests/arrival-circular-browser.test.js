const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const date=process.env.TEST_QUERY_DATE||'2026-12-24';
const clock=process.env.TEST_QUERY_TIME||'23:29';
const baseline=process.env.TEST_BASELINE==='1';
const cases=[
  {stop:'PG1780',service:'G09',direction:'1',live:'Santa Margarita',po:'© Santa Margarita - Lo Blanco',eta:'Mas de 34 min',distance:10788,times:['23:40:46','23:57:26','00:14:06']},
  {stop:'PG1202',service:'F03',direction:'2',live:'Metro Pza. Puente Alto',po:'(M) Plaza Puente Alto',times:['23:30:00','23:45:00']},
  {stop:'PG2063',service:'G39',direction:'1',live:'Santa Margarita',po:'© Lo Espejo - Santa Mercedes',times:['23:38:08','23:55:48','00:13:48']},
  {stop:'PG1200',service:'G39',direction:'1',live:'Villa Cordillera',po:'© Lo Espejo - Santa Mercedes',times:['23:34:52','23:52:52']}
];
const emptyStatus='No hay buses que se dirijan al paradero';
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [390,1280])for(const sample of cases){
      const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
      await context.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/'+sample.stop){
          const record={service:sample.service,direction:sample.direction,destination:sample.live,buses:sample.eta?[{eta:sample.eta,distance:sample.distance}]:[],status:emptyStatus};
          const other={service:'G09',direction:'1',destination:'Santa Margarita',buses:[],status:emptyStatus};
          return route.fulfill({json:{date,time:clock,services:[record,...(['PG1202','PG1200'].includes(sample.stop)?[other]:[])]}});
        }
        return u.origin===new URL(url).origin?route.continue():route.abort();
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.clock.install({time:new Date(date+'T'+clock+':00-03:00')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.locator('#arrivalQuery').fill(sample.stop);
      await page.locator('#arrivalQuery').press('Enter');
      const result=page.locator('#arrivalResults');
      await result.getByText(sample.live,{exact:true}).first().waitFor();
      const read=()=>result.locator('tbody tr').evaluateAll((rows,service)=>rows.filter(r=>r.cells[0].querySelector('.transport-badge')?.textContent.trim()===service).map(r=>({destination:r.cells[0].querySelector('small').textContent,live:r.cells[1].textContent,planned:r.cells[2]?.textContent})),sample.service);
      assert.equal((await read()).length,1);
      await page.locator('#arrivalScheduled').check();
      await result.getByText(/Estimaciones independientes de RED/).waitFor();
      const rows=await read(),planned=rows.find(r=>r.destination.startsWith(sample.po));
      assert.ok(planned,JSON.stringify({sample,rows}));
      assert.match(planned.planned,/\d\d:\d\d:\d\d/);
      if(date==='2026-12-24'&&clock==='23:29')assert.deepEqual(planned.planned.match(/\d\d:\d\d:\d\d/g),sample.times);
      const expected=sample.eta||emptyStatus;
      if(baseline){
        assert.equal(rows.length,2,JSON.stringify(rows));
        assert.equal(planned.live,'Sin predicción');
      }else{
        assert.equal(rows.length,1,JSON.stringify(rows));
        assert.ok(planned.live.includes(expected),JSON.stringify(planned));
        if(sample.service!=='F03')assert.ok(planned.destination.includes('RED: '+sample.live));
      }
      await page.locator('#arrivalScheduled').uncheck();
      await result.getByText(sample.live,{exact:true}).first().waitFor();
      assert.equal(await result.getByRole('columnheader').count(),2);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({stop:sample.stop,service:sample.service,width,rows:rows.length,planned}));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
