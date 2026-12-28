const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const marker=JSON.parse(fs.readFileSync('gtfs-source.json','utf8'));
const efe=JSON.parse(fs.readFileSync('efe-trips.json','utf8'));
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const day=d=>new Date(d+'T12:00:00Z').getUTCDay();
const plus=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const covered=d=>marker.feedStart<=d&&d<=marker.feedEnd;
const span=[];
for(let d=marker.feedStart;covered(d);d=plus(d,1))span.push(d);
const weekdays=[span.find(d=>day(d)===1),span.find(d=>day(d)===6),span.find(d=>day(d)===0)].filter(Boolean);
const dates=[...new Set([...weekdays,...['2027-01-01','2027-01-02','2027-01-03','2027-01-04'].filter(covered)])];
assert.ok(dates.length>=3,'El feed debe cubrir días distintos');
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [390,1280]){
      const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
      const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
      await ctx.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
      try{
        await p.clock.setFixedTime(new Date(dates[0]+'T12:00:00-03:00'));
        await p.goto(site,{waitUntil:'domcontentloaded'});
        await selectMode(p,'daily');
        await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
        const out={width,feed:marker.version,rail:{},bus:{},planner:{}};
        for(const date of dates){
          await p.locator('#dailyStation').fill('Los Héroes');
          await p.locator('#dailyDate').fill(date);await p.locator('#dailySearch').click();
          await p.locator('#dailyResults table tbody tr').first().waitFor();
          const rail=await p.evaluate(date=>{
            const metro=upcomingDepartures(resolveStation('Los Héroes').key,'metro',date,0,Infinity);
            const train=upcomingDepartures(resolveStation('Nos').key,'tren',date,0,Infinity);
            return {metro:metro.length,nos:train.length,first:metro[0]?.departure,last:metro.at(-1)?.departure,services:[...new Set(metro.map(x=>x.trip[1]))].sort()};
          },date);
          assert.ok(rail.metro>0&&rail.nos>0,date);
          out.rail[date]=rail;
        }
        // V173 Jan 1 has D/F added and L/V removed. Compare with its following Sunday.
        const newYear=marker.version==='V173.20261226'&&covered('2027-01-01')&&covered('2027-01-03');
        if(newYear){
          assert.deepEqual(out.rail['2027-01-01'],out.rail['2027-01-03']);
          assert.ok(out.rail['2027-01-01'].services.every(s=>!['L','V'].includes(s)));
        }
        const before=plus(marker.feedStart,-1);
        await p.locator('#dailyDate').fill(before);await p.locator('#dailySearch').click();
        assert.equal(await p.locator('#dailyDate').inputValue(),before);
        assert.match(await p.locator('#dailyResults').innerText(),/No hay horarios vigentes/);
        await selectMode(p,'bus');await p.waitForFunction(()=>Boolean(busData));
        await p.locator('#busSearchMode').selectOption('service');await p.locator('#busSearchInput').fill('G37');
        await p.locator('#busStopFilterInput').fill('PG741');
        for(const date of dates){
          await p.locator('#busDate').fill(date);
          const row=p.locator('#busResults tbody tr').filter({has:p.locator('td:nth-child(2)',{hasText:/^El Romeral$/i})}).filter({has:p.locator('td:nth-child(4)',{hasText:/^PG741$/i})});
          out.bus[date]=[];
          for(const mode of ['first','last']){
            await p.locator('#busDepartureMode').selectOption(mode);await row.waitFor();
            out.bus[date].push(await row.locator('.bus-time').innerText());
          }
        }
        if(newYear){
          assert.deepEqual(out.bus['2027-01-01'],out.bus['2027-01-03']);
          assert.deepEqual(out.bus['2027-01-01'],['09:00:00','23:00:00']);
          await p.locator('#busDate').fill('2027-01-01');
          assert.match(await p.locator('#busCalendarNote').innerText(),/Año Nuevo.*estimados de domingo y festivos/);
          // A missing festive service remains absent rather than borrowing a weekday departure.
          await p.locator('#busSearchInput').fill('G15');
          await p.locator('#busStopFilterInput').fill('PG212');
          const absent=p.locator('#busResults tbody tr').filter({has:p.locator('td:nth-child(2)',{hasText:/^Santo Tomas$/i})}).filter({has:p.locator('td:nth-child(4)',{hasText:/^PG212$/i})});
          for(const mode of ['first','last']){await p.locator('#busDepartureMode').selectOption(mode);assert.equal(await absent.count(),0);}
        }
        await p.locator('#busDate').fill(before);
        assert.equal(await p.locator('#busDate').inputValue(),before);
        assert.match(await p.locator('#busResults').innerText(),/No hay horarios programados vigentes/);
        await selectMode(p,'planner');
        await p.locator('#originInput').fill('Parque Bustamante');await p.locator('#destinationInput').fill('Protectora de la Infancia');
        await p.locator('#plannerDate').fill(weekdays[0]);await p.locator('#transferMinutes').selectOption('2');
        await p.locator('#latestDepartureMode').check();await p.locator('#searchRoute').click();
        await p.locator('#plannerResults .route-card').first().waitFor();
        out.planner.cards=await p.locator('#plannerResults .route-card').count();
        assert.ok(out.planner.cards>0);assert.deepEqual(errors,[]);
        if(marker.version==='V173.20261226'&&efe.date==='2026-12-28'){
          await p.locator('#latestDepartureMode').uncheck();
          await p.locator('#originInput').fill('Inés de Suárez');
          await p.locator('#destinationInput').fill('Rancagua');
          await p.locator('#plannerDate').fill(efe.date);
          await p.locator('#plannerTime').fill('07:00');
          await p.locator('#transferMinutes').selectOption('5');
          await p.locator('#searchRoute').click();
          await p.locator('#plannerResults .route-card').first().waitFor();
          const mixed=await p.locator('#plannerResults .route-card').allTextContents();
          const viaNos=mixed.filter(x=>x.includes('Tren Nos')&&x.includes('Lo Valledor')&&x.includes('Tren Rancagua'));
          assert.ok(viaNos.some(x=>/Vía Estación Central.*Lo Valledor → Estación Central.*Estación Central → Rancagua/s.test(x)));
          assert.ok(viaNos.some(x=>/Vía San Bernardo.*Lo Valledor → San Bernardo.*San Bernardo → Rancagua/s.test(x)));
          assert.ok(viaNos.every(x=>x.includes('08:55')&&x.includes('frecuencia estimada')));
          assert.deepEqual(errors,[]);
        }
        console.log(JSON.stringify(out));
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
