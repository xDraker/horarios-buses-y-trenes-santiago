const assert=require('node:assert/strict');
const {chromium,firefox,webkit}=require('playwright');
const {chooseTheme}=require('./helpers/theme.cjs');
const engine=process.env.TEST_ENGINE||'chromium';
const site='http://127.0.0.1:4173/';
(async()=>{
  const browser=await ({chromium,firefox,webkit}[engine]).launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    // Existing installations must begin in automatic mode even if an earlier
    // version stored a manual light/dark preference. A new explicit choice is
    // preserved independently across reloads and the legal page.
    for(const saved of ['light','dark']){
      const legacy=await browser.newContext({timezoneId:'America/Santiago',serviceWorkers:'block'});
      await legacy.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
      await legacy.addInitScript(value=>localStorage.setItem('horarios-theme',value),saved);
      const p=await legacy.newPage();
      const expected=saved==='light'?'dark':'light';
      await p.clock.setFixedTime(new Date(saved==='light'?'2027-06-21T02:00:00Z':'2027-06-21T15:00:00Z'));
      await p.goto(site,{waitUntil:'domcontentloaded'});
      assert.equal(await p.locator('html').getAttribute('data-theme-preference'),'auto','legacy '+saved);
      assert.equal(await p.locator('html').getAttribute('data-theme'),expected);
      assert.equal(await p.locator('#themeOptions [data-theme-choice=auto]').getAttribute('aria-pressed'),'true');
      await chooseTheme(p,saved);
      await p.reload({waitUntil:'domcontentloaded'});
      assert.equal(await p.locator('html').getAttribute('data-theme-preference'),saved);
      assert.equal(await p.locator('html').getAttribute('data-theme'),saved);
      await p.getByRole('link',{name:'Aviso legal'}).click();
      await p.getByRole('heading',{name:'Aviso legal y exención de responsabilidad'}).waitFor();
      assert.equal(await p.locator('html').getAttribute('data-theme-preference'),saved);
      await p.getByRole('link',{name:/Volver a Horarios/}).click();
      await p.locator('#themeToggle').waitFor();
      await chooseTheme(p,'auto');
      await p.reload({waitUntil:'domcontentloaded'});
      assert.equal(await p.locator('html').getAttribute('data-theme-preference'),'auto');
      assert.equal(await p.locator('html').getAttribute('data-theme'),expected);
      await legacy.close();
    }
    const ctx=await browser.newContext({viewport:{width:320,height:844},timezoneId:'Pacific/Honolulu',colorScheme:'light',serviceWorkers:'block'});
    await ctx.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
    const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.clock.install({time:new Date('2026-12-30T09:30:00Z')});
    await page.goto(site,{waitUntil:'domcontentloaded'});
    const theme=()=>page.locator('html').getAttribute('data-theme');
    const preference=()=>page.locator('html').getAttribute('data-theme-preference');
    assert.equal(await theme(),'dark');assert.equal(await preference(),'auto');
    const toggle=page.locator('#themeToggle'),options=page.locator('#themeOptions');
    assert.equal(await toggle.getAttribute('aria-label'),'Tema: Automático (oscuro)');
    assert.ok(await toggle.locator('.theme-auto-mark').isVisible());
    assert.equal(await page.locator('meta[name=theme-color]').getAttribute('content'),'#c62828');
    const events=await page.evaluate(()=>SolarTheme.state(Date.now()));
    // Pause and cross the computed transition without navigating or reloading.
    await page.clock.pauseAt(new Date(events.sunrise-1000));
    assert.equal(await theme(),'dark');
    await page.clock.runFor(1050);assert.equal(await theme(),'light');
    assert.equal(await toggle.getAttribute('aria-label'),'Tema: Automático (claro)');
    await page.emulateMedia({colorScheme:'dark'});
    assert.equal(await theme(),'light','El modo automático depende de Santiago, no del tema del sistema');
    await page.clock.setSystemTime(new Date(events.sunset-1000));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    assert.equal(await theme(),'light');
    await page.clock.runFor(1050);assert.equal(await theme(),'dark');
    // Keyboard, group dimensions and dismissal without horizontal overflow.
    for(const width of [320,360,375,390,412,768,1280]){
      await page.setViewportSize({width,height:844});
      await toggle.focus();await page.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.themeChoice),'auto');
      assert.ok(await options.isVisible());
      const bounds=await options.boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,JSON.stringify({width,bounds}));
      for(const button of await options.locator('button').all())assert.ok((await button.boundingBox()).height>=44);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
      await page.keyboard.press('Escape');assert.equal(await options.isVisible(),false);
      assert.equal(await toggle.evaluate(e=>document.activeElement===e),true);
    }
    await chooseTheme(page,'light');assert.equal(await theme(),'light');assert.equal(await preference(),'light');
    assert.equal(await page.evaluate(()=>localStorage.getItem('horarios-theme-preference-v2')),'light');
    await page.clock.setSystemTime(new Date('2027-06-21T01:00:00Z'));
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    assert.equal(await theme(),'light');
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await theme(),'light');assert.equal(await preference(),'light');
    await chooseTheme(page,'auto');assert.equal(await theme(),'dark');assert.equal(await preference(),'auto');
    await page.clock.setSystemTime(new Date('2027-06-21T15:00:00Z'));
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await theme(),'light');
    await chooseTheme(page,'dark');
    assert.equal(await theme(),'dark');assert.equal(await preference(),'dark');
    await page.getByRole('link',{name:'Aviso legal'}).click();
    await page.getByRole('heading',{name:'Aviso legal y exención de responsabilidad'}).waitFor();
    assert.equal(await theme(),'dark');
    await page.getByRole('link',{name:/Volver a Horarios/}).click();
    // WebKit may commit the new document before the link click resolves;
    // wait for the actual application markup, after the blocking theme script.
    await page.locator('#themeToggle').waitFor();
    assert.equal(await theme(),'dark');assert.equal(await preference(),'dark');
    await chooseTheme(page,'auto');assert.equal(await theme(),'light');
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await theme(),'light');assert.equal(await preference(),'auto');
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(engine+': solar exact boundaries, keyboard, automatic default for existing installations, explicit manual preferences, Santiago vs device and legal page.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
