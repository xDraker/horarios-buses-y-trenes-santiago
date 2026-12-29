const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const marker=require('../gtfs-source.json');

(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    const context=await browser.newContext({viewport:{width:320,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
    await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4173/')?r.continue():r.abort());
    const p=await context.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto('http://127.0.0.1:4173/');
    await selectMode(p,'bus');
    await p.waitForFunction(()=>Boolean(busData));
    let date=marker.feedStart;
    for(let i=0;i<7;i++){
      if(!await p.evaluate(d=>poDayInfo(d).day!=='Laboral',date))break;
      date=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
    }
    await p.locator('#busDate').fill(date);
    const search=p.locator('#busSearchInput'),exact=p.locator('#busExactSearch');
    const codes=()=>p.locator('#busResults tbody .transport-badge').allTextContents();
    assert.equal(await exact.isChecked(),false);
    for(const mode of ['first','last']){
      await p.locator('#busDepartureMode').selectOption(mode);
      await exact.uncheck();await search.fill('211');
      let result=await codes();
      assert.ok(result.includes('211'),'Búsqueda parcial conserva 211');
      if(marker.version==='V173.20261226')assert.ok(result.some(x=>x.toUpperCase()==='211C'),'Búsqueda parcial conserva 211c');
      await exact.check();
      result=await codes();
      assert.ok(result.length>0&&result.every(x=>x==='211'));
      await search.fill(' 211 C ');result=await codes();
      if(marker.version==='V173.20261226')assert.ok(result.length>0);
      assert.ok(result.every(x=>x.toUpperCase()==='211C'));
      await search.fill(' g 09 ');result=await codes();
      assert.ok(result.length>0&&result.every(x=>x.toUpperCase()==='G09'));
      const firstStop=await p.locator('#busResults tbody tr').first().locator('td').nth(3).innerText();
      await p.locator('#busStopFilterInput').fill(firstStop);
      assert.ok((await codes()).every(x=>x.toUpperCase()==='G09'));
      await search.fill('21:15');assert.equal((await codes()).length,0);
      assert.match(await p.locator('#busResults').innerText(),/código exacto/);
    }
    if(marker.version==='V173.20261226'){
      await search.fill('F05');await p.locator('#busDate').fill('2026-12-29');
      const badge=p.locator('#busResults tbody .transport-badge').first();
      await badge.waitFor();
      assert.equal(await badge.evaluate(el=>el.style.getPropertyValue('--transport-bg')),'#0951BC');
      await p.locator('#busDate').fill('2027-01-09');
      await badge.waitFor();
      assert.equal(await badge.evaluate(el=>el.style.getPropertyValue('--transport-bg')),'#AF2B1E');
    }
    await p.locator('#busSearchMode').selectOption('stop');
    assert.equal(await p.locator('#busExactSearchField').isVisible(),false);
    assert.equal(await exact.isDisabled(),true);
    await search.fill('PA1');
    assert.ok((await codes()).length>0);
    await p.locator('#busSearchMode').selectOption('service');
    assert.equal(await exact.isChecked(),true);
    assert.equal(await p.locator('#busExactSearchField').isVisible(),true);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    assert.deepEqual(errors,[]);
    console.log('Primer y último bus: código exacto/parcial, variantes, mayúsculas, espacios, filtro de parada, invalidación de horas y búsqueda por paradero a 320 px.');
    await context.close();
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
