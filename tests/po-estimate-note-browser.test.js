const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createHash}=require('node:crypto');
const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [320,390,1280]){
      const ctx=await browser.newContext({viewport:{width,height:820},timezoneId:'America/Santiago',serviceWorkers:'block'});
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
      const page=await ctx.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-19T05:46:00Z')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await selectMode(page,'po');
      await page.locator('#poStop').fill('PC467');
      await page.locator('#poSearch').click();
      const results=page.locator('#poResults'), tables=results.locator('details[data-po-table]');
      await tables.first().waitFor();
      const groups=await tables.evaluateAll(nodes=>nodes.map(el=>({
        summary:el.querySelector('summary').textContent.trim(),
        rows:[...el.querySelectorAll('tbody tr')].map(row=>[...row.cells].map(cell=>cell.textContent))
      })));
      assert.ok(groups.some(g=>g.summary.startsWith('501 ·'))&&groups.some(g=>g.summary.startsWith('504 ·')));
      const repeated=await results.locator('.method-note').filter({hasText:'Se omiten salidas sin coincidencia GTFS'}).count();
      const note=page.locator('#poEstimateDetails');
      if(baseline){
        assert.equal(repeated,groups.length);
        assert.equal(await note.count(),0);
      }else{
        assert.equal(repeated,1);
        assert.equal(await note.count(),1);
        assert.equal(await note.locator('p').isVisible(),false);
        assert.match(await results.locator('.po-stop-context').textContent(),/^Paradero PC467 · Parada \/ Parque Inés de Suarez/);
        assert.ok(await results.evaluate(el=>el.lastElementChild.id==='poEstimateDetails'));
        assert.ok(await results.evaluate(el=>{
          const context=el.querySelector('.po-stop-context');
          return context.scrollWidth<=context.clientWidth+1&&Boolean(context.compareDocumentPosition(el.querySelector('.results-heading'))&4);
        }));
        await note.locator('summary').focus();
        await page.keyboard.press('Enter');
        assert.equal(await note.locator('p').isVisible(),true);
        assert.match(await note.locator('p').textContent(),/Calendario GTFS: 2026-12-19.*variantes ambiguas/);
        await page.locator('#poSense').dispatchEvent('change');
        assert.equal(await note.locator('p').isVisible(),true);
      }
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,explanations:repeated,groups:groups.length,rows:groups.reduce((n,g)=>n+g.rows.length,0),digest:createHash('sha256').update(JSON.stringify(groups)).digest('hex')}));
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
