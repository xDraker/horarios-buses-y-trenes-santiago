const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const marker=JSON.parse(fs.readFileSync('gtfs-source.json','utf8'));
const date='2026-12-28';
if(marker.version!=='V173.20261226'){console.log('L5 V173 browser case not applicable to '+marker.version);process.exit(0);}
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
 try{
  for(const width of [390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago'});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await ctx.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
   await page.clock.setFixedTime(new Date(date+'T07:30:00-03:00'));
   await page.goto(site,{waitUntil:'domcontentloaded'});
   await selectMode(page,'daily');
   await page.waitForFunction(()=>!!gtfs&&!!gtfs.l5ExpressAdjustment);
   const state=await page.evaluate(()=>gtfs.l5ExpressAdjustment);
   if(state==='official'){console.log('L5 V173 official patterns already updated');await ctx.close();continue;}
   assert.equal(state,'estimated');
   const expected={'Pedrero':['Roja'],'Mirador':['Verde'],'Camino Agrícola':['Roja','Verde']};
   const daily=async(name,day=date)=>{
    await selectMode(page,'daily');
    await page.locator('#dailyMode').selectOption('metro');
    await page.locator('#dailyStation').fill(name);
    await page.locator('#dailyDate').fill(day);
    await page.locator('#dailyFromNow').uncheck();
    await page.locator('#dailySearch').click();
    await page.locator('#dailyResults tbody tr').first().waitFor();
    const rows=await page.locator('#dailyResults tbody tr').allTextContents();
    return rows;
   };
   const assertDaily=async(name)=>{
    const rows=await daily(name);
    for(const color of ['Roja','Verde']){
     const expr=rows.filter(r=>r.toLowerCase().includes('ruta '+color.toLowerCase()));
     assert.equal(expr.length>0,expected[name].includes(color),name+color);
     for(const r of expr){
      if(name==='Camino Agrícola'&&color==='Roja')assert.doesNotMatch(r,/Estimado · ajuste L5/);
      else assert.match(r,/Estimado · ajuste L5/);
     }
    }
    assert.match(await page.locator('#dailyResults').innerText(),/cambio de paradas/);
    const notice=page.locator('#dailyResults details[data-warning-key="l5-estimated"]');
    assert.equal(await notice.evaluate(el=>el.open),false);
    assert.match(await notice.locator('summary').innerText(),/Mostrar/);
    await notice.locator('summary').click();
    assert.match(await notice.innerText(),/las estimaciones no son horarios oficiales confirmados/i);
    await notice.locator('summary').click();
    assert.equal(await notice.locator('.operational-details').isVisible(),false);
    const counts=await page.evaluate(({name,date})=>{
      const rows=upcomingDepartures(resolveStation(name).key,'metro',date,0,Infinity);
      return [...new Set(rows.filter(r=>r.trip[7]===1).map(r=>r.trip[2]))];
    },{name,date});
    assert.equal(counts.length,expected[name].length*2,'both directions');
    return rows;
   };
   for(const name of ['Baquedano','San Joaquín','Plaza de Maipú']){
    const rows=await daily(name);
    assert.ok(rows.some(r=>/Ruta roja|Ruta verde/i.test(r)),name);
    assert.ok(rows.every(r=>!/Estimado · ajuste L5/.test(r)),name);
    assert.doesNotMatch(await page.locator('#dailyResults').innerText(),/cambio de paradas|Ruta Expresa L5 · verifica las paradas/);
    assert.doesNotMatch(await page.locator('#dailyResults .other-routes').first().innerText(),/estimaciones/);
   }
   for(const name of Object.keys(expected))await assertDaily(name);
   await page.locator('#dailyExpress').uncheck();
   assert.doesNotMatch(await page.locator('#dailyResults tbody').innerText(),/Ruta roja|Ruta verde/i);
   await page.locator('#dailyExpress').check();
   for(const day of ['2026-12-27','2027-01-01']){
    const r=await daily('Camino Agrícola',day);
    assert.ok(r.length>0);assert.ok(r.every(x=>!/ruta roja|ruta verde|ajuste L5/i.test(x)));
   }
   await selectMode(page,'arrivals');
   await page.locator('#arrivalMode').selectOption('metro');
   await page.locator('#arrivalQuery').fill('Baquedano');
   await page.locator('#searchArrivals').click();
   await page.locator('#arrivalResults tbody tr').first().waitFor();
   assert.doesNotMatch(await page.locator('#arrivalResults').innerText(),/Estimado · ajuste L5|cambio de paradas/);
   assert.doesNotMatch(await page.locator('#arrivalResults .arrival-operational').innerText(),/estimaciones/);
   await page.locator('#arrivalQuery').fill('Pedrero');
   await page.locator('#searchArrivals').click();
   await page.locator('#arrivalResults tbody tr').first().waitFor();
   assert.match(await page.locator('#arrivalResults tbody').innerText(),/Ruta roja/i);
   assert.doesNotMatch(await page.locator('#arrivalResults tbody').innerText(),/Ruta verde/i);
   assert.match(await page.locator('#arrivalResults tbody').innerText(),/Estimado · ajuste L5/);
   await selectMode(page,'last');
   await page.locator('#lastStationInput').fill('Baquedano');
   await page.locator('#lastDate').fill(date);
   await page.locator('#showLastTrains').click();
   await page.locator('#lastTrainResults tbody tr').first().waitFor();
   assert.doesNotMatch(await page.locator('#lastTrainResults').innerText(),/Estimado · ajuste L5|cambio de paradas/);
   await page.locator('#lastStationInput').fill('Mirador');
   await page.locator('#lastDate').fill(date);
   await page.locator('#showLastTrains').click();
   await page.locator('#lastTrainResults tbody tr').first().waitFor();
   assert.match(await page.locator('#lastTrainResults tbody').innerText(),/Ruta verde/i);
   assert.doesNotMatch(await page.locator('#lastTrainResults tbody').innerText(),/Ruta roja/i);
   assert.match(await page.locator('#lastTrainResults tbody').innerText(),/Estimado · ajuste L5/);
   await selectMode(page,'planner');
   await page.locator('#originInput').fill('Inés de Suárez');
   await page.locator('#destinationInput').fill('Vicente Valdés');
   await page.locator('#plannerDate').fill(date);
   await page.locator('#plannerTime').fill('07:00');
   await page.locator('#transferMinutes').selectOption('5');
   await page.locator('#searchRoute').click();
   await page.locator('#plannerResults .route-card').first().waitFor();
   const expressCards=await page.locator('#plannerResults .route-card').allTextContents();
   for(const interchange of ['Ñuble','Plaza Egaña']){
     const matched=expressCards.filter(card=>card.includes('Transbordo en '+interchange));
     assert.ok(matched.some(card=>/Ruta roja/i.test(card)),interchange+' roja');
     assert.ok(matched.some(card=>/Ruta verde/i.test(card)),interchange+' verde');
   }
   await page.locator('#transferMinutes').selectOption('3');
   await page.locator('#originInput').fill('San Joaquín');
   await page.locator('#destinationInput').fill('Baquedano');
   await page.locator('#plannerDate').fill(date);
   await page.locator('#plannerTime').fill('07:30');
   await page.locator('#searchRoute').click();
   await page.locator('#plannerResults .route-card').first().waitFor();
   assert.doesNotMatch(await page.locator('#plannerResults').innerText(),/horario estimado.*L5|Ruta Expresa L5 · cambio de paradas/i);
   await page.locator('#originInput').fill('Pedrero');
   await page.locator('#destinationInput').fill('Camino Agrícola');
   await page.locator('#plannerDate').fill(date);
   await page.locator('#plannerTime').fill('07:30');
   await page.locator('#searchRoute').click();
   await page.locator('#plannerResults .route-card').first().waitFor();
   assert.match(await page.locator('#plannerResults').innerText(),/horario estimado.*L5/i);
   assert.match(await page.locator('#plannerResults').innerText(),/Ruta Expresa L5 · cambio de paradas/);
   assert.doesNotMatch(await page.locator('#plannerResults .route-legs').innerText(),/Ruta verde/i);
   const online=await assertDaily('Camino Agrícola');
   if(width===390){
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.locator('#downloadOffline').click();
    await page.waitForFunction(()=>/Descarga completa/.test(document.querySelector('#offlineStatus')?.textContent||''),null,{timeout:180000});
    await ctx.unrouteAll();
    await ctx.setOffline(true);
    await page.close();
    // Close the current document; all adaptation is rebuilt from the cached official GTFS.
    const reopened=await ctx.newPage();
    await reopened.clock.setFixedTime(new Date(date+'T07:30:00-03:00'));
    await reopened.goto(site,{waitUntil:'domcontentloaded'});
    await selectMode(reopened,'daily');
    await reopened.locator('#dailyMode').selectOption('metro');
    await reopened.locator('#dailyStation').fill('Camino Agrícola');
    await reopened.locator('#dailyDate').fill(date);
    await reopened.locator('#dailyFromNow').uncheck();
    await reopened.locator('#dailySearch').click();
    await reopened.locator('#dailyResults tbody tr').first().waitFor();
    assert.deepEqual(await reopened.locator('#dailyResults tbody tr').allTextContents(),online);
    assert.equal(await reopened.evaluate(()=>navigator.onLine),false);
    await reopened.close();
   }
   assert.deepEqual(errors,[]);console.log('L5 browser',width,'daily, arrivals, first/last, planner, calendars'+(width===390?', PWA offline':''),'OK');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
