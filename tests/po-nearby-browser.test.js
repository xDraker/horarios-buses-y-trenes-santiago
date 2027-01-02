const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [320,390,768,1280]){
      const context=await browser.newContext({viewport:{width,height:820},timezoneId:'America/Santiago',serviceWorkers:'block'});
      // Coordenadas públicas del paradero PC7, no de un teléfono.
      await context.addInitScript(()=>{
        Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok){ok({coords:{latitude:-33.4360346956821,longitude:-70.60820495982641,accuracy:10}});}}});
      });
      await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-18T22:27:00Z')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await selectMode(page,'po');
      const geo=page.locator('#locatePo'),list=page.locator('#locatePoNearby');
      assert.equal(await list.isVisible(),false);
      await geo.click();
      await list.getByRole('button').first().waitFor();
      await page.getByRole('status').filter({hasText:/Resultados dentro de 500 m/}).waitFor();
      const snapshot=await list.getByRole('button').evaluateAll(buttons=>buttons.map(b=>{
        const label=b.querySelector('.nearby-result-info strong')?.textContent;
        const [code,name,legacyDistance]=(label||b.textContent).split(' · ');
        const distance=b.querySelector('.nearby-result-distance')?.firstChild?.textContent||legacyDistance;
        return {code,name,distance,overflow:b.scrollWidth-b.clientWidth,nowrap:getComputedStyle(b).whiteSpace==='nowrap',height:b.getBoundingClientRect().height};
      }));
      assert.equal(snapshot[0].code,'PC7');
      assert.equal(snapshot[0].name,(baseline?'PC7-':'')+'Av. Pedro de Valdivia / esq. Avenida Pocuro');
      if(!baseline){
        assert.ok(snapshot.every(b=>!b.nowrap&&b.overflow<=1&&b.height>=44),JSON.stringify(snapshot));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
        assert.equal(await list.getAttribute('aria-label'),'Paraderos cercanos');
      }
      const item=list.getByRole('button',{name:/^PC7 · /});
      await item.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#poStop').inputValue(),'PC7');
      await page.locator('#poResults').getByText(/PC7/).first().waitFor();
      await geo.click();
      assert.equal(await list.isVisible(),false);
      assert.equal(await page.locator('#poStop').inputValue(),'PC7');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,stops:snapshot}));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
