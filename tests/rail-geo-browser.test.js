const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const metro={lat:-33.4379,lon:-70.6342}; // Coordenadas públicas de Baquedano.
const flows=[
  {panel:'planner',id:'locatePlanner',list:'locatePlannerNearby',input:'originInput',status:'plannerStatus'},
  {panel:'arrivals',id:'locateArrival',list:'arrivalNearby',input:'arrivalQuery',status:'arrivalStatus'},
  {panel:'daily',id:'locateDaily',list:'locateDailyNearby',input:'dailyStation',status:'locateDailyStatus'},
  {panel:'last',id:'locateLastTrains',list:'locateLastTrainsNearby',input:'lastStationInput',status:'lastStatus'}
];

(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block',timezoneId:'America/Santiago'});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(site).origin?r.continue():r.abort());
      await page.addInitScript(({lat,lon})=>{
        window.testGeo={lat,lon,calls:0,deny:false};
        Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,bad){
          const s=window.testGeo;s.calls++;
          if(s.deny)bad({code:1});else ok({coords:{latitude:s.lat,longitude:s.lon,accuracy:10}});
        }}});
      },metro);
      await page.clock.install({time:new Date('2026-12-21T21:00:00-03:00')});
      await page.goto(site,{waitUntil:'domcontentloaded'});
      await page.locator('.mode-button[data-mode="planner"]').click();
      await page.waitForFunction(()=>typeof gtfs!=='undefined'&&gtfs?.stations?.length>0);
      for(const {panel,id,list,input,status} of flows){
        await page.locator('.mode-button[data-mode="'+panel+'"]').click();
        if(panel==='arrivals')await page.locator('#arrivalMode').selectOption('metro');
        const toggle=page.locator('#'+id),box=page.locator('#'+list),card=box.locator('.rail-geo-card').first();
        const field=page.locator('#'+input);
        await field.fill('');
        await toggle.click();await card.waitFor();
        assert.equal(await field.inputValue(),'');
        const key=await card.getAttribute('data-rail-station');
        assert.ok(key,'cada tarjeta debe identificar su estación');
        const name=await card.locator('strong').innerText();
        await card.focus();
        const start=await page.evaluate(()=>window.testGeo.calls);
        await page.clock.fastForward(61000);
        assert.equal(await page.evaluate(()=>window.testGeo.calls),start+1);
        assert.equal(await page.evaluate(()=>document.activeElement.dataset.railStation),key, panel+' conserva el foco');
        await page.keyboard.press('Enter');
        assert.equal(await field.inputValue(),name,'Enter selecciona la estación');
        // Si se mueve fuera del radio, devolver el foco al botón, no al documento.
        await card.focus();
        await page.evaluate(()=>{window.testGeo.lat=0;window.testGeo.lon=0;});
        await page.clock.fastForward(61000);
        assert.equal(await page.evaluate(()=>document.activeElement.id),id,panel+' devuelve el foco al botón');
        await toggle.click();
        await page.evaluate(({lat,lon})=>Object.assign(window.testGeo,{lat,lon,deny:true}),metro);
        await toggle.click();
        await page.locator('#'+status).filter({hasText:/permiso de ubicación denegado/i}).waitFor();
        assert.equal(await toggle.getAttribute('aria-busy'),null);
        assert.doesNotMatch(await toggle.innerText(),/Detener ubicación/);
        const denied=await page.evaluate(()=>window.testGeo.calls);
        await page.clock.fastForward(121000);
        assert.equal(await page.evaluate(()=>window.testGeo.calls),denied,panel+' no reintenta después de la denegación');
        // Al otorgar permiso más tarde, un clic explícito puede empezar otra búsqueda.
        await page.evaluate(()=>{window.testGeo.deny=false;});
        await toggle.click();await card.waitFor();
        assert.doesNotMatch(await page.locator('#'+status).innerText(),/permiso de ubicación denegado/i);
        await toggle.click();assert.equal(await box.isVisible(),false);
      }
      assert.deepEqual(errors,[]);
      console.log('rail geolocation: 4 panels, keyboard, permission, restart and refresh OK at '+width+' px');
      await page.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
