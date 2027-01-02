const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.GEO_TEST_URL||'http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.GEO_BROWSER?{executablePath:process.env.GEO_BROWSER}:{}),args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
 for(const width of [320,390,412,1280]){
   const context=await browser.newContext({viewport:{width,height:844},colorScheme:width===1280?'light':'dark'});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await page.addInitScript(theme=>{
     localStorage.setItem('horarios-theme-preference-v2',theme);
     window.geoFixture=null;
     Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail){
       queueMicrotask(()=>window.geoFixture?.denied?fail({code:1}):ok({coords:window.geoFixture}));
     }}});
   },width===1280?'light':'dark');
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.evaluate(()=>document.querySelector('[data-mode="daily"]').click());
   await page.waitForFunction(()=>typeof gtfs!=='undefined'&&gtfs?.stations?.length>0);
   await page.locator('#dailyMode').selectOption('metro');
   assert.equal(await page.locator('html').getAttribute('data-theme'),width===1280?'light':'dark');
   const stop=await page.evaluate(()=>{
     const st=gtfs.stations.find(s=>s.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes('ines de suarez'));
     window.geoFixture={latitude:st.lat,longitude:st.lon,accuracy:8};
     return st.name;
   });
   const locate=page.locator('#locateDaily');
   await locate.click();
   const nearby=page.locator('#locateDailyNearby'),card=nearby.locator('.nearby-result').first();
   await card.waitFor();
   assert.match(await page.locator('#locateDailyStatus').textContent(),/5 km · precisión ±8 m/);
   assert.equal(await card.locator('strong').textContent(),stop);
   assert.match(await card.locator('.nearby-result-distance').textContent(),/0 m/);
   assert.equal(await card.locator('.metro-line-badge[data-line="6"]').count(),1);
   const normalHeight=Math.round((await card.boundingBox()).height);
   assert.ok(normalHeight>=44&&normalHeight<=66);
   await card.focus();await page.evaluate(()=>refreshScheduledGeo('daily'));
   assert.equal(await card.evaluate(el=>el===document.activeElement),true);
   await card.press('Enter');
   assert.equal(await page.locator('#dailyStation').inputValue(),stop);
   await locate.click();assert.equal(await nearby.isVisible(),false);
   await page.evaluate(()=>{
     const st=gtfs.stations.find(s=>s.lat===geoFixture.latitude&&s.lon===geoFixture.longitude);
     st.name='Estación de nombre muy largo para probar el ajuste de texto y la distancia independiente';
     st.routes=['L6','L4','L5','MTN','EFE-SF'];geoFixture.accuracy=null;
   });
   await locate.click();
   await card.waitFor();
   assert.match(await page.locator('#locateDailyStatus').textContent(),/precisión desconocida/);
   assert.match(await card.locator('strong').textContent(),/Estación de nombre muy largo/);
   assert.equal(await card.locator('.metro-line-badge').count(),3);
   const dims=await card.evaluate(el=>({width:Math.round(el.getBoundingClientRect().width),height:Math.round(el.getBoundingClientRect().height),overflow:el.scrollWidth>el.clientWidth+1,viewportOverflow:document.documentElement.scrollWidth>innerWidth+1}));
   assert.ok(dims.height>=44);assert.equal(dims.overflow,false);assert.equal(dims.viewportOverflow,false);
   await locate.click();
   await page.evaluate(()=>{geoFixture.denied=true;});
   await locate.click();
   await page.waitForFunction(()=>document.querySelector('#locateDailyStatus').textContent.includes('Permiso de ubicación denegado'));
   assert.equal(await nearby.isVisible(),false);
   if(width===390){
     await page.evaluate(()=>{geoFixture.denied=false;geoFixture.accuracy=8;document.querySelector('[data-mode="po"]').click();});
     await page.locator('#locatePo').click();
     const red=page.locator('#locatePoNearby .nearby-result').first();
     await red.waitFor();
     assert.match(await red.locator('strong').textContent(),/^\w+ · /);
     const code=(await red.locator('strong').textContent()).split(' · ')[0];
     await red.click();assert.equal(await page.locator('#poStop').inputValue(),code);
   }
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({viewport:width,normalHeight,...dims,errors:errors.length}));
   await context.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
