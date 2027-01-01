const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const {chooseTheme}=require('./helpers/theme.cjs');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const marker=JSON.parse(fs.readFileSync('gtfs-source.json','utf8'));
const date=marker.feedStart<='2027-01-01'&&marker.feedEnd>='2027-01-01'?'2027-01-01':marker.feedStart;
const baseline=process.env.METRO_BADGE_BASE;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fixture={schema:1,metro:{status:'ok',observedAt:date+'T15:00:00Z',notices:[
 {id:'metro:l2',title:'Línea 2',detail:'Servicio parcial',status:'active',url:'https://www.metro.cl/api/estadoRedDetalle.php'},
 {id:'metro:l2:station',title:'Línea 2 · El Llano',detail:'Cierre temporal',status:'active',url:'https://www.metro.cl/api/estadoRedDetalle.php'}
]},red:{status:'ok',observedAt:date+'T15:00:00Z',notices:[]}};
async function signature(page,selector){
 return page.locator(selector).evaluateAll(rows=>rows.map(row=>[...row.cells].map(cell=>cell.textContent)));
}
async function checkSymbols(page,root,decorative=false){
 await page.locator(root+' .metro-line-badge').first().waitFor();
 const result=await page.evaluate(root=>Array.from(document.querySelectorAll(root+' .metro-line-badge')).map(el=>{
   const r=el.getBoundingClientRect(),css=getComputedStyle(el),symbol=el.querySelector('.metro-line-number'),number=getComputedStyle(symbol,'::before').content;
   const text=el.textContent.trim(),route=el.dataset.line;
   return {route,text,w:r.width,h:r.height,radius:[css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomRightRadius,css.borderBottomLeftRadius],bg:css.backgroundColor,fg:css.color,number,hidden:el.getAttribute('aria-hidden'),label:el.querySelector('.metro-line-label')?.textContent,visibleSymbol:symbol.getAttribute('aria-hidden')};
 }),root);
 assert.ok(result.length,root);
 for(const s of result){
   assert.equal(s.w,s.h,JSON.stringify(s));assert.ok(s.radius.every(x=>x==='50%'),JSON.stringify(s));
   assert.equal(s.number,'"'+s.route+'"');
   assert.equal(s.visibleSymbol,'true');
   if(decorative){assert.equal(s.hidden,'true');assert.equal(s.text,'');}
   else{assert.equal(s.hidden,null);assert.equal(s.label,s.text);assert.equal(s.text,'Línea '+s.route);}
   const colors={'1':'rgb(200, 16, 46)','2':'rgb(242, 169, 0)','3':'rgb(112, 63, 42)','4':'rgb(21, 31, 109)','4A':'rgb(0, 114, 206)','5':'rgb(0, 150, 94)','6':'rgb(142, 58, 128)'};
   assert.equal(s.bg,colors[s.route]);
 }
 return result;
}
async function check(page,isBase){
 const data={};
 await selectMode(page,'daily');await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
 await page.locator('#dailyMode').selectOption('metro');await page.locator('#dailyStation').fill('Inés de Suárez');await page.locator('#dailyDate').fill(date);await page.locator('#dailySearch').click();
 const daily='#dailyResults table tbody tr';await page.locator(daily).first().waitFor();
 data.daily=await signature(page,daily);
 const expectedCount=await page.evaluate(d=>upcomingDepartures(resolveStation('Inés de Suárez').key,'metro',d,0,Infinity).filter(r=>r.departure<86400).length,date);
 assert.equal(data.daily.length,expectedCount);
 if(marker.version==='V173.20261226'&&date==='2027-01-01')assert.equal(data.daily.length,273);
 if(!isBase){
   assert.equal((await checkSymbols(page,'#dailyResults')).length,expectedCount);
   assert.match(await page.locator(daily).first().locator('td').first().ariaSnapshot(),/Línea 6/);
 }
 await page.locator('#dailyStation').fill('Los Héroes');await page.locator('#dailySearch').click();
 const nativeSelect=page.locator('#dailyLine');
 assert.ok(await nativeSelect.isVisible());
 assert.equal(await nativeSelect.evaluate(e=>e.tagName),'SELECT');
 assert.deepEqual(await nativeSelect.locator('option').allTextContents(),['Todas las líneas','Línea 1','Línea 2']);
 await selectMode(page,'arrivals');await page.locator('#arrivalMode').selectOption('metro');
 await page.locator('#arrivalQuery').fill('Inés de Suárez');await page.locator('#searchArrivals').click();
 await page.locator('#arrivalResults table tbody tr').first().waitFor();
 data.arrivals=await signature(page,'#arrivalResults table tbody tr');
 if(!isBase)await checkSymbols(page,'#arrivalResults');
 await selectMode(page,'last');await page.locator('#lastStationInput').fill('Inés de Suárez');await page.locator('#lastDate').fill(date);await page.locator('#showLastTrains').click();
 await page.locator('#lastTrainResults table tbody tr').first().waitFor();
 data.last=await signature(page,'#lastTrainResults table tbody tr');
 if(!isBase)await checkSymbols(page,'#lastTrainResults');
 await selectMode(page,'planner');await page.locator('#originInput').fill('Inés de Suárez');await page.locator('#destinationInput').fill('Los Héroes');await page.locator('#plannerDate').fill(date);await page.locator('#plannerTime').fill('12:00');await page.locator('#searchRoute').click();
 await page.locator('#plannerResults .route-leg').first().waitFor();
 data.planner=await page.locator('#plannerResults .route-card').allTextContents();
 if(!isBase)await checkSymbols(page,'#plannerResults');
 await selectMode(page,'sheets');await page.locator('#tableWrap table').waitFor();
 const sheets=JSON.parse(fs.readFileSync('data.json','utf8')).sheets;
 data.sheets=[];
 for(let i=0;i<sheets.length;i++){
   await page.locator('#sheetSelect').selectOption(String(i));
   const original=sheets[i];
   const values=await page.locator('#tableWrap :is(td,th)').evaluateAll(cells=>cells.map(c=>[Number(c.closest('tr').dataset.row),Number(c.dataset.excelCol),c.textContent,c.style.background,c.tagName,c.getAttribute('scope'),c.getAttribute('headers')]));
   for(const [row,col,value] of values)assert.equal(value,String(original.rows[row][col].v??''));
   data.sheets.push(values);
   if(!isBase&&i!==7){
     await checkSymbols(page,'#sheetTitle',true);
     assert.ok(await page.locator('#tableWrap .metro-line-badge').count());
   }
   if(!isBase&&i===7)assert.equal(await page.locator('#sheetTitle .metro-line-badge').count(),0);
 }
 if(!isBase){
   await page.locator('#sheetSelect').selectOption('4');
   assert.equal(await page.locator('#sheetTitle [data-line="4A"]').count(),1);
   await selectMode(page,'avisos');
   await page.locator('#noticeResults .notice-section[data-operator="metro"] .metro-line-badge').waitFor();
   await checkSymbols(page,'#noticeResults',true);
   // Synthetic label generation verifies all seven numbers, RED/EFE and route express
   // remain distinct even when their labels hold similar characters.
   const samples=await page.evaluate(()=>{
     const div=document.createElement('div');div.id='metroBadgeSamples';
     div.innerHTML=gtfs.routes.map(r=>transportBadge(r.name,r.color)).join(' ')+transportBadge('G13')+expressBadge('Ruta roja',true)+expressBadge('Ruta verde',true);
     document.body.append(div);
     return {metro:div.querySelectorAll('.metro-line-badge').length,others:[...div.querySelectorAll('.transport-badge:not(.metro-line-badge)')].map(n=>n.textContent)};
   });
   assert.equal(samples.metro,7);assert.ok(samples.others.includes('G13'));assert.ok(samples.others.includes('Ruta roja'));assert.ok(samples.others.includes('Ruta verde'));assert.ok(samples.others.some(x=>x.includes('Tren Nos')));
   await checkSymbols(page,'#metroBadgeSamples');
   await page.locator('#metroBadgeSamples').evaluate(e=>e.remove());
 }
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
 return data;
}
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
 try{
  for(const width of [320,390,1280]){
   let prior;
   for(const variant of (baseline?['baseline','light','dark']:['light','dark'])){
    const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',timezoneId:'America/Santiago'});
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname==='/api/notices')return route.fulfill({json:fixture,headers:{'Access-Control-Allow-Origin':'*'}});
      if(!route.request().url().startsWith(site))return route.abort();
      if(variant==='baseline'&&['/app.js','/styles.css','/avisos.js'].includes(u.pathname))return route.fulfill({path:path.join(baseline,u.pathname.slice(1)),contentType:u.pathname.endsWith('.css')?'text/css':'application/javascript'});
      return route.continue();
    });
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.clock.setFixedTime(new Date(date+'T12:00:00-03:00'));await page.goto(site);
      await chooseTheme(page,variant==='dark'?'dark':'light');
      const result=await check(page,variant==='baseline');
      if(prior)assert.deepEqual(result,prior,'horarios o datos alterados');
      else prior=result;
      assert.deepEqual(errors,[]);
      console.log('Metro símbolos circulares '+width+'px '+variant+' · '+result.daily.length+' salidas · '+hash(result));
    }finally{await context.close();}
   }
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
