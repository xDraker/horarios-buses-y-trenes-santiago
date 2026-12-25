const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const fixture=path.join(__dirname,'fixtures','planner-alternatives-v171.json');
const origin=process.env.PLANNER_TEST_ORIGIN||'http://127.0.0.1:4173';
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
  try{
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
      await context.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin!==origin)return r.abort();
        if(u.pathname==='/gtfs-data.json'&&process.env.PLANNER_REAL_FEED!=='1')return r.fulfill({path:fixture,contentType:'application/json'});
        return r.continue();
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      try{
        await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
        await selectMode(page,'planner');
        await page.locator('#originInput').fill('Parque Bustamante');
        await page.locator('#destinationInput').fill('Protectora de la Infancia');
        await page.locator('#plannerDate').fill('2026-12-21');
        await page.locator('#transferMinutes').selectOption('2');
        await page.locator('#latestDepartureMode').check();
        await page.locator('#searchRoute').click();
        const cards=page.locator('#plannerResults .route-card');
        await cards.nth(1).waitFor();
        assert.equal(await cards.count(),2);
        const values=await cards.allTextContents();
        assert.match(values[0],/2 transbordo\(s\).*Última salida disponible.*22:44/);
        assert.match(values[1],/1 transbordo\(s\).*Menos transbordos.*22:35/);
        assert.match(values[1],/Vicente Valdés/);
        assert.doesNotMatch(values[1],/Rojas Magallanes/);
        assert.deepEqual(errors,[]);
        // Normal time mode is unchanged; it does not display a last-departure criterion.
        await page.locator('#latestDepartureMode').uncheck();
        await page.locator('#plannerTime').fill('22:00');
        await page.locator('#searchRoute').click();
        await cards.first().waitFor();
        assert.doesNotMatch((await cards.allTextContents()).join('\n'),/Última salida disponible|Menos transbordos/);
        console.log('Planner Chromium '+width+' px: two valid latest-departure options; normal query unchanged.');
      }finally{await context.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
