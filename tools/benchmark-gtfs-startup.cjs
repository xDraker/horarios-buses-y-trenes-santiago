const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const root=process.argv[2],fixtureTime=new Date('2026-12-19T14:00:00Z');
const gtfsPath=/\/gtfs-data\.json(?:\?|$)/;
const mockURL='https://red-transporte-backend.onrender.com/api/predictions/PA1';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--proxy-server=http://127.0.0.1:9','--disable-background-networking']});
  async function open(version, options={}){
    const context=await browser.newContext({viewport:{width:412,height:823},serviceWorkers:options.sw?'allow':'block'});
    const page=await context.newPage(),hits=[],errors=[];
    page.on('request',r=>hits.push(r.url()));
    page.on('pageerror',e=>errors.push(e.message));
    if(!options.sw)await context.route('**/*',async route=>{
      const u=route.request().url();
      if(options.failGtfs&&gtfsPath.test(u)&&(typeof options.failGtfs!=='function'||options.failGtfs()))return route.fulfill({status:503,body:'fixture unavailable'});
      if(options.delayGtfs&&gtfsPath.test(u))await new Promise(r=>setTimeout(r,2200));
      if(u.startsWith(root))return route.continue();
      if(u===mockURL)return route.fulfill({json:{date:'2026-12-19',time:'11:00',services:[]},headers:{'access-control-allow-origin':'*'}});
      return route.abort();
    });
    if(options.time)await page.clock.setFixedTime(options.time);
    else await page.clock.setFixedTime(fixtureTime);
    if(options.restore)await page.addInitScript(()=>{
      if(sessionStorage.getItem('fixture-initialized'))return;
      sessionStorage.setItem('fixture-initialized','1');
      sessionStorage.setItem('horarios-auto-refresh-state',JSON.stringify({mode:'planner',fields:{originInput:{value:'Los Héroes'},destinationInput:{value:'Inés de Suárez'},plannerTime:{value:'12:00'},plannerDate:{value:'2026-12-19'}}}));
    });
    await page.addInitScript(()=>{
      window.lab={lcp:0,blocking:0};
      new PerformanceObserver(l=>{for(const i of l.getEntries())lab.lcp=i.startTime;}).observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(l=>{for(const i of l.getEntries())if(i.startTime<2500)lab.blocking+=Math.max(0,i.duration-50);}).observe({type:'longtask',buffered:true});
    });
    const client=await context.newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate',{rate:4});
    await page.goto(root+version+'/',{waitUntil:'domcontentloaded'});
    return {context,page,hits,errors};
  }
  function noErrors(errors){assert.deepEqual(errors,[]);}
  const scores={baseline:[],candidate:[]};
  try{
    for(const order of [['baseline','candidate'],['candidate','baseline'],['baseline','candidate']]){
      for(const v of order){
        const {page,context,hits,errors}=await open(v);
        await page.waitForFunction(()=>performance.now()>=2500);
        scores[v].push({...await page.evaluate(()=>{
          return {lcp:Math.round(lab.lcp),blocking:Math.round(lab.blocking)};
        }),requests:hits.filter(x=>/\/(gtfs-(data|source)|efe-trips)\.json$/.test(x)).map(x=>x.split('/').at(-1))});
        assert.equal(hits.some(x=>gtfsPath.test(x)),v==='baseline');
        noErrors(errors);
        await context.close();
      }
    }
    console.log(JSON.stringify(scores));
    const snapshots=[];
    for(const v of ['baseline','candidate']){
      const {page,context,hits,errors}=await open(v);
      await page.locator('#arrivalQuery').fill('PA1');
      await page.locator('#searchArrivals').click();
      await page.locator('#arrivalStatus').getByText(/RED no informó servicios/).waitFor();
      if(v==='candidate')assert.equal(hits.some(x=>gtfsPath.test(x)),false);
      const red=await page.locator('#arrivalResults').innerHTML();
      const railStart=Date.now();
      await page.locator('.mode-button[data-mode="planner"]').click();
      await page.locator('#originInput').fill('Los Héroes');
      await page.locator('#destinationInput').fill('Inés de Suárez');
      await page.locator('#plannerTime').fill('12:00');
      await page.locator('#searchRoute').click();
      await page.waitForFunction(()=>document.querySelector('#plannerResults').textContent.includes('Suárez'));
      assert.equal(hits.filter(x=>gtfsPath.test(x)).length,1);
      console.log(v+' cold planner request-to-result '+(Date.now()-railStart)+' ms (local laboratory)');
      snapshots.push([red,await page.locator('#plannerResults').innerHTML()]);
      noErrors(errors);
      await context.close();
    }
    assert.deepEqual(snapshots[0],snapshots[1]);
    console.log('Same mocked RED and rail planner output; candidate single heavy fetch only on rail demand.');
    {
      const {page,context,hits,errors}=await open('candidate',{restore:true});
      await page.waitForFunction(()=>document.querySelector('#plannerResults').textContent.includes('Suárez'));
      assert.equal(hits.filter(x=>gtfsPath.test(x)).length,1);
      noErrors(errors); await context.close();
      console.log('Restored planner auto-runs with the same rail date and station fields.');
    }
    {
      const {page,context,hits}=await open('candidate',{time:new Date('2027-01-01T14:00:00Z')});
      await page.locator('#feedNotice').getByText(/venció el 2026-12-31/).waitFor();
      assert.equal(hits.some(x=>gtfsPath.test(x)),false);
      await context.close();
      console.log('Expired coverage visible from marker before heavy GTFS.');
    }
    {
      const {page,context}=await open('candidate',{failGtfs:true});
      await page.locator('.mode-button[data-mode="planner"]').click();
      await page.waitForFunction(()=>document.querySelector('#plannerResults').textContent.includes('No fue posible cargar'));
      await page.locator('.mode-button[data-mode="po"]').click();
      await page.locator('#poRoute').fill('106');
      await page.locator('#poSearch').click();
      await page.waitForFunction(()=>document.querySelector('#poResults').textContent.includes('106'));
      await page.locator('.mode-button[data-mode="arrivals"]').click();
      await page.locator('#arrivalQuery').fill('PA1');
      await page.locator('#searchArrivals').click();
      await page.locator('#arrivalStatus').getByText(/RED no informó servicios/).waitFor();
      await context.close();
      console.log('Offline GTFS failure is isolated: PO and mocked live RED remain available.');
    }
    {
      let initialFailure=true;
      const {page,context,hits}=await open('candidate',{failGtfs:()=>{const fail=initialFailure;initialFailure=false;return fail;}});
      await page.locator('.mode-button[data-mode="planner"]').click();
      await page.waitForFunction(()=>document.querySelector('#plannerResults').textContent.includes('No fue posible cargar'));
      await page.locator('.mode-button[data-mode="arrivals"]').click();
      await page.locator('.mode-button[data-mode="daily"]').click();
      await page.waitForFunction(()=>!document.querySelector('#dailySearch').disabled);
      assert.equal(hits.filter(x=>gtfsPath.test(x)).length,2);
      await context.close();
      console.log('A new explicit rail demand retries a failed load.');
    }
    {
      const results=[];
      for(const v of ['baseline','candidate']){
        const {page,context,errors}=await open(v,{delayGtfs:true});
        await page.locator('.mode-button[data-mode="bus"]').click();
        if(v==='candidate')await page.locator('#busSearchInput').fill('506');
        await page.waitForFunction(()=>!document.querySelector('#searchRoute').disabled);
        await page.locator('#busDate').fill('2026-12-19');
        if(v==='baseline')await page.locator('#busSearchInput').fill('506');
        await page.locator('#busResults .bus-table').waitFor();
        const first=await page.locator('#busResults .bus-table').innerHTML();
        await page.locator('#busDepartureMode').selectOption('last');
        const last=await page.locator('#busResults .bus-table').innerHTML();
        results.push([await page.locator('#busDate').inputValue(),await page.locator('#busDate').getAttribute('min'),await page.locator('#busDate').getAttribute('max'),first,last]);
        noErrors(errors); await context.close();
      }
      assert.deepEqual(results[0],results[1]);
      console.log('Delayed full feed: bus date and both first and last departures match baseline.');
    }
    {
      const {page,context,errors}=await open('candidate',{sw:true});
      await page.waitForFunction(()=>navigator.serviceWorker.controller);
      await page.waitForFunction(async()=>!!await caches.match('gtfs-data.json'),null,{timeout:30000});
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(async()=>!!await caches.match(location.href)&&!!await caches.match(document.querySelector('script[src^="app.js"]').src));
      await context.setOffline(true);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>!document.querySelector('#searchRoute').disabled);
      assert.equal(await page.locator('#gtfsSource').textContent(),'GTFS V171.20261114 · 2026-11-14 a 2026-12-31');
      noErrors(errors); await context.close();
      console.log('PWA caches GTFS in idle warming; offline reload restores GTFS without an online rail click.');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
