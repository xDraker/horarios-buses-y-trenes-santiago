const {chooseTheme}=require('./helpers/theme.cjs');
const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {chromium}=require('playwright');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
const evidence=process.env.EVIDENCE_DIR;
const modes=['arrivals','daily','po','planner','last','bus','sheets','redts',...(baseline?[]:['avisos'])];
const services=[
  {service:'103',destination:'San Joaquín',direction:'1',buses:[{eta:'En menos de 4 min',distance:1222}]},
  {service:'117',destination:'Departamental Ote.',direction:'1',buses:[{eta:'En menos de 2 min',distance:536}]}
];
async function open(browser,width){
  const context=await browser.newContext({viewport:{width,height:width<=430?844:900},timezoneId:'America/Santiago',serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='red-transporte-backend.onrender.com'&&url.pathname==='/api/predictions/PC7')return route.fulfill({json:{date:'24-12-2026',time:'12:30',services}});
    if(url.origin===new URL(site).origin)return route.continue();
    return route.abort();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-24T15:30:00Z')});
  await page.goto(site,{waitUntil:'domcontentloaded'});
  return {context,page,errors};
}
async function openMethod(page,mode){
  const note=page.locator('#'+mode+'Panel > details.method-disclosure');
  if(await note.count()){
    assert.equal(await note.evaluate(e=>e.open),false);
    await note.locator('summary').click();
    assert.ok(await note.locator('p').isVisible());
  }
  return async()=>{if(await note.count())await note.locator('summary').click();};
}
async function stats(page,selectors){
  return page.evaluate(selectors=>{
    const lum=(color)=>color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const output={};
    for(const selector of selectors){
      const nodes=[...document.querySelectorAll(selector)].filter(e=>e.getClientRects().length&&e.textContent.trim());
      const measured=nodes.map(e=>{
        const style=getComputedStyle(e);let bg=e;
        while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
        const background=bg?getComputedStyle(bg).backgroundColor:'rgb(255, 255, 255)';
        const a=lum(style.color),b=lum(background);
        return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),size:parseFloat(style.fontSize),color:style.color,background};
      });
      if(measured.length)output[selector]={n:measured.length,contrast:Math.min(...measured.map(m=>m.ratio)),size:Math.min(...measured.map(m=>m.size)),weakest:measured.reduce((a,b)=>a.ratio<b.ratio?a:b)};
    }
    return output;
  },selectors);
}
async function snap(page,selector,state,width){
  if(!evidence||![390,1440].includes(width))return;
  fs.mkdirSync(evidence,{recursive:true});
  await page.locator(selector).first().evaluate(e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:evidence+'/'+state+'-'+width+'.png'});
}
async function table(page,selector,fit=true){
  const el=page.locator(selector);
  await el.waitFor({timeout:30000});
  const result=await el.evaluate(t=>{
    const wrap=t.parentElement;
    const rows=[...t.querySelectorAll('tr:not([hidden])')];
    const cells=rows.flatMap(r=>[...r.cells].filter(c=>c.getClientRects().length));
    if(!t.isConnected||!cells.length)throw Error('Tabla no visible al medir');
    return {
      wrapOverflow:wrap.scrollWidth-wrap.clientWidth,tableOverflow:t.scrollWidth-t.clientWidth,
      columns:t.querySelector('tr[data-excel-kind=header],thead tr')?.cells.length||rows[0].cells.length,
      values:rows.map(r=>[...r.cells].map(c=>c.textContent)),
      backgrounds:cells.map(c=>getComputedStyle(c).backgroundColor),
      badges:[...t.querySelectorAll('.transport-badge')].map(e=>[e.textContent,getComputedStyle(e).backgroundColor]),
      cellClipping:cells.filter(c=>c.scrollWidth>c.clientWidth+1).slice(0,3).map(c=>c.textContent),
      pageOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
    };
  });
  if(!baseline){
    assert.ok(result.pageOverflow<=1,JSON.stringify({...result,values:undefined,backgrounds:undefined}));
    if(fit){assert.ok(result.wrapOverflow<=1&&result.tableOverflow<=1,JSON.stringify({...result,values:undefined,backgrounds:undefined}));assert.deepEqual(result.cellClipping,[]);}
  }
  return {rows:result.values.length,columns:result.columns,hash:crypto.createHash('sha256').update(JSON.stringify(result.values)).digest('hex'),backgrounds:crypto.createHash('sha256').update(JSON.stringify(result.backgrounds)).digest('hex'),backgroundSummary:Object.fromEntries([...new Set(result.backgrounds)].map(c=>[c,result.backgrounds.filter(x=>x===c).length])),badgeColors:crypto.createHash('sha256').update(JSON.stringify(result.badges)).digest('hex'),wrapOverflow:result.wrapOverflow,tableOverflow:result.tableOverflow,cellClipping:result.cellClipping};
}
function check(s,minimumSizes={}){
  if(baseline)return;
  for(const [selector,m] of Object.entries(s)){
    assert.ok(m.contrast>=4.5,selector+' ratio='+m.contrast+' '+JSON.stringify(m.weakest));
    if(minimumSizes[selector])assert.ok(m.size>=minimumSizes[selector],selector+' size='+m.size);
  }
}
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [320,375,390,430,768,1024,1440]){
      const {context,page,errors}=await open(browser,width);
      const results={width};
      results.cta=await page.locator('#searchArrivals').evaluate(e=>({bottom:e.getBoundingClientRect().bottom,height:innerHeight}));
      const closeInitialMethod=await openMethod(page,'arrivals');
      const initSelectors=['.source','.brand small','#arrivalSourceNote','#arrivalsPanel .method-note p','#arrivalResults .empty-state span','main > .footnote','footer .creator-copyright','.mode-button'];
      results.home=await stats(page,initSelectors);
      results.prose=await page.locator('#arrivalsPanel .method-note p').evaluate(e=>({width:e.getBoundingClientRect().width,maxWidth:getComputedStyle(e).maxWidth}));
      if(!baseline)assert.ok(Number.parseFloat(results.prose.maxWidth)>0&&results.prose.width<=Number.parseFloat(results.prose.maxWidth)+1);
      check(results.home,{'.source':12,'.brand small':11,'#arrivalSourceNote':13,'#arrivalsPanel .method-note p':14,'main > .footnote':13});
      assert.equal(await page.locator('.mode-button').count(),baseline?8:9);
      if(!baseline)assert.ok(results.cta.bottom<=results.cta.height+(width===320?8:0),JSON.stringify(results.cta));
      await snap(page,'#arrivalsPanel .method-note','home',width);
      await closeInitialMethod();
      await page.evaluate(()=>scrollTo(0,0));
      // The navigation and forms remain intact at all seven CSS widths.
      for(const mode of modes){
        await selectMode(page,mode);
        assert.equal(await page.locator('#'+mode+'Panel').isVisible(),true);
        assert.equal(await page.locator('.mode-button[aria-pressed=true]').count(),1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth<=1));
      }
      // Detailed data and contrast comparisons at the narrowest width,
      // a typical phone, and wide desktop; all queries use the same clock/data.
      if([320,390,1440].includes(width)){
        const go=mode=>selectMode(page,mode);
        await go('arrivals');await page.locator('#arrivalQuery').fill('PC7');await page.locator('#searchArrivals').click();
        await page.locator('#arrivalResults table').waitFor();
        results.redLive=await table(page,'#arrivalResults table');
        await page.locator('#arrivalScheduled').check();
        await page.locator('#arrivalResults').getByText(/Estimaciones independientes de RED/).waitFor();
        results.redCombined=await table(page,'#arrivalResults table',false);
        results.redContrast=await stats(page,['#arrivalStatus','#arrivalResults .arrival-source-note','#arrivalResults th','#arrivalResults td.arrival-live-value','#arrivalResults td.arrival-po-value']);
        check(results.redContrast);
        await go('daily');await page.locator('#dailyStation').fill('Baquedano');await page.locator('#dailyDate').fill('2026-12-24');await page.locator('#dailySearch').click();
        results.daily=await table(page,'#dailyResults table');
        const closeDailyMethod=await openMethod(page,'daily');
        results.dailyContrast=await stats(page,['#dailyResults th','#dailyResults .last-time','#dailyResults .other-routes','#dailyPanel .method-note p','#dailyResults .transport-badge']);
        check(results.dailyContrast);
        await closeDailyMethod();
        await snap(page,'#dailyResults table thead','daily',width);
        await go('last');await page.locator('#lastStationInput').fill('Los Héroes');await page.locator('#lastDate').fill('2026-12-24');await page.locator('#showLastTrains').click();
        await page.waitForFunction(()=>document.querySelector('#lastStatus')?.textContent.includes('Consulta completada'),null,{timeout:30000});
        results.last=await table(page,'#lastTrainResults table');
        const closeLastMethod=await openMethod(page,'last');
        results.lastContrast=await stats(page,['#lastTrainResults th','#lastTrainResults .estimate-tag','#lastTrainResults .other-routes','#lastPanel .method-note p','#lastTrainResults .transport-badge']);
        check(results.lastContrast);
        await closeLastMethod();
        await go('planner');await page.locator('#originInput').fill('Los Héroes');await page.locator('#destinationInput').fill('Inés de Suárez');await page.locator('#plannerDate').fill('2026-12-24');await page.locator('#plannerTime').fill('12:00');await page.locator('#searchRoute').click();
        await page.locator('#plannerResults .route-leg').first().waitFor({timeout:30000});
        results.planner=crypto.createHash('sha256').update(await page.locator('#plannerResults').textContent()).digest('hex');
        results.plannerContrast=await stats(page,['#plannerStatus','.planner-latest-option small','.route-summary span','.route-times span','.leg-copy span:not(.transport-badge)','.leg-time span','.connection','#plannerResults .transport-badge']);
        check(results.plannerContrast);
        await snap(page,'#plannerResults .route-top','planner',width);
        await go('bus');await page.locator('#busSearchInput').fill('506');
        results.bus=await table(page,'#busResults table');
        results.busContrast=await stats(page,['#busResults th','#busResults td small','#busResults .bus-time','#busResults .transport-badge']);
        check(results.busContrast);
        await snap(page,'#busResults table thead','bus',width);
        await go('po');await page.locator('#poRoute').fill('106');await page.locator('#poSearch').click();
        await page.locator('#poResults table').first().waitFor({timeout:30000});
        results.po=crypto.createHash('sha256').update(await page.locator('#poResults').textContent()).digest('hex');
        results.poContrast=await stats(page,['#poResults .method-note p','#poResults .results-heading span','#poResults th','#poResults .transport-badge']);
        check(results.poContrast);
        await go('sheets');await page.locator('#tableWrap table').waitFor();
        results.sheets=[];
        for(const option of await page.locator('#sheetSelect option').all()){
          await page.locator('#sheetSelect').selectOption(await option.getAttribute('value'));
          results.sheets.push(await table(page,'#tableWrap table'));
          check(await stats(page,['#tableWrap :is(th,td)']),{'#tableWrap :is(th,td)':width<=600?13:12});
        }
        await page.locator('#sheetSelect').selectOption('0');await page.locator('#searchInput').fill('Héroes');
        results.metroExcelContrast=await stats(page,['#tableWrap :is(td,th)','.sheet-label','.count']);
        await snap(page,'#tableWrap','metro-excel',width);
        await go('redts');await page.locator('#redtsTableWrap table').waitFor();
        await page.locator('#redtsDaySelect').selectOption('todos'); // Revisar todas las filas.
        results.redExcel=await table(page,'#redtsTableWrap table');
        if(!baseline){await page.locator('#redtsSourceDisclosure summary').click();assert.equal(await page.locator('#redtsSourceDetails').isVisible(),true);}
        results.redExcelContrast=await stats(page,['#redtsTableWrap :is(td,th)','#redtsSourceDetails','#redtsScheduleSummary','#redtsSourceDisclosure summary','.sheet-label','.count']);
        check(results.redExcelContrast,{'#redtsTableWrap :is(td,th)':width<=600?13:12,'#redtsSourceDetails':13,'#redtsScheduleSummary':13,'#redtsSourceDisclosure summary':13});
        await page.locator('#redtsSearchInput').fill('211');await snap(page,'#redtsSheetTitle','red-excel',width);
        if(!baseline){
          // The chosen theme changes appearance, never cell values or official badges.
          const snapshot=()=>page.evaluate(()=>({
            colored:[...document.querySelectorAll('.excel :is(td,th):not([data-theme-neutral])')].map(c=>[c.textContent,getComputedStyle(c).backgroundColor,getComputedStyle(c).color]),
            badges:[...document.querySelectorAll('.transport-badge')].map(c=>[c.textContent,getComputedStyle(c).backgroundColor,getComputedStyle(c).color]),
            neutral:[...document.querySelectorAll('.excel [data-theme-neutral]')].length
          }));
          const light=await snapshot();
          assert.ok(light.neutral>0,'Debe haber celdas neutras adaptables');
          await chooseTheme(page,'dark');
          await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
          assert.equal(await page.locator('#themeOptions [data-theme-choice=dark]').getAttribute('aria-pressed'),'true');
          const dark=await snapshot();
          assert.deepEqual(dark.colored,light.colored,'No cambiar los rellenos de color del Excel');
          assert.deepEqual(dark.badges,light.badges,'No cambiar los colores oficiales de transporte');
          check(await stats(page,['#redtsTableWrap :is(td,th)','#redtsSourceDetails','#redtsScheduleSummary','#redtsSourceDisclosure summary','.sheet-label','.count']));
          const neutral=await page.locator('#redtsTableWrap [data-theme-neutral]').first().evaluate(e=>getComputedStyle(e).backgroundColor);
          assert.equal(neutral,'rgb(22, 35, 51)');
          await snap(page,'#redtsTableWrap','dark-red-excel',width);
          for(const mode of modes){
            await go(mode);
            assert.equal(await page.locator('#'+mode+'Panel').isVisible(),true);
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth<=1));
            const closeDarkMethod=await openMethod(page,mode);
            check(await stats(page,['.source','.brand small','.mode-button','.group-button','.panel-heading h2','.sub','main > .footnote','footer .creator-copyright','.method-note p','.last-table th','.last-time','.transport-badge','.other-routes','.route-summary strong','.route-summary span','.route-times strong','.leg-copy strong','.leg-copy span:not(.transport-badge)','.connection','.arrival-live-value','.arrival-po-value','.estimate-tag','.operational-warning']));
            await closeDarkMethod();
          }
          await go('planner');await snap(page,'#plannerResults','dark-planner',width);
          await go('arrivals');await snap(page,'#arrivalsPanel','dark-home',width);
          // Explicit selection overrides system changes and survives reload.
          await chooseTheme(page,'light');
          assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
          await page.reload({waitUntil:'domcontentloaded'});
          assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
          assert.equal(await page.locator('#themeOptions [data-theme-choice=light]').getAttribute('aria-pressed'),'true');
        }
      }
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify(results));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
