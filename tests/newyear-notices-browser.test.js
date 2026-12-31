const {chooseTheme}=require('./helpers/theme.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {selectMode}=require('./helpers/navigation.cjs');
const site='http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
 try{
  // El equipo puede estar en otra zona horaria; la app siempre usa Santiago.
  const ctx=await browser.newContext({viewport:{width:320,height:844},timezoneId:'Pacific/Honolulu'});
  await ctx.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.clock.install({time:new Date('2026-12-29T15:00:00Z')});
  await p.goto(site);
  const notice=p.locator('#newYearNotice'),arrival=p.locator('#arrivalMode');
  const state=async key=>{await p.waitForFunction(k=>{const e=document.getElementById('newYearNotice');return k?e&&!e.hidden&&e.dataset.noticeKey===k:!e||e.hidden;},key);};
  await state('red-day|red-night-long|red-night-short|red-116');
  const summary=notice.locator('summary'),details=notice.locator('details');
  assert.equal(await details.evaluate(el=>el.open),false);
  assert.match(await summary.innerText(),/Mostrar/);
  assert.equal(await notice.locator('.newyear-details').isVisible(),false);
  const compactHeight=(await notice.boundingBox()).height;
  assert.ok(compactHeight<=76,compactHeight);
  await summary.focus();await p.keyboard.press('Enter');
  assert.equal(await details.evaluate(el=>el.open),true);
  assert.match(await summary.innerText(),/Ocultar/);
  assert.ok((await notice.boundingBox()).height>compactHeight);
  await summary.click();
  assert.equal(await details.evaluate(el=>el.open),false);
  assert.equal(await notice.locator('a').first().isVisible(),false);
  await summary.click();
  assert.match(await notice.innerText(),/104, 107, 201.*B30n/s);
  assert.match(await notice.innerText(),/119, 207, 405.*B31n/s);
  assert.match(await notice.innerText(),/Santa Clara con Los Jardines/);
  assert.match(await notice.innerText(),/116x \(U10, TS 1016x\)/);
  assert.match(await notice.innerText(),/cuatro salidas entre las 07:00 y 07:59/);
  assert.match(await notice.innerText(),/sin minutos exactos publicados/);
  assert.equal(await notice.locator('a').count(),3);
  assert.equal(await notice.locator('a[href*="programas-de-operacion-especiales-2027"]').count(),1);
  assert.equal(await notice.locator('svg').getAttribute('aria-hidden'),'true');
  assert.equal(await notice.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 244, 206)');
  for(const w of [320,390,1280]){
    await p.setViewportSize({width:w,height:844});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    assert.ok(await p.evaluate(()=>document.querySelector('#searchArrivals').getBoundingClientRect().bottom<document.querySelector('#newYearNotice').getBoundingClientRect().top));
  }
  await p.setViewportSize({width:390,height:844});
  await chooseTheme(p,'dark');
  assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  const contrast=await notice.evaluate(el=>{
    const css=getComputedStyle(el),lum=color=>{
      const rgb=color.match(/\d+/g).slice(0,3).map(c=>Number(c)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
    };const a=lum(css.color),b=lum(css.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
  assert.ok(contrast>=4.5,contrast);
  await chooseTheme(p,'light');
  if(process.env.EVIDENCE_DIR){fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});await notice.screenshot({path:process.env.EVIDENCE_DIR+'/ano-nuevo-red-390.png'});}
  await arrival.selectOption('metro');await state('metro');
  assert.equal(await details.evaluate(el=>el.open),true);
  const metro=await notice.innerText();
  assert.match(metro,/01:00/);for(const station of ['Los Héroes','Universidad de Chile','Santa Lucía','Universidad Católica','Parque Almagro'])assert.ok(metro.includes(station));
  assert.equal(await notice.locator('a').count(),1);
  if(process.env.EVIDENCE_DIR)await notice.screenshot({path:process.env.EVIDENCE_DIR+'/ano-nuevo-metro-390.png'});
  await arrival.selectOption('tren');await state('');
  await arrival.selectOption('rancagua');await state('');
  await selectMode(p,'daily');
  await p.locator('#dailyMode').selectOption('metro');
  await p.locator('#dailyDate').fill('2027-01-02');await state('');
  await p.locator('#dailyDate').fill('2027-01-01');await state('metro');
  await p.locator('#dailyMode').selectOption('tren');await state('');
  await selectMode(p,'planner');await p.locator('#plannerDate').fill('2026-12-31');await state('metro');
  await selectMode(p,'bus');await p.locator('#busDate').fill('2027-01-01');await state('red-night-long|red-night-short|red-116');
  await p.locator('#busDate').fill('2026-12-30');await state('');
  await selectMode(p,'arrivals');await arrival.selectOption('bus');await state('red-day|red-night-long|red-night-short|red-116');
  // Al avanzar el reloj, solo se retira el aviso cuyo intervalo terminó.
  for(const [time,key] of [['2027-01-01T03:00:00Z','red-night-long|red-night-short|red-116'],['2027-01-01T04:00:00Z','red-night-long|red-116'],['2027-01-01T08:30:00Z','red-116']]){
    await p.clock.setSystemTime(new Date(time));await p.clock.fastForward(61000);await state(key);
  }
  await arrival.selectOption('metro');await state('');
  await arrival.selectOption('bus');await state('red-116');
  await p.clock.setSystemTime(new Date('2027-01-01T11:00:00Z'));await p.clock.fastForward(61000);await state('');
  assert.deepEqual(errors,[]);
  await ctx.close();

  // La propia aplicación queda en caché: el aviso no necesita consultar
  // los comunicados externos y desaparece estando desconectada.
  const offline=await browser.newContext({viewport:{width:390,height:844},timezoneId:'America/Santiago'});
  const q=await offline.newPage();
  await q.clock.install({time:new Date('2026-12-31T20:00:00Z')});
  await q.goto(site,{waitUntil:'load'});await q.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await q.reload({waitUntil:'load'});
  await q.locator('#newYearNotice').waitFor();
  await offline.setOffline(true);
  await q.reload({waitUntil:'domcontentloaded'});
  await q.locator('#newYearNotice').waitFor();
  assert.match(await q.locator('#newYearNotice').innerText(),/Año Nuevo 2027/);
  await q.clock.setSystemTime(new Date('2027-01-01T11:00:00Z'));await q.clock.fastForward(61000);
  await q.locator('#newYearNotice').waitFor({state:'hidden'});
  await offline.close();
  console.log('Avisos temporales: 320/390/1280 px, amarillo, fuentes, transporte/fecha, cambio de hora y caducidad sin conexión.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
