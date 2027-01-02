const {chooseTheme}=require('./helpers/theme.cjs');
const assert=require('node:assert/strict');
const {chromium,firefox,webkit}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const stamp='2026-12-29T18:00:00Z';
const fixture={schema:1,metro:{status:'ok',observedAt:stamp,notices:[
{id:'metro:l1',operator:'metro',title:'Línea 1 · Los Héroes',detail:'Estación sin detención',status:'active',source:'Metro',url:'https://www.metro.cl/',observedAt:stamp},
{id:'metro:l5',operator:'metro',title:'Línea 5 · Baquedano',detail:'Incidencia anterior',status:'resolved',source:'Metro',url:'https://www.metro.cl/',observedAt:stamp,resolvedAt:stamp}
]},red:{status:'ok',observedAt:stamp,nos:{state:'Sin alteraciones',detail:''},notices:[
{id:'red:211',operator:'red',title:'211 · Santiago',detail:'<img src=x onerror=alert(1)> Desvío anunciado',status:'published',period:'29 Dic 2026 - Hasta que terminen las obras',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:urgent',operator:'red',title:'102 · Santiago',detail:'Desvío por emergencia en servicio',status:'published',period:'29 Dic 2026 - Hasta nuevo aviso',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:old',operator:'red',title:'103 · Santiago',detail:'Desvío por incendio',status:'published',period:'15 Dic 2026 - Hasta nuevo aviso',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:old2',operator:'red',title:'106 · Ñuñoa',detail:'Desvío por obras',status:'published',period:'03 Dic 2026 - Se mantiene de manera indefinida hasta nuevo aviso',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:unknown',operator:'red',title:'107 · Ñuñoa',detail:'Fecha no verificable',status:'unconfirmed',period:'Sin fecha precisa',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:invalid',operator:'red',title:'108 · Ñuñoa',detail:'Fecha inválida',status:'published',period:'31 Feb 2026 - Hasta nuevo aviso',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:future',operator:'red',title:'109 · Ñuñoa, Santiago y otros sectores con desvíos temporales de itinerario por trabajos programados',detail:'Desvío próximo',status:'upcoming',period:'30 Dic 2026 - Hasta nuevo aviso',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:ended',operator:'red',title:'105 · Santiago',detail:'Desvío anterior',status:'scheduled-ended',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp},
{id:'red:work',operator:'red',title:'104 · Santiago',detail:'Desvío por trabajos programados',status:'active',period:'29 Dic 2026 - 30 Dic 2026',url:'https://www.red.cl/estado-del-servicio/',observedAt:stamp}

]}};
(async()=>{
 const names=process.env.TEST_ENGINE?[process.env.TEST_ENGINE]:['chromium'];
 const browser=await ({chromium,firefox,webkit}[names[0]]).launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
 try{
 for(const width of [320,360,375,390,412,430,640,768,1257,1280,1440]){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',timezoneId:'Pacific/Honolulu'});
  let failed=false,requests=0,responseFixture=structuredClone(fixture);
  await ctx.route('**/*',r=>{if(r.request().url().endsWith('/api/notices')){requests++;return failed?r.abort():r.fulfill({json:responseFixture,headers:{'Access-Control-Allow-Origin':'*'}});}
   return r.request().url().startsWith('http://127.0.0.1:4173/')?r.continue():r.abort();});
  const page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-29T18:00:00Z')});
  await page.goto('http://127.0.0.1:4173/');
  assert.equal(requests,0);
  await page.locator('#arrivalMode').selectOption('metro');
  const contextual=page.locator('.metro-context');
  await contextual.getByText('Incidencias actuales de Metro').waitFor();
  assert.match(await contextual.innerText(),/Los Héroes.*Estación sin detención/s);
  assert.equal(requests,1);
  const contextDetails=contextual.locator('details'),contextSummary=contextDetails.locator('summary');
  assert.equal(await contextDetails.evaluate(el=>el.open),true);
  await contextSummary.click();
  assert.equal(await contextDetails.evaluate(el=>el.open),false);
  assert.match(await contextSummary.innerText(),/Mostrar/);
  assert.equal(await contextual.locator('.operational-details').isVisible(),false);
  assert.ok(await page.locator('#arrivalsPanel .metro-context').isVisible());
  const colours=locator=>locator.evaluate(el=>{const css=getComputedStyle(el);return [css.backgroundColor,css.color]});
  assert.deepEqual(await colours(contextual),['rgb(255, 240, 240)','rgb(122, 37, 37)']);
  assert.equal((await colours(page.locator('#newYearNotice')))[0],'rgb(255, 244, 206)');

  await selectMode(page,'daily');
  assert.ok(await page.locator('#dailyPanel .metro-context').isVisible());
  assert.equal(await contextDetails.evaluate(el=>el.open),false);
  await contextSummary.click();
  assert.equal(await contextDetails.evaluate(el=>el.open),true);
  await page.locator('#dailyDate').fill('2027-01-02');
  assert.equal(await contextual.isVisible(),false);
  await page.locator('#dailyDate').fill('2026-12-29');
  assert.ok(await contextual.isVisible());
  await page.locator('#dailyMode').selectOption('tren');
  assert.equal(await contextual.isVisible(),false);
  await page.locator('#dailyMode').selectOption('metro');
  await selectMode(page,'planner');
  assert.ok(await page.locator('#plannerPanel .metro-context').isVisible());
  await page.locator('#plannerDate').fill('2027-01-02');
  assert.equal(await contextual.isVisible(),false);
  await page.locator('#plannerDate').fill('2026-12-29');
  assert.ok(await contextual.isVisible());
  await selectMode(page,'last');
  assert.ok(await page.locator('#lastPanel .metro-context').isVisible());
  await selectMode(page,'sheets');
  assert.ok(await page.locator('#sheetsPanel .metro-context').isVisible());
  await contextual.getByRole('button',{name:'Ver todos los avisos'}).click();
  await page.locator('#noticeResults').getByText('Estación sin detención').waitFor();
  assert.deepEqual(await page.locator('#noticeResults .notice-section h3').allTextContents(),['Metro','EFE','RED Movilidad']);
  assert.deepEqual(await page.locator('#noticeOperator option').allTextContents(),['Todos','Metro','EFE','RED Movilidad']);
  assert.equal(await contextual.isVisible(),false);
  assert.equal(requests,1);
  assert.match(await page.locator('#avisosPanel #newYearNotice').innerText(),/Año Nuevo 2027/);
  const disclosure=page.locator('#avisosPanel #newYearNotice details');
  const toggle=disclosure.locator('summary');
  const compact=await disclosure.boundingBox();
  assert.equal(await disclosure.evaluate(el=>el.open),false);
  assert.match(await toggle.innerText(),/Mostrar/);
  await toggle.click();
  assert.equal(await disclosure.evaluate(el=>el.open),true);
  assert.ok((await disclosure.boundingBox()).height>compact.height);
  assert.match(await toggle.innerText(),/Ocultar/);
  await toggle.click();
  assert.equal(await disclosure.evaluate(el=>el.open),false);
  console.log('Aviso compacto '+width+'px: '+compact.height+'px.');

  assert.match(await page.locator('#noticeResults').innerText(),/15:00/);
  assert.equal(await page.locator('#noticeResults img').count(),0);
  const redNotice=page.locator('details[data-notice-id="red:red:211"]');
  const redOld=page.locator('details[data-notice-id="red:red:old"]');
  const group=page.locator('#redOpenEndedNotices'),groupSummary=group.locator(':scope > summary');
  const redOld2=page.locator('details[data-notice-id="red:red:old2"]');
  const assertDisclosureAlignment=async()=>{
    const rows=await page.locator('#noticeResults :is(.notice-disclosure,.notice-group)>summary').evaluateAll(summaries=>summaries.filter(s=>s.getBoundingClientRect().width>0).map(s=>{
      const copy=s.querySelector('.notice-summary-copy'),show=s.querySelector('.notice-toggle-show'),hide=s.querySelector('.notice-toggle-hide'),arrow=s.querySelector('.notice-chevron');
      const label=s.parentElement.open?hide:show,other=s.parentElement.open?show:hide;
      const bounds=s.getBoundingClientRect(),left=copy.getBoundingClientRect(),action=label.getBoundingClientRect(),icon=arrow.getBoundingClientRect();
      return {title:copy.innerText,visible:action.width>0,hidden:other.getBoundingClientRect().width===0,height:bounds.height,copyGap:action.left-left.right,iconGap:icon.left-action.right,rightGap:bounds.right-icon.right,fit:copy.scrollWidth<=copy.clientWidth+1};
    }));
    assert.ok(rows.length>=8);
    for(const row of rows){
      assert.ok(row.visible&&row.hidden&&row.fit,width+'px '+JSON.stringify(row));
      assert.ok(row.height>=44&&row.copyGap>=0&&row.iconGap>=0&&row.iconGap<=14&&row.rightGap>=0&&row.rightGap<=15,width+'px '+JSON.stringify(row));
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  };
  await assertDisclosureAlignment();

  assert.equal(await group.evaluate(e=>e.open),false);
  assert.match(await groupSummary.innerText(),/Avisos sin fecha de término \(2\).*Iniciados antes de hoy.*Mostrar/s);
  assert.ok((await groupSummary.boundingBox()).height>=44);
  assert.equal(await redOld.isVisible(),false);
  assert.equal(await redOld2.isVisible(),false);
  assert.equal(await group.locator('details.notice-disclosure').count(),2);
  // Dates that are missing, invalid, finite, or future are never buried in the historical group.
  for(const key of ['red:211','red:urgent','red:work','red:unknown','red:invalid','red:future']){
    const row=page.locator('details[data-notice-id="red:'+key+'"]');
    assert.ok(await row.isVisible(),key);
    assert.equal(await row.evaluate(e=>Boolean(e.closest('#redOpenEndedNotices'))),false);
  }
  assert.match(await redNotice.locator('summary').innerText(),/Inicio hoy según RED/);
  await groupSummary.focus();await page.keyboard.press('Enter');
  assert.equal(await group.evaluate(e=>e.open),true);
  assert.match(await groupSummary.innerText(),/Ocultar/);
  await assertDisclosureAlignment();
  assert.ok(await redOld.isVisible());
  await redOld.locator('summary').click();
  assert.ok(await redOld.locator('.notice-detail').isVisible());
  assert.equal(await redOld2.evaluate(e=>e.open),false);
  await groupSummary.click();
  assert.equal(await group.evaluate(e=>e.open),false);
  assert.equal(await redOld.isVisible(),false);
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.equal(await group.evaluate(e=>e.open),false);
  await groupSummary.click();
  assert.equal(await redOld.evaluate(e=>e.open),true);
  assert.ok(await redOld.locator('.notice-detail').isVisible());
  await redOld.locator('summary').click();
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.equal(await group.evaluate(e=>e.open),true);
  assert.equal(await redOld.evaluate(e=>e.open),false);
  // Group and child controls are independent; collapse persists across refresh.
  await groupSummary.click();
  const redWork=page.locator('details[data-notice-id="red:red:work"]');
  const metroUrgent=page.locator('li.notice-priority').filter({hasText:'Los Héroes'});
  const redUrgent=page.locator('li.notice-priority').filter({hasText:'102 · Santiago'});
  assert.equal(await metroUrgent.isVisible(),true);
  assert.equal(await redUrgent.isVisible(),true);
  assert.equal(await page.locator('li.notice-priority').count(),2);
  for(const urgent of [metroUrgent,redUrgent]){
    const d=urgent.locator('details');
    assert.equal(await d.evaluate(e=>e.open),true);
    await d.locator('summary').click();
    assert.equal(await d.evaluate(e=>e.open),false);
    assert.match(await d.locator('summary').innerText(),/Mostrar/);
    assert.equal(await d.locator('.notice-detail').isVisible(),false);
  }
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.equal(await metroUrgent.locator('details').evaluate(e=>e.open),false);
  assert.equal(await redUrgent.locator('details').evaluate(e=>e.open),false);
  await metroUrgent.locator('summary').click();
  await redUrgent.locator('summary').click();

  assert.equal(await redNotice.evaluate(e=>e.open),false);
  assert.equal(await redOld.evaluate(e=>e.open),false);
  assert.equal(await redWork.evaluate(e=>e.open),false);
  assert.equal(await redNotice.locator('.notice-detail').isVisible(),false);
  assert.equal(await redNotice.locator('summary').getByText('211 · Santiago').isVisible(),true);
  assert.match(await redNotice.locator('summary').innerText(),/Publicado, sin fecha de término/);
  await redNotice.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await redNotice.evaluate(e=>e.open),true);
  assert.equal(await redNotice.getByText('Ver aviso oficial').isVisible(),true);
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.equal(await redNotice.evaluate(e=>e.open),true);
  await redNotice.locator('summary').click();
  assert.equal(await redNotice.evaluate(e=>e.open),false);
  await redNotice.locator('summary').click();

  await page.locator('#noticeOperator').selectOption('metro');
  assert.equal(await group.count(),0);
  assert.equal(await page.getByText('211 · Santiago').count(),0);
  assert.equal(await page.locator('#noticeStatusFilter').count(),0);
  assert.ok(await page.locator('#avisosPanel #newYearNotice').isVisible());
  assert.equal(await page.getByText('Línea 5 · Baquedano',{exact:true}).count(),0);
  const operatorFilter=page.locator('#noticeOperator');
  const efe=page.locator('.notice-section').filter({has:page.getByRole('heading',{name:'EFE',exact:true})});
  await operatorFilter.selectOption('efe');
  assert.match(await efe.innerText(),/sin fuente automatizada verificada/);
  assert.match(await efe.innerText(),/Estado general de Tren Nos.*Informado por RED: Sin alteraciones/s);
  assert.doesNotMatch(await efe.innerText(),/No hay un historial verificado/);
  assert.equal(await efe.getByRole('link',{name:'Sitio EFE'}).count(),1);
  // The source link remains focused when the same section is rendered again.
  const efeLink=efe.getByRole('link',{name:'Sitio EFE'});
  await efeLink.focus();
  await ctx.setOffline(true);
  await page.getByText('Sin conexión. Estado actual no confirmado.',{exact:true}).waitFor();
  assert.ok(await efeLink.evaluate(e=>document.activeElement===e));
  assert.match(await efe.innerText(),/Última información guardada de RED, no confirma el estado actual/);
  await ctx.setOffline(false);
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(await efeLink.evaluate(e=>document.activeElement===e));
  await operatorFilter.selectOption('red');
  assert.equal(await page.getByText('105 · Santiago',{exact:true}).count(),0);
  assert.equal(await efe.count(),0);
  await operatorFilter.selectOption('all');
  assert.equal(await page.getByText('105 · Santiago',{exact:true}).count(),0);
  assert.equal(await page.getByText('Línea 5 · Baquedano',{exact:true}).count(),0);
  assert.equal(await group.evaluate(e=>e.open),false);
  const style=await operatorFilter.evaluate(el=>{const c=getComputedStyle(el);return [c.backgroundColor,c.color,c.borderTopColor,c.borderTopWidth,c.borderRadius,c.fontSize,el.getBoundingClientRect().height]});
  assert.deepEqual(style.slice(0,6),['rgb(255, 255, 255)','rgb(26, 46, 70)','rgb(203, 214, 226)','1px','8px','14px']);
  assert.ok(style[6]>=44);
  async function fullOperatorLabels(){
    for(const option of ['all','metro','efe','red']){
      await operatorFilter.selectOption(option);
      const fits=await operatorFilter.evaluate(el=>{
        const css=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');
        ctx.font=css.font;
        return el.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-30>=ctx.measureText(el.selectedOptions[0].text).width;
      });
      assert.ok(fits,width+'px '+option);
    }
    await operatorFilter.selectOption('all');
    assert.ok((await page.locator('#noticeRefresh').boundingBox()).height>=44);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  }
  await fullOperatorLabels();
  assert.equal(await redNotice.evaluate(e=>e.open),true);
  failed=true;
  await page.locator('#noticeRefresh').click();
  await page.getByText('No se pudieron actualizar los avisos.',{exact:false}).waitFor();
  assert.match(await page.locator('#noticeResults').innerText(),/Información guardada/);
  assert.equal(await page.locator('details[data-notice-id="red:red:urgent"]').evaluate(e=>e.open),false);
  assert.equal(await metroUrgent.getByText('Incidencia guardada').isVisible(),true);
  assert.doesNotMatch(await page.locator('#noticeResults').innerText(),/Sin incidencias informadas/);
  await chooseTheme(page,'dark');
  await assertDisclosureAlignment();
  for(const filter of [operatorFilter]){
    assert.deepEqual(await colours(filter),['rgb(22, 35, 51)','rgb(229, 237, 246)']);
    assert.equal(await filter.evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(82, 104, 129)');
    await page.keyboard.press('Tab');
    await filter.focus();
    const focus=await filter.evaluate(el=>({visible:el.matches(':focus-visible'),color:getComputedStyle(el).outlineColor,style:getComputedStyle(el).outlineStyle}));
    assert.equal(focus.visible,true);
    assert.equal(focus.color,'rgb(155, 210, 255)');
    assert.notEqual(focus.style,'none');
  }
  await operatorFilter.selectOption('efe');
  assert.match(await efe.innerText(),/Última información guardada de RED, no confirma el estado actual/);
  await operatorFilter.selectOption('all');
  await fullOperatorLabels();
  assert.deepEqual(await colours(metroUrgent),['rgb(67, 33, 41)','rgb(255, 208, 208)']);
  assert.deepEqual(await colours(contextual),await colours(metroUrgent));
  assert.equal(await group.evaluate(e=>e.open),false);
  assert.ok(await redNotice.isVisible());
  assert.match(await redNotice.locator('summary').innerText(),/Inicio hoy · información guardada/);
  await groupSummary.click();
  assert.ok(await redOld.isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  await groupSummary.click();
  // Reproduce the audit failure: a focused link inside a historical group
  // survives offline/online, the periodic refresh and disappearance fallback.
  failed=false;
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  await groupSummary.click();
  if(!(await redOld.evaluate(e=>e.open)))await redOld.locator('summary').click();
  const focusedLink=redOld.getByRole('link',{name:'Ver aviso oficial'});
  await focusedLink.focus();
  const top=await focusedLink.evaluate(e=>e.getBoundingClientRect().top);
  await ctx.setOffline(true);
  await page.getByText('Sin conexión. Estado actual no confirmado.',{exact:true}).waitFor();
  assert.ok(await focusedLink.evaluate(e=>document.activeElement===e),'focused grouped link lost at disconnect');
  assert.ok(Math.abs(await focusedLink.evaluate(e=>e.getBoundingClientRect().top)-top)<=2,'unexpected shift of focused element');
  assert.equal(await group.evaluate(e=>e.open),true);
  assert.equal(await redOld2.evaluate(e=>e.open),false);
  assert.equal(await page.getByText('105 · Santiago',{exact:true}).count(),0);
  assert.equal(await page.getByText('Línea 5 · Baquedano',{exact:true}).count(),0);
  await ctx.setOffline(false);
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(await focusedLink.evaluate(e=>document.activeElement===e));
  let before=requests;
  await page.clock.fastForward(121000);
  await page.waitForFunction(()=>document.querySelector('#noticeLoadStatus').textContent.startsWith('Avisos consultados.'));
  assert.ok(requests>before);
  assert.ok(await focusedLink.evaluate(e=>document.activeElement===e),'focused link lost on periodic refresh');
  responseFixture.red.notices.find(n=>n.id==='red:old').status='scheduled-ended';
  before=requests;
  await page.clock.fastForward(121000);
  await redOld.waitFor({state:'detached'});
  assert.ok(requests>before);
  assert.ok(await groupSummary.evaluate(e=>document.activeElement===e),'focus did not return to surviving group');
  assert.equal(await group.evaluate(e=>e.open),true);
  assert.equal(await redOld2.evaluate(e=>e.open),false);
  await redOld2.locator('summary').focus();
  responseFixture.red.notices.find(n=>n.id==='red:old2').status='scheduled-ended';
  await page.clock.fastForward(121000);
  await group.waitFor({state:'detached'});
  assert.ok(await operatorFilter.evaluate(e=>document.activeElement===e),'missing group did not return focus to operator filter');
  // A manual refresh is keyboard-operable and leaves focus on its own control.
  responseFixture=structuredClone(fixture);
  await page.locator('#noticeRefresh').focus();
  await page.keyboard.press('Enter');
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(await page.locator('#noticeRefresh').evaluate(e=>document.activeElement===e));
  assert.ok(await redOld.count());
  if(await group.evaluate(e=>e.open))await groupSummary.click();
  // An automatic update must not steal focus from an external select.
  await operatorFilter.focus();
  await page.clock.fastForward(121000);
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(await operatorFilter.evaluate(e=>document.activeElement===e));
  failed=true;
  // A new Santiago day moves yesterday's indefinite notices into the group.
  await page.clock.setSystemTime(new Date('2026-12-30T03:05:00Z'));
  await page.locator('#noticeRefresh').click();
  await page.getByText('No se pudieron actualizar los avisos.',{exact:false}).waitFor();
  assert.equal(await group.locator('details.notice-disclosure').count(),4);
  assert.equal(await redNotice.isVisible(),false);
  await groupSummary.click();
  assert.ok(await redNotice.isVisible());
  assert.match(await redNotice.locator('summary').innerText(),/Guardado/);
  await groupSummary.click();
  await page.locator('[data-mode=arrivals]').click();
  assert.ok(await page.locator('#avisosPanel').isHidden());
  assert.match(await contextual.innerText(),/Estado actual no confirmado/);
  if(!(await contextDetails.evaluate(e=>e.open)))await contextSummary.click();
  const contextLink=contextual.getByRole('link',{name:'Fuente oficial Metro'});
  await contextLink.focus();
  await ctx.setOffline(true);
  await page.getByText('Sin conexión. Estado actual no confirmado.',{exact:true}).waitFor({state:'attached'});
  assert.ok(await contextLink.evaluate(e=>document.activeElement===e));
  failed=false;
  await ctx.setOffline(false);
  await page.getByText('Avisos consultados.',{exact:false}).waitFor({state:'attached'});
  assert.ok(await contextLink.evaluate(e=>document.activeElement===e));
  // A formerly active finite period cached on the previous day must expire.
  await selectMode(page,'avisos');
  await ctx.setOffline(true);
  await page.clock.setSystemTime(new Date('2026-12-31T03:05:00Z'));
  await page.locator('#noticeRefresh').click();
  assert.equal(await redWork.count(),0);
  assert.equal(await page.getByText('105 · Santiago',{exact:true}).count(),0);
  assert.equal(await page.getByText('Línea 5 · Baquedano',{exact:true}).count(),0);
  await page.locator('[data-mode=arrivals]').click();
  await page.locator('#arrivalMode').selectOption('bus');
  assert.equal(await contextual.isVisible(),false);
  // Startup restored from a snapshot containing completed records.
  await ctx.setOffline(false);
  failed=true;
  await page.reload();
  await selectMode(page,'avisos');
  await page.getByText('No se pudieron actualizar los avisos.',{exact:false}).waitFor();
  assert.equal(await page.getByText('105 · Santiago',{exact:true}).count(),0);
  assert.equal(await page.getByText('Línea 5 · Baquedano',{exact:true}).count(),0);
  assert.ok(await redNotice.isVisible()||await group.isVisible());
  // Real incident shape: one line-level advisory and seven station closures.
  failed=false;
  responseFixture=structuredClone(fixture);
  const closed=['El Llano','San Miguel','Lo Vial','Departamental','Ciudad del Niño','Lo Ovalle','El Parrón'];
  const metroRow=(id,title,detail,at=stamp)=>({id,operator:'metro',title,detail,status:'active',url:'https://www.metro.cl/api/estadoRedDetalle.php',observedAt:at});
  responseFixture.metro.notices.push(metroRow('metro:l2','Línea 2','L2 disponible desde Vespucio Norte a Franklin y La Cisterna a Hospital el Pino'));
  closed.forEach((station,i)=>responseFixture.metro.notices.push(metroRow('metro:l2:'+i,'Línea 2 · '+station,'Cierre temporal')));
  responseFixture.metro.notices.push(metroRow('metro:l2:different','Línea 2 · Franklin','Sin detención','2026-12-29T18:01:00Z'));
  responseFixture.metro.notices.push(metroRow('metro:l2:duplicate','Línea 2 · El Llano','Cierre temporal'));
  responseFixture.metro.notices.push(metroRow('metro:l2:distinct','Línea 2 · El Llano','Sin detención','2026-12-29T18:01:00Z'));
  responseFixture.metro.notices.push(metroRow('metro:l4:one','Línea 4','Primera incidencia de línea'));
  responseFixture.metro.notices.push(metroRow('metro:l4:two','Línea 4','Segunda incidencia de línea'));
  // Returning to Avisos must retry automatically after a prior failed request.
  await page.locator('[data-mode=arrivals]').click();
  await page.locator('#arrivalMode').selectOption('bus');
  before=requests;
  await selectMode(page,'avisos');
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(requests>before);
  const metroGroup=page.locator('details[data-notice-id="metro:group:Línea 2"]');
  assert.equal(await metroGroup.count(),1);
  assert.equal(await metroGroup.evaluate(e=>e.open),true);
  assert.match(await metroGroup.locator('summary').innerText(),/8 estaciones afectadas/);
  for(const station of closed)assert.ok((await metroGroup.innerText()).includes(station));
  assert.match(await metroGroup.innerText(),/Franklin.*Sin detención|Sin detención.*Franklin/s);
  assert.equal(await metroGroup.locator('.metro-station-list > li').count(),2);
  const stateRows=await metroGroup.locator('.metro-station-list > li').allTextContents();
  assert.equal((stateRows[0].match(/El Llano/g)||[]).length,1);
  assert.match(stateRows[1],/El Llano/);
  const lineOnly=page.locator('details[data-notice-id="metro:group:Línea 4"]');
  assert.match(await lineOnly.innerText(),/Primera incidencia de línea.*Segunda incidencia de línea/s);
  assert.doesNotMatch(await lineOnly.locator('summary').innerText(),/0 estaciones/);
  assert.equal(await metroGroup.getByRole('link',{name:'Consultar estado en Metro'}).getAttribute('href'),'https://www.metro.cl/');
  assert.equal(await metroGroup.locator('a[href*="/api/"]').count(),0);
  assert.equal(await metroGroup.locator('[data-line="2"]').count(),1);
  assert.ok((await metroGroup.boundingBox()).height<500,'too tall at '+width);
  await metroGroup.locator('summary').focus();await page.keyboard.press('Enter');
  assert.equal(await metroGroup.evaluate(e=>e.open),false);
  await page.locator('#noticeRefresh').click();
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.equal(await metroGroup.evaluate(e=>e.open),false);
  await metroGroup.locator('summary').click();
  const metroGroupLink=metroGroup.getByRole('link',{name:'Consultar estado en Metro'});
  await metroGroupLink.focus();
  await ctx.setOffline(true);
  await page.getByText('Sin conexión. Estado actual no confirmado.',{exact:true}).waitFor();
  assert.ok(await metroGroupLink.evaluate(e=>document.activeElement===e));
  assert.match(await metroGroup.locator('summary').innerText(),/Incidencia guardada/);
  await ctx.setOffline(false);
  await page.getByText('Avisos consultados.',{exact:false}).waitFor();
  assert.ok(await metroGroupLink.evaluate(e=>document.activeElement===e));
  await page.locator('[data-mode=arrivals]').click();
  await page.locator('#arrivalMode').selectOption('metro');
  assert.match(await contextual.innerText(),/8 estaciones afectadas/);
  assert.equal(await contextual.locator('.metro-context-list > li').count(),3);
  assert.equal(await contextual.locator('[data-line="2"]').count(),1);
  for(const station of closed)assert.ok((await contextual.innerText()).includes(station));
  await contextual.getByRole('button',{name:'Ver todos los avisos'}).click();
  assert.ok(await metroGroup.isVisible());
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('Avisos: '+width+' px, filtros, hora Santiago, caché, fallo, navegación.');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
