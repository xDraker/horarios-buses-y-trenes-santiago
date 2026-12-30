const {chooseTheme}=require('./helpers/theme.cjs');
const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const zlib=require('node:zlib');
const {chromium}=require('playwright');
const origin=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.H03_BASELINE==='1';
const fixture=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures','metro-last-train-v171.json.gz'))));
const output=process.env.H03_EVIDENCE;
const note='Información sobre el último tren de Metro';
const oldPromise='alcanzas a tomar el último tren';
const getTime=(date,hour)=>new Date(date+'T'+hour+':00-03:00');
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [390,1280]){
      const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'UTC',serviceWorkers:'block'});
      await ctx.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin!==new URL(origin).origin)return r.abort();
        if(process.env.H03_REAL_FEED!=='1'){
          if(u.pathname==='/gtfs-data.json')return r.fulfill({json:fixture.gtfs});
          if(u.pathname==='/data.json')return r.fulfill({json:fixture.excel});
        }
        return r.continue();
      });
      const p=await ctx.newPage(),errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.clock.install({time:getTime('2026-12-23','21:59')});
      await p.goto(origin,{waitUntil:'domcontentloaded'});
      const field=id=>p.locator('#'+id);
      const panel=mode=>selectMode(p,mode);
      const arrival=field('arrivalResults');
      await field('arrivalMode').selectOption('metro');
      await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
      const results=[];
      const query=async(date,time,mode,station,sense='')=>{
        await p.clock.setSystemTime(getTime(date,time));
        await panel('arrivals');
        await field('arrivalMode').selectOption(mode);
        await field('arrivalQuery').fill(station);
        await field('searchArrivals').click();
        await arrival.locator('.results-heading').waitFor();
        if(sense)await field('arrivalDirection').selectOption(sense);
        // Wait for synchronous render / asynchronous GTFS request to settle at the correct station.
        await p.waitForFunction(name=>document.querySelector('#arrivalResults .results-heading')?.textContent.includes(name),station);
        const state=await arrival.innerText(),rows=await arrival.locator('tbody tr').allTextContents();
        const source=await arrival.locator('.arrival-operational').innerText();
        assert.match(source,/GTFS|EFE/);
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
        results.push({date,time,mode,station,sense,rows,source});
        return {state,rows};
      };
      const verifyHolidayWarning=async box=>{
        if(baseline)return;
        const warning=box.locator('.operational-warning');
        assert.equal(await warning.count(),1);
        assert.equal(await warning.getAttribute('aria-label'),'Advertencia de horario Metro');
        assert.equal(await warning.locator('svg.warning-icon[aria-hidden=true][focusable=false]').count(),1);
        // La consulta nocturna usa el modo oscuro automático. Verificar los
        // dos temas explícitamente, conservando los colores originales del test.
        const preference=await p.locator('html').getAttribute('data-theme-preference');
        const colours=()=>warning.evaluate(el=>{const css=getComputedStyle(el);return [css.backgroundColor,css.color];});
        await chooseTheme(p,'light');
        assert.deepEqual(await colours(),['rgb(255, 244, 206)','rgb(104, 73, 0)']);
        await chooseTheme(p,'dark');
        assert.deepEqual(await colours(),['rgb(58, 44, 19)','rgb(255, 227, 165)']);
        await chooseTheme(p,preference);
        assert.equal(await warning.locator('a[href="https://www.red.cl/mapas-y-horarios/metro/"]').count(),1);
        const disclosure=warning.locator('details');
        if(await disclosure.evaluate(e=>e.open))await disclosure.locator('summary').click();
        assert.equal(await disclosure.locator('.operational-details').isVisible(),false);
        await disclosure.locator('summary').click();
        assert.equal(await disclosure.locator('.operational-details').isVisible(),true);
        await disclosure.locator('summary').click();
      };
      let q=await query('2026-12-23','21:59','metro','Los Héroes');
      assert.ok(q.rows.length);assert.ok(!q.state.includes(note));
      q=await query('2026-12-23','22:00','metro','Los Héroes');
      assert.ok(q.rows.length);assert.ok(q.state.includes(note));
      assert.equal(q.state.includes(oldPromise),baseline);
      if(!baseline){
        const alert=arrival.locator('.last-train-warning details');
        assert.equal(await alert.evaluate(el=>el.open),false);
        assert.match(await alert.locator('summary').innerText(),/Mostrar/);
        assert.equal(await alert.locator('.operational-details').isVisible(),false);
        await alert.locator('summary').focus();
        await p.keyboard.press('Enter');
        assert.equal(await alert.evaluate(el=>el.open),true);
        assert.match(await alert.locator('summary').innerText(),/Ocultar/);
        assert.match(await alert.innerText(),/no es la hora de paso por tu estación ni garantiza que puedas abordar/i);
        await alert.locator('summary').click();
        assert.equal(await alert.evaluate(el=>el.open),false);
        await query('2026-12-23','22:00','metro','Los Héroes');
        assert.equal(await alert.evaluate(el=>el.open),false);
        await alert.locator('summary').click();
        assert.equal(await alert.evaluate(el=>el.open),true);
      }
      q=await query('2026-12-23','23:01','metro','Los Héroes');
      assert.equal(q.rows.length,0);assert.match(q.state,/No quedan salidas programadas para hoy/);
      assert.equal(q.state.includes(oldPromise),baseline);
      if(!baseline){
        assert.match(q.state,/El GTFS no registra más salidas para esta consulta/);
        assert.match(q.state,/no confirma que haya terminado la operación/);
        assert.match(q.state,/Tablas Excel Metro.*pueden diferir del GTFS/s);
        assert.ok(q.state.indexOf('No quedan salidas')<q.state.indexOf(note));
        assert.equal(await arrival.locator('a[href="https://www.metro.cl/el-viaje/horarios-y-tarifas"]').count(),1);
        assert.equal(await arrival.locator('.last-train-warning details').evaluate(el=>el.open),true);
      }
      if(output)await arrival.screenshot({path:output+'/heroes-'+width+'.png'});
      const senses=await field('arrivalDirection').locator('option').evaluateAll(xs=>xs.slice(1).map(x=>x.value));
      assert.ok(senses.length>=4);
      for(const sense of senses){
        await field('arrivalDirection').selectOption(sense);
        assert.match(await arrival.innerText(),/No quedan salidas programadas para este sentido/);
        assert.equal(await arrival.locator('tbody tr').count(),0);
      }
      // Compare the independent Excel source, not a fallback for GTFS.
      await panel('sheets');
      await field('sheetSelect').selectOption('0');
      await field('searchInput').fill('Héroes');
      const sheet=await field('tableWrap').locator('tr[data-excel-kind="data"]:not([hidden])').allTextContents();
      assert.deepEqual(sheet,['Los Héroes23:0023:0023:2323:13']);
      for(const [date,time] of [['2026-12-24','23:01'],['2026-12-25','23:01'],['2026-12-26','23:01'],['2026-12-27','23:01'],['2026-12-24','00:01']]){
        q=await query(date,time,'metro','Los Héroes');
        if(date==='2026-12-25'){
          assert.match(q.state,/Metro en Navidad: verifica el horario oficial/);
          assert.ok(!q.state.includes(note));
          await verifyHolidayWarning(arrival);
          if(output&&!baseline)await arrival.locator('.operational-warning').screenshot({path:output+'/navidad-aviso-'+width+'.png'});
        }else if(time==='00:01'){
          assert.ok(!q.state.includes(note));
        }else{
          assert.ok(q.state.includes(note));assert.equal(q.state.includes(oldPromise),baseline);
        }
      }
      // Metro combinations and non-Metro directions at an intermodal station.
      q=await query('2026-12-23','22:00','all','Estación Central');
      assert.ok(q.state.includes(note));
      const opts=await field('arrivalDirection').locator('option').evaluateAll(xs=>xs.slice(1).map(x=>x.value));
      const nos=opts.find(x=>JSON.parse(x)[0]==='MTN');
      assert.ok(nos);
      await field('arrivalDirection').selectOption(nos);
      const mixed=await arrival.innerText();
      assert.equal(mixed.includes(note),baseline);
      assert.match(mixed,/Información sobre el último tren de Tren Nos/);
      q=await query('2026-12-23','22:00','tren','Nos');
      assert.ok(!q.state.includes(note));assert.match(q.state,/Información sobre el último tren de Tren Nos/);
      if(!baseline){
        const nosNotice=arrival.locator('.last-train-warning details');
        assert.equal(await nosNotice.evaluate(e=>e.open),false);
        await nosNotice.locator('summary').click();
        assert.match(await nosNotice.innerText(),/Último tren desde la estación Alameda: 23:00/);
        await nosNotice.locator('summary').click();
      }
      // First/last panel (results continue to identify GTFS and date).
      await panel('last');
      await field('lastStationInput').fill('Los Héroes');
      for(const [date,kind] of [['2026-12-23','last'],['2026-12-25','first'],['2026-12-25','last']]){
        await field('lastDate').fill(date);
        await field('trainDepartureMode').selectOption(kind);
        await field('showLastTrains').click();
        const box=field('lastTrainResults');
        await box.locator('tbody tr').first().waitFor();
        const state=await box.innerText();
        assert.match(state,/GTFS/);
        if(date==='2026-12-23')assert.match(state,/22:59/);
        assert.equal(state.includes(note),date!=='2026-12-25');
        if(date==='2026-12-25'){assert.match(state,/Metro en Navidad/);await verifyHolidayWarning(box);}
        else assert.equal(state.includes(oldPromise),baseline);
        results.push({date,kind,rows:await box.locator('tbody tr').allTextContents()});
      }
      // Planner: no guarantee and no algorithm changes on late and last-departure queries.
      await panel('planner');
      await field('originInput').fill('Los Héroes');
      await field('destinationInput').fill('La Moneda');
      await field('plannerDate').fill('2026-12-23');
      await field('plannerTime').fill('22:00');
      await field('searchRoute').click();
      const plan=field('plannerResults');
      await plan.locator('.route-card').first().waitFor();
      assert.equal((await plan.innerText()).includes(oldPromise),baseline);
      results.push({planner:'22:00',rows:await plan.locator('.route-card').allTextContents()});
      if(!baseline){
        const lateNotice=plan.locator('.last-train-warning details');
        if(await lateNotice.evaluate(e=>e.open))await lateNotice.locator('summary').click();
        assert.equal(await lateNotice.locator('.operational-details').isVisible(),false);
        assert.match(await lateNotice.locator('summary').innerText(),/Mostrar/);
        await lateNotice.locator('summary').click();
        assert.match(await lateNotice.locator('summary').innerText(),/Ocultar/);
      }
      await field('latestDepartureMode').check();
      await field('searchRoute').click();
      await plan.locator('.route-card').first().waitFor();
      assert.equal((await plan.innerText()).includes(oldPromise),baseline);
      results.push({planner:'last',rows:await plan.locator('.route-card').allTextContents()});
      // Never apply a general closing notice to a date beyond feed coverage.
      await p.clock.setSystemTime(getTime('2027-01-01','23:01'));
      await panel('arrivals');
      await field('arrivalMode').selectOption('metro');
      await field('arrivalQuery').fill('Los Héroes');
      await field('searchArrivals').click();
      await arrival.getByText(/No hay horarios vigentes de Metro/).waitFor();
      assert.ok(!(await arrival.innerText()).includes(note));
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,results,sheet}));
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
