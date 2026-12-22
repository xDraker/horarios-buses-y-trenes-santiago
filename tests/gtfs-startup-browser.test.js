const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:4173';
const today=new Date('2026-12-22T14:00:00Z');
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    async function open(width,{hold=false,restore=false,apple=false}={}){
      const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
      const page=await context.newPage(),hits=[],errors=[];
      let release;const gate=new Promise(resolve=>release=resolve);
      page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',async route=>{
        const u=new URL(route.request().url());
        if(u.origin!==origin)return route.abort();
        hits.push(u.pathname);
        if(hold&&u.pathname==='/gtfs-data.json')await gate;
        return route.continue();
      });
      await page.clock.setFixedTime(today);
      if(apple)await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
      if(restore)await page.addInitScript(()=>sessionStorage.setItem('horarios-auto-refresh-state',JSON.stringify({
        mode:'planner',fields:{plannerDate:{value:'2026-12-25'},busDate:{value:'2026-12-24'},dailyDate:{value:'2027-01-01'}}
      })));
      await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
      return {context,page,hits,errors,release};
    }
    const mode=(p,m)=>p.locator('.mode-button[data-mode="'+m+'"]').click();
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
      assert.equal(await daily.inputValue(),await daily.getAttribute('max'));
      assert.deepEqual(restore.errors,[]);
    }finally{await restore.context.close();}
    const apple=await open(390,{apple:true});
    try{
      await ready(apple.page);
      assert.equal(apple.hits.filter(x=>x==='/gtfs-data.json').length,1);
      assert.equal(apple.hits.filter(x=>x==='/gtfs-source.json').length,0);
      assert.deepEqual(apple.errors,[]);
      console.log('Restored distinct dates and Apple standalone fallback pass in Chromium emulation.');
    }finally{await apple.context.close();}
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
