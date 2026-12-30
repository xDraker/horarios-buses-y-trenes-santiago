const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const load=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',name)));
const realGtfs=load('gtfs-data.json');
const realBus=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'..','bus-data.json.gz'))));
const realEfe=load('efe-trips.json');
const busEnd=realBus.m.feedEnd.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
const coveredEnd=[realGtfs.feedEnd,busEnd].sort().at(-1);
const uncovered=new Date(Date.parse(coveredEnd)+86400000).toISOString().slice(0,10);
const rolloverClock=new Date(uncovered+'T12:00:00-03:00');
const ids=['plannerDate','dailyDate','lastDate','busDate'];
const origin='http://127.0.0.1:4173';
const today=new Date('2026-12-22T14:00:00Z');
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    async function open(width,{hold=false,restore=false,apple=false,clock=today,efe=null}={}){
      const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
      const page=await context.newPage(),hits=[],errors=[];
      let release;const gate=new Promise(resolve=>release=resolve);
      page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',async route=>{
        const u=new URL(route.request().url());
        if(u.hostname==='red-transporte-backend.onrender.com'&&u.pathname==='/api/predictions/PC495'){
          return route.fulfill({json:{date:uncovered,time:'12:00',services:[{service:'501',destination:'Metro Pque. Bustamante',direction:'2',buses:[{eta:'Entre 4 Y 8 min',distance:977}]}]}});
        }
        if(u.origin!==origin)return route.abort();
        hits.push(u.pathname);
        if(hold&&u.pathname==='/gtfs-data.json')await gate;
        if(u.pathname==='/efe-trips.json'&&efe!==null)return efe?route.fulfill({json:{...realEfe,date:uncovered}}):route.fulfill({status:404});
        return route.continue();
      });
      await page.clock.setFixedTime(clock);
      if(apple)await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
      if(restore)await page.addInitScript(()=>sessionStorage.setItem('horarios-auto-refresh-state',JSON.stringify({
        mode:'planner',fields:{plannerDate:{value:'2026-12-25'},busDate:{value:'2026-12-24'},dailyDate:{value:'2027-01-01'}}
      })));
      await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
      return {context,page,hits,errors,release};
    }
    const mode=(p,m)=>selectMode(p,m);
    const ready=p=>p.waitForFunction(()=>!document.querySelector('#searchRoute').disabled);
    const rows=async p=>{
      await mode(p,'last');
      await p.locator('#lastStationInput').fill('Los Dominicos');
      await p.locator('#trainDepartureMode').selectOption('first');
      await p.locator('#showLastTrains').click();
      await p.locator('#lastTrainResults tbody tr').first().waitFor();
      return p.locator('#lastTrainResults tbody tr').allTextContents();
    };
    for(const width of [390,1280]){
      const a=await open(width,{hold:true});
      try{
        const {page:p,hits,release}=a;
        await p.waitForFunction(()=>document.querySelector('#gtfsSource').textContent.startsWith('GTFS '));
        assert.ok(hits.includes('/gtfs-source.json'));
        assert.equal(hits.filter(x=>x==='/gtfs-data.json').length,0);
        await mode(p,'planner');
        await p.locator('#plannerDate').fill('2026-12-25');
        assert.equal(await p.locator('#locatePlanner').isDisabled(),true);
        await mode(p,'daily');
        await p.locator('#dailyDate').fill('2026-12-25');
        await mode(p,'last');
        await p.locator('#lastDate').fill('2026-12-25');
        await mode(p,'bus');
        await p.locator('#busDate').fill('2026-12-24');
        release();await ready(p);
        for(const id of ['plannerDate','lastDate','dailyDate'])assert.equal(await p.locator('#'+id).inputValue(),'2026-12-25');
        assert.equal(await p.locator('#busDate').inputValue(),'2026-12-24');
        const early=await rows(p);
        assert.ok(early.length>0);assert.doesNotMatch(early.join('\n'),/05:25/);
        assert.equal(hits.filter(x=>x==='/gtfs-data.json').length,1);
        assert.deepEqual(a.errors,[]);
        const b=await open(width);
        try{
          await mode(b.page,'last');await ready(b.page);
          await b.page.locator('#lastDate').fill('2026-12-25');
          assert.deepEqual(await rows(b.page),early,'Christmas results selected before vs after GTFS must match');
          assert.deepEqual(b.errors,[]);
        }finally{await b.context.close();}
        console.log('GTFS delayed '+width+' px: four pre-load dates and holiday results intact; one heavy request.');
      }finally{a.release();await a.context.close();}
    }
    const restore=await open(390,{restore:true});
    try{
      await ready(restore.page);
      assert.equal(await restore.page.locator('#plannerDate').inputValue(),'2026-12-25');
      assert.equal(await restore.page.locator('#busDate').inputValue(),'2026-12-24');
      const daily=restore.page.locator('#dailyDate');
      assert.equal(await daily.inputValue(),'2027-01-01');
      assert.equal(await daily.getAttribute('max'),null);
      assert.deepEqual(restore.errors,[]);
    }finally{await restore.context.close();}
    // Use the actual published railway and bus feeds; EFE and the live predictor
    // are replayed locally. The synthetic EFE date is not a forecast.
    for(const width of [390,1280]){
      const before=await open(width,{hold:true,clock:new Date(coveredEnd+'T12:00:00-03:00'),efe:false});
      try{
        const p=before.page;
        await mode(p,'planner');
        for(const [panel,id] of [['planner','plannerDate'],['daily','dailyDate'],['last','lastDate'],['bus','busDate']]){
          await mode(p,panel);await p.locator('#'+id).fill(uncovered);
        }
        before.release();await ready(p);
        for(const id of ids)assert.equal(await p.locator('#'+id).inputValue(),uncovered);
        assert.deepEqual(before.errors,[]);
      }finally{before.release();await before.context.close();}
      for(const efe of [false,true]){
        const a=await open(width,{clock:rolloverClock,efe});
        try{
          const p=a.page;
          await mode(p,'planner');await ready(p);
          for(const id of ids)assert.equal(await p.locator('#'+id).inputValue(),uncovered);
          assert.equal(await p.locator('#feedNotice').isVisible(),true);
          const feedNotice=p.locator('#feedNotice details');
          assert.equal(await feedNotice.evaluate(e=>e.open),true);
          await feedNotice.locator('summary').click();
          assert.match(await feedNotice.locator('summary').innerText(),/Mostrar/);
          assert.equal(await feedNotice.locator('.operational-details').isVisible(),false);
          await feedNotice.locator('summary').click();
          assert.match(await feedNotice.innerText(),/No se mostrarán horarios ferroviarios GTFS/);
          await p.locator('#originInput').fill('Los Dominicos');
          await p.locator('#destinationInput').fill('Hernando de Magallanes');
          await p.locator('#plannerTime').fill('12:00');await p.locator('#searchRoute').click();
          assert.match(await p.locator('#plannerResults').innerText(),efe?/GTFS ferroviario sin vigencia/:/No hay horarios vigentes/);
          assert.equal(await p.locator('#plannerResults .route-card').count(),0);
          await mode(p,'daily');await p.locator('#dailyStation').fill('Los Dominicos');await p.locator('#dailySearch').click();
          assert.match(await p.locator('#dailyResults').innerText(),/No hay horarios vigentes de Metro/);
          assert.equal(await p.locator('#dailyResults tbody tr').count(),0);
          await p.locator('#dailyDate').fill(realGtfs.feedEnd);
          await p.locator('#dailyResults tbody tr').first().waitFor();
          assert.match(await p.locator('#dailyResults').innerText(),/GTFS/);
          await p.locator('#dailyDate').fill(uncovered);
          assert.equal(await p.locator('#dailyResults tbody tr').count(),0);
          await mode(p,'last');await p.locator('#lastStationInput').fill('Los Dominicos');
          for(const departure of ['first','last']){
            await p.locator('#trainDepartureMode').selectOption(departure);
            await p.waitForFunction(()=>!document.querySelector('#showLastTrains').disabled);
            await p.locator('#showLastTrains').click();
            await p.waitForFunction(()=>!document.querySelector('#showLastTrains').disabled);
            assert.match(await p.locator('#lastTrainResults').innerText(),/No hay horarios vigentes/);
            assert.equal(await p.locator('#lastTrainResults tbody tr').count(),0);
          }
          await p.locator('#lastDate').fill(realGtfs.feedEnd);
          await p.locator('#lastTrainResults tbody tr').first().waitFor();
          await p.waitForFunction(()=>!document.querySelector('#showLastTrains').disabled);
          if(efe){
            await mode(p,'daily');await p.locator('#dailyMode').selectOption('rancagua');
            await p.locator('#dailyStation').fill('Estación Central');await p.locator('#dailySearch').click();
            await p.locator('#dailyResults tbody tr').first().waitFor();
            assert.match(await p.locator('#dailyResults').innerText(),/Fuente: EFE/);
            await mode(p,'last');await p.locator('#lastDate').fill(uncovered);
            await p.waitForFunction(()=>!document.querySelector('#showLastTrains').disabled);
            await p.locator('#lastStationInput').fill('Estación Central');await p.locator('#showLastTrains').click();
            await p.locator('#lastTrainResults tbody tr').first().waitFor();
            assert.match(await p.locator('#lastTrainResults').innerText(),/Solo se muestran los servicios publicados de EFE/);
            const sources=await p.locator('#lastTrainResults tbody .estimate-tag').allTextContents();
            assert.ok(sources.length>0);assert.ok(sources.every(x=>x==='EFE'));
          }
          await mode(p,'bus');await p.waitForFunction(()=>typeof busData!=='undefined'&&!!busData);
          await p.locator('#busSearchMode').selectOption('stop');await p.locator('#busSearchInput').fill('PC495');
          for(const departure of ['first','last']){
            await p.locator('#busDepartureMode').selectOption(departure);
            assert.match(await p.locator('#busResults').innerText(),/No hay horarios programados vigentes de buses RED/);
            assert.equal(await p.locator('#busResults tbody tr').count(),0);
            assert.equal(await p.locator('#busCount').innerText(),'');
          }
          await p.locator('#busDate').fill(busEnd);await p.locator('#busResults tbody tr').first().waitFor();
          await p.locator('#busDate').fill(uncovered);
          assert.equal(await p.locator('#busResults tbody tr').count(),0);
          await mode(p,'arrivals');await p.locator('#arrivalQuery').fill('PC495');await p.locator('#arrivalQuery').press('Enter');
          await p.locator('#arrivalResults').getByText(/Entre 4 Y 8 min/).waitFor();
          await p.locator('#arrivalScheduled').check();
          await p.locator('#arrivalResults').getByText(/GTFS fuera de vigencia/).waitFor();
          assert.match(await p.locator('#arrivalResults').innerText(),/Entre 4 Y 8 min/);
          assert.deepEqual(a.errors,[]);
          console.log('Cambio de día '+width+' px · '+uncovered+' · EFE '+(efe?'sintético':'ausente')+': Metro, buses, histórico y predicción RED simulada correctos.');
        }finally{await a.context.close();}
      }
    }
    const apple=await open(390,{apple:true});
    try{
      await ready(apple.page);
      assert.equal(apple.hits.filter(x=>x==='/gtfs-data.json').length,1);
      assert.equal(apple.hits.filter(x=>x==='/gtfs-source.json').length,1,'El marcador informa la vigencia de buses también en PWA.');
      assert.equal(apple.hits.filter(x=>x==='/bus-data.json.gz').length,0,'Los horarios completos de buses permanecen diferidos.');
      await apple.page.waitForFunction(()=>document.querySelector('#busFeedCoverage').textContent.includes('(metadatos)'));
      await apple.page.locator('#sourcesCoverage summary').click();
      assert.match(await apple.page.locator('#busFeedCoverage').innerText(),/GTFS de buses \(metadatos\): /);
      assert.deepEqual(apple.errors,[]);
      console.log('Restored distinct dates and Apple standalone fallback pass in Chromium emulation.');
    }finally{await apple.context.close();}
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
