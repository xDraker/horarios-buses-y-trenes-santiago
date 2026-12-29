const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const marker=require('../po-official-source.json');
const {selectMode}=require('./helpers/navigation.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{})});
 try{
   const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Santiago'});
   await page.clock.install({time:new Date('2026-12-29T15:00:00Z')});
   await page.goto('http://127.0.0.1:4173/');
   await page.waitForFunction(()=>Boolean(poSpecialData));
   await page.waitForFunction(day=>document.querySelector('#poFeedCoverage').textContent.includes(day),marker.downloadedAt.slice(0,10).split('-').reverse().join('/'));
   await selectMode(page,'po');
   await page.locator('#poRoute').fill('F05');
   await page.locator('#poDate').fill('2026-12-29');
   await page.locator('#poSearch').click();
   await page.locator('#poResults').getByText(/Código TS: 295/).waitFor({timeout:30000});
   assert.match(await page.locator('#poResults').innerText(),/TS anterior: 925/);
   assert.equal(await page.locator('#poResults .transport-badge').first().evaluate(el=>el.style.getPropertyValue('--transport-bg')),'#0951BC');
   assert.equal(await page.locator('#poResults').getByText(/Código TS: 925/).count(),0);
   await page.locator('#poDate').fill('2027-01-09');
   await page.locator('#poResults').getByText(/Código TS: 925/).waitFor({timeout:30000});
   assert.equal(await page.locator('#poResults').getByText(/Código TS: 295/).count(),0);
   assert.equal(await page.locator('#poResults .transport-badge').first().evaluate(el=>el.style.getPropertyValue('--transport-bg')),'#AF2B1E');
   await selectMode(page,'redts');
   await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
   assert.equal(await page.locator('#redtsSpecialDate').inputValue(),'auto');
   assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
   assert.equal(await page.evaluate(()=>redtsSelectedDay),'laboral');
   await page.locator('#redtsExactSearch').check();
   const query=async code=>{await page.locator('#redtsSearchInput').fill(code);return page.locator('#redtsTableWrap tr[data-excel-kind=data]:not([hidden])');};
   const f03=await query('F03');
   assert.match(await f03.first().innerText(),/PO especial.*U10/s);
   assert.match(await f03.first().innerText(),/23:30/);
   const f05=await query('F05');
   assert.equal(await f05.count(),2);
   assert.equal(await page.locator('#redtsTableWrap tr[data-po-annex]:not([hidden])').count(),0);
   const r410=await query('410');
   assert.equal(await r410.count(),2);
   assert.match(await r410.first().innerText(),/PO especial.*U5/s);
   assert.equal(await page.evaluate(()=>redRouteColor('F05')),'#0951BC');
   assert.equal(await page.evaluate(()=>redRouteColor('410')),'#00929E');
   await page.locator('#redtsSpecialDate').selectOption('2026-12-29');
   assert.match(await page.locator('#redtsSourceDetails').innerText(),/Anexo 1 de PO especial/);
   await page.locator('#redtsSpecialDate').selectOption('');
   assert.match(await page.locator('#redtsSourceDetails').innerText(),/tabla Excel de RED Movilidad/);
   await page.locator('#redtsDaySelect').selectOption('laboral');
   assert.equal(await page.locator('#redtsTableWrap tr[data-po-annex]').count(),0);
   assert.match(await (await query('F03')).first().innerText(),/23:40/);
   await page.locator('#redtsSpecialDate').selectOption('auto');
   await page.locator('#redtsDaySelect').selectOption('auto');
   // En la misma página se cruza la medianoche en Santiago. No hay recarga
   // ni descarga adicional; el PO anterior y los colores se recuperan.
   await page.clock.setSystemTime(new Date('2027-01-09T03:00:10Z'));
   await page.clock.fastForward(61000);
   await page.waitForFunction(()=>redtsSelectedDay==='sabado');
   assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
   assert.equal(await page.locator('#redtsTableWrap tr[data-po-annex]').count(),0);
   assert.equal(await page.evaluate(()=>redRouteColor('F05')),'#AF2B1E');
   assert.equal(await page.evaluate(()=>redRouteColor('410')),'#AF2B1E');
   assert.deepEqual(await page.evaluate(()=>poRoutesForDate(dateISO()).filter(r=>r.route==='F05').map(r=>r.ts)),['925']);
   // El día automático se resuelve por la fecha de Santiago incluso para
   // el documento ordinario y el usuario puede mantener un filtro manual.
   await page.locator('#redtsSpecialDate').selectOption('');
   await query('211');
   for(const [iso,day,label] of [['2027-01-01','domingo','Domingo y festivos'],['2027-01-02','sabado','Sábado'],['2027-01-03','domingo','Domingo y festivos'],['2027-01-04','laboral','Laboral (DLN)']]){
     await page.clock.setSystemTime(new Date(iso+'T12:00:00-03:00'));await page.clock.fastForward(61000);
     await page.waitForFunction(d=>redtsSelectedDay===d,day);
     assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
     assert.equal(await page.locator('#redtsDaySelect option[value=auto]').innerText(),'Automático · '+label);
     assert.ok(await page.locator('#redtsTableWrap tr[data-excel-kind=data]:not([hidden])').count()>0);
     assert.ok(await page.locator('#redtsTableWrap tr[data-excel-kind=data]:not([hidden])').evaluateAll((rows,d)=>rows.every(r=>redtsDayKey(r.querySelector('[data-col="'+redtsTypeDayColumn+'"]')?.textContent)===d),day));
   }
   await page.locator('#redtsDaySelect').selectOption('sabado');
   await page.clock.setSystemTime(new Date('2027-01-05T12:00:00-03:00'));await page.clock.fastForward(61000);
   assert.equal(await page.locator('#redtsDaySelect').inputValue(),'sabado');
   assert.equal(await page.evaluate(()=>redtsSelectedDay),'sabado');
   const sources=page.locator('#sourcesCoverage');
   assert.equal(await sources.evaluate(e=>e.open),false);
   await sources.locator('summary').focus();await page.keyboard.press('Enter');
   assert.equal(await sources.evaluate(e=>e.open),true);
   for(const id of ['railFeedCoverage','busFeedCoverage','efeFeedCoverage','poFeedCoverage','poSpecialCoverage'])assert.equal(await sources.locator('#'+id).isVisible(),true);
   await sources.locator('summary').click();assert.equal(await sources.evaluate(e=>e.open),false);
   assert.equal(await sources.locator('#poFeedCoverage').isVisible(),false);
   console.log('Navegador: Anexo 1 y colores restaurados, día automático laboral/sábado/domingo/festivo, selección manual y fuentes plegables.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
