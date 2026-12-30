const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
const widths=[320,375,376,390,412,430,600,601,768,1024,1280,1440];
const modes=['arrivals','daily','po','planner','last','bus','sheets','redts',...(baseline?[]:['avisos'])];
const groups={daily:'horarios',po:'horarios',last:'horarios',bus:'horarios',sheets:'tablas',redts:'tablas'};
async function open(browser,width,broken=false,restore=false){
  const ctx=await browser.newContext({viewport:{width,height:width<=430?844:900},timezoneId:'America/Santiago',serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(site))return r.abort();
    if(broken&&/\/app\.js\?/.test(u))return r.abort();
    return r.continue();
  });
  await page.clock.install({time:new Date('2026-12-24T20:30:00Z')});
  if(restore)await page.addInitScript(()=>sessionStorage.setItem('horarios-auto-refresh-state',JSON.stringify({mode:'redts',fields:{redtsSearchInput:{value:'211'}},savedAt:Date.now()})));
  await page.goto(site,{waitUntil:'domcontentloaded'});
  return {ctx,page,errors};
}
async function measure(page){
  return page.evaluate(()=>{
    const nav=document.querySelector('.mode-switch'),cta=document.querySelector('#searchArrivals');
    const controls=[...nav.querySelectorAll('button')].filter(x=>x.getClientRects().length);
    return {width:innerWidth,height:innerHeight,navHeight:Math.round(nav.getBoundingClientRect().height),ctaBottom:Math.round(cta.getBoundingClientRect().bottom),visibleNavButtons:controls.length,smallestTap:Math.round(Math.min(...controls.map(x=>x.getBoundingClientRect().height))),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,navOverflow:nav.scrollWidth-nav.clientWidth};
  });
}
async function verify(page,mode){
  assert.equal(await page.locator('#'+mode+'Panel').isVisible(),true);
  for(const other of modes)if(other!==mode)assert.equal(await page.locator('#'+other+'Panel').isVisible(),false);
  assert.equal(await page.locator('.mode-button[aria-pressed=true]').count(),1);
  assert.equal(await page.locator('.mode-button[aria-pressed=true]').getAttribute('data-mode'),mode);
  if(!baseline){
    for(const group of ['horarios','tablas']){
      assert.equal(await page.locator('[data-nav-group='+group+']').getAttribute('aria-expanded'),String(groups[mode]===group));
      assert.equal(await page.locator('#nav-'+group).isVisible(),groups[mode]===group);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    // Transport pictograms must remain distinguishable at their rendered size.
    const glyphs=await page.locator('.mode-switch button .mode-icon').evaluateAll(icons=>icons.map(icon=>({
      shape:icon.innerHTML, visible:!!icon.getClientRects().length,
      width:icon.getBoundingClientRect().width,height:icon.getBoundingClientRect().height,
      inside:!icon.getClientRects().length||(()=>{const a=icon.getBoundingClientRect(),b=icon.closest('button').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right&&a.top>=b.top&&a.bottom<=b.bottom;})()
    })));
    assert.equal(new Set(glyphs.map(g=>g.shape)).size,11);
    for(const g of glyphs.filter(g=>g.visible)){assert.equal(g.width,22);assert.equal(g.height,22);assert.equal(g.inside,true);}

  }
}
async function shot(page,name){
  if(process.env.EVIDENCE_DIR)await page.screenshot({path:process.env.EVIDENCE_DIR+'/'+(baseline?'before':'after')+'-'+name+'.png'});
}
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of widths){
      const {ctx,page,errors}=await open(browser,width);
      const m=await measure(page);
      assert.equal(await page.locator('.mode-button').count(),baseline?8:9);
      assert.equal(m.overflow,0);assert.equal(m.navOverflow,0);
      if(!baseline){
        assert.equal(m.visibleNavButtons,5);assert.ok(m.smallestTap>=44);assert.ok(m.ctaBottom<=m.height);
        const labels=await page.locator('.category-row > button > span').evaluateAll(nodes=>nodes.map(el=>{
          const range=document.createRange();range.selectNodeContents(el);
          const rect=range.getBoundingClientRect(),button=el.closest('button').getBoundingClientRect();
          return {text:el.textContent,size:parseFloat(getComputedStyle(el).fontSize),fits:rect.left>=button.left-1&&rect.right<=button.right+1};
        }));
        assert.equal(labels.length,5);
        for(const label of labels){assert.ok(label.size>=12,JSON.stringify(label));assert.ok(label.fits,JSON.stringify(label));}
        assert.equal(await page.locator('.mode-switch button svg[aria-hidden=true][focusable=false]').count(),11);
        assert.equal(await page.locator('.mode-switch button [style]').count(),0);
      }
      if([390,1440].includes(width))await shot(page,'home-'+width);
      for(const mode of modes){
        await selectMode(page,mode);await verify(page,mode);
        if(width===390&&!baseline&&['daily','sheets'].includes(mode))await shot(page,mode+'-390');
        if(mode==='redts'&&[320,390,1440].includes(width)){
          await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
          await page.locator('#redtsSearchInput').fill('211');
          const redCount=await page.locator('#redtsResultCount').innerText();
          assert.match(redCount,/^\d+ de \d+ registros$/);
          console.log('RED 211: '+redCount);
        }
        if(mode==='sheets'&&[320,390,1440].includes(width)){
          await page.locator('#tableWrap table').waitFor({timeout:30000});
          await page.locator('#sheetSelect').selectOption('0');
          await page.locator('#searchInput').fill('Héroes');
          const metroCount=await page.locator('#resultCount').innerText();
          assert.match(metroCount,/^\d+ de \d+ registros$/);
          console.log('Metro Héroes: '+metroCount);
        }
      }
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify(m));
      await ctx.close();
    }
    if(!baseline){
      for(const broken of [false,true]){
        const {ctx,page}=await open(browser,390,broken);
        for(const mode of modes){await selectMode(page,mode);await verify(page,mode);}
        await selectMode(page,'arrivals');
        // Keyboard opens category, remembers last mode and preserves focus.
        const category=page.locator('[data-nav-group=horarios]');
        await category.focus();await page.keyboard.press('Enter');await verify(page,'bus');
        await page.locator('.mode-button[data-mode=bus]').focus();await page.keyboard.press('Escape');
        assert.equal(await category.evaluate(e=>e===document.activeElement),true);
        await category.press('Enter');await verify(page,'bus');
        await selectMode(page,'planner');await verify(page,'planner');
        // No hidden option can be reached through sequential keyboard focus.
        await page.locator('.mode-button[data-mode=planner]').focus();
        await page.keyboard.press('Tab');
        assert.equal(await page.locator('[data-nav-group=tablas]').evaluate(e=>e===document.activeElement),true);
        await page.keyboard.press('Tab');
        assert.ok(await page.evaluate(()=>!document.activeElement.closest('.group-options')));
        await page.locator('[data-nav-group=tablas]').click();await verify(page,'redts');
        console.log('Teclado y nueve modos: '+(broken?'respaldo sin app.js':'aplicación'));
        await ctx.close();
      }
      const {ctx,page}=await open(browser,390,false,true);
      await verify(page,'redts');
      await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
      assert.equal(await page.locator('#redtsSearchInput').inputValue(),'211');
      console.log('Consulta restaurada: tablas RED y búsqueda 211');
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
