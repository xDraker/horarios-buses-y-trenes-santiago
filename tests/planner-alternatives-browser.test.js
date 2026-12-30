const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const zlib=require('node:zlib');
const {chromium}=require('playwright');
const fixture=path.join(__dirname,'fixtures','planner-alternatives-v171.json');
const transferFixture=zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures','planner-transfer-alternatives-v171.json.gz')));
const origin=process.env.PLANNER_TEST_ORIGIN||'http://127.0.0.1:4173';
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
  try{
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
      let ordinaryFixture=false;
      await context.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin!==origin)return r.abort();
        if(u.pathname==='/gtfs-data.json'&&process.env.PLANNER_REAL_FEED!=='1')return ordinaryFixture?r.fulfill({body:transferFixture,contentType:'application/json'}):r.fulfill({path:fixture,contentType:'application/json'});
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
        assert.ok(values.every(x=>x.includes('· Metro ·')));
        assert.doesNotMatch(values.join(' '),/GTFS|EFE/);
        assert.doesNotMatch(values[1],/Rojas Magallanes/);
        assert.deepEqual(errors,[]);
        // Normal time mode is unchanged; it does not display a last-departure criterion.
        await page.locator('#latestDepartureMode').uncheck();
        await page.locator('#plannerTime').fill('22:00');
        await page.locator('#searchRoute').click();
        await cards.first().waitFor();
        assert.doesNotMatch((await cards.allTextContents()).join('\n'),/Última salida disponible|Menos transbordos/);
        // The normal planner must expose paths with the same first/last lines
        // but different actual transfer stations, not just different termini.
        ordinaryFixture=true;
        await page.reload({waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
        await selectMode(page,'planner');
        await page.locator('#originInput').fill('Inés de Suárez');
        await page.locator('#destinationInput').fill('Protectora de la Infancia');
        await page.locator('#plannerDate').fill('2026-12-25');
        await page.locator('#plannerTime').fill('14:53');
        await page.locator('#transferMinutes').selectOption('3');
        await page.locator('#latestDepartureMode').uncheck();
        await page.locator('#searchRoute').click();
        await cards.nth(1).waitFor();
        const alternatives=await cards.allTextContents();
        assert.ok(alternatives.some(x=>/Ñuñoa.*Plaza Egaña/s.test(x)&&x.includes('15:41')));
        assert.ok(alternatives.some(x=>/Ñuble.*Vicente Valdés/s.test(x)&&x.includes('15:41')));
        assert.ok(alternatives.length<=3);
        assert.deepEqual(errors,[]);
        if(process.env.PLANNER_EVIDENCE){
          await page.evaluate(()=>document.activeElement?.blur());
          await page.locator('#plannerResults').screenshot({path:process.env.PLANNER_EVIDENCE+'/planner-alternatives-'+width+'.png'});
        }
        // Synthetic itinerary render, isolated from the route search and official times.
        // Check mixed modes, a train-only trip and fallback without adding provider jargon.
        await page.evaluate(()=>{
          const make=(routeId,routeName,source,direction,from,to,departure,arrival,extra={})=>({routeId,routeName,source,direction,from,to,fromKey:from,toKey:to,departure,arrival,color:'#005b96',tripIndex:1,...extra});
          const m=make('L6','Línea 6','GTFS','Cerrillos','Inés de Suárez','Los Leones',25200,25500);
          const r=make('MTR','Tren Rancagua - Estación Central','EFE','Rancagua','Los Leones','Rancagua',25800,28800);
          const f=make('MTR','Tren Rancagua - Estación Central','GTFS (respaldo)','Rancagua','Estación Central','Rancagua',25800,28800);
          const n=make('MTN','Tren Nos','GTFS','Nos','Estación Central','Nos',25800,27300,{approximate:true});
          const l5=make('L5','Línea 5','GTFS','Vicente Valdés (Ruta roja)','Baquedano','Pedrero',25800,27300,{express:true,adjusted:true});
          renderJourneys({journeys:[{legs:[m,r],time:r.arrival},{legs:[f],time:f.arrival},{legs:[n],time:n.arrival},{legs:[l5],time:l5.arrival}],transferMinutes:3},'Inés de Suárez','Rancagua','2026-12-21',25200);
        });
        const labels=await cards.locator('.route-summary').allTextContents();
        assert.match(labels[0],/Metro \+ tren.*horario programado/);
        assert.match(labels[1],/Tren.*horario programado/);
        assert.match(labels[2],/Tren.*frecuencia estimada/);
        assert.match(labels[3],/Metro.*horario estimado de Ruta Expresa L5/);
        const rendered=await cards.allTextContents();
        assert.doesNotMatch(rendered.join(' '),/GTFS|EFE/);
        assert.match(rendered[0],/Línea 6.*Dirección Cerrillos.*Tren Rancagua.*Dirección Rancagua/s);
        assert.match(rendered[1],/horario de respaldo/);
        assert.match(rendered[2],/frecuencia estimada/);
        assert.match(rendered[3],/Ruta roja.*horario estimado \(ajuste L5\)/i);
        assert.deepEqual(errors,[]);
        console.log('Planner Chromium '+width+' px: alternativas y modos Metro/tren, respaldo y estimaciones conservados.');
      }finally{await context.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
