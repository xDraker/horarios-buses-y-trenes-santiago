const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
const START=14*3600+35*60,END=START+3600;
const times=s=>Array.from(s.matchAll(/(\d{2}):(\d{2})(?::(\d{2}))?/g),m=>+m[1]*3600+ +m[2]*60+ +(m[3]||0));
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [390,1280]){
      const ctx=await browser.newContext({viewport:{width,height:820},timezoneId:'UTC',serviceWorkers:'block'});
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-18T17:35:00Z')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
      const panel=mode=>selectMode(page,mode);
      const cells=selector=>page.locator(selector).allTextContents().then(all=>all.flatMap(times));
      const check=(all,limited)=>{
        assert.ok(all.some(t=>t<START)&&all.some(t=>t>END));
        assert.ok(limited.length>0&&limited.length<all.length);
        if(baseline)assert.ok(limited.some(t=>t>END));
        else assert.ok(limited.every(t=>t>=START&&t<=END),JSON.stringify(limited));
      };
      await panel('daily');
      await page.locator('#dailyMode').selectOption('metro');
      await page.locator('#dailyStation').fill('Los Héroes');
      await page.locator('#dailyStation').press('Tab');
      const rail='#dailyResults tbody td:last-child';
      await page.locator(rail).first().waitFor();
      assert.equal(await page.locator('#dailyDate').inputValue(),'2026-12-18');
      const railAll=await cells(rail);
      await page.locator('#dailyFromNow').check();
      const railFiltered=await cells(rail);check(railAll,railFiltered);
      await page.locator('#dailyDate').fill('2026-12-17');
      assert.equal(await page.locator('#dailyFromNow').isDisabled(),true);
      assert.ok((await cells(rail)).some(t=>t<START));
      await page.locator('#dailyDate').fill('2026-12-18');
      await page.locator('#dailyFromNow').uncheck();
      assert.deepEqual(await cells(rail),railAll);
      await page.locator('#dailyMode').selectOption('tren');
      await page.locator('#dailyStation').fill('Estación Central');
      await page.locator('#dailyStation').press('Tab');
      const trenAll=await cells(rail);
      await page.locator('#dailyFromNow').check();
      const trenFiltered=await cells(rail);check(trenAll,trenFiltered);
      await panel('po');
      await page.locator('#poStop').fill('PC7');
      await page.locator('#poSearch').click();
      const po='#poResults tbody td:last-child';
      await page.locator(po).first().waitFor({state:'attached'});
      const poAll=await cells(po);
      await page.locator('#poFromNow').check();
      const poFiltered=await cells(po);check(poAll,poFiltered);
      await page.locator('#poFromNow').uncheck();
      assert.deepEqual(await cells(po),poAll);
      await page.locator('#poRoute').fill('103');
      assert.equal(await page.locator('#poFromNow').isVisible(),false);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,railAll:railAll.length,railFiltered:railFiltered.length,railLast:Math.max(...railFiltered),trenAll:trenAll.length,trenFiltered:trenFiltered.length,trenLast:Math.max(...trenFiltered),poAll:poAll.length,poFiltered:poFiltered.length,poLast:Math.max(...poFiltered)}));
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
