const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');

const ROOT=path.resolve(process.env.TEST_SITE_ROOT||path.join(__dirname,'..'));
const EVIDENCE=process.env.EVIDENCE_DIR;
const BASELINE=process.env.TEST_BASELINE==='1';
const MAIN='https://horariosbustrenmetrostgo.runs-on.dev';
const PREVIEW='https://horarios-transporte-preview.onrender.com';
const HOST='draker.goatcounter.com';
const TYPES={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.gz':'application/gzip'};
const metrics='/counter/%2Fhorarios-santiago%2Finicio.json';
const missing=BASELINE?'—':'Sin datos';
const normal={origin:MAIN,record:true,total:42,today:7,expected:['42','7']};
const scenarios=[
  {name:'móvil',...normal},
  {name:'escritorio',...normal,width:1280},
  {name:'preview',...normal,origin:PREVIEW,record:false,expected:null},
  {name:'GPC',...normal,deny:true,record:false,expected:null},
  {name:'DNT',...normal,dnt:true,record:false,expected:null},
  {name:'proveedor caído',...normal,fail:true,expected:null},
  {name:'404 diario',...normal,todayStatus:404,expected:['42',missing],screenshot:true,width:390},
  {name:'404 total',...normal,totalStatus:404,expected:[missing,'7']},
  {name:'cero real',...normal,total:0,today:'0',expected:['0','0']},
  {name:'JSON inválido',...normal,badJson:true,expected:['42',missing]},
  {name:'cifra inválida',...normal,today:'1..2',expected:['42',missing]},
  {name:'ambos 503',...normal,totalStatus:503,todayStatus:503,expected:null},
  {name:'espera y respuesta posterior',...normal,delayed:true},
  {name:'tiempo de espera sin AbortSignal.timeout',...normal,delayed:true,timeout:true,expected:['42',missing]}
];
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const scenario of (BASELINE?scenarios.filter(s=>s.name==='404 diario'):scenarios)){
      const {name,origin,deny,dnt,fail,record,width=320,total,today,totalStatus=200,todayStatus=200,badJson,delayed,timeout,expected,screenshot}=scenario;
      const context=await browser.newContext({timezoneId:'America/Santiago',viewport:{width,height:800},serviceWorkers:'block'});
      if(deny)await context.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true}));
      if(dnt)await context.addInitScript(()=>Object.defineProperty(navigator,'doNotTrack',{get:()=> '1'}));
      if(timeout)await context.addInitScript(()=>Object.defineProperty(AbortSignal,'timeout',{value:undefined}));
      let release;const gate=new Promise(resolve=>{release=resolve;});
      const requests=[];
      // Toda petición queda controlada en el navegador. Nunca se envía una visita real.
      await context.route('**/*',async route=>{
        const u=new URL(route.request().url());
        if(u.hostname===HOST){
          requests.push({url:u,headers:route.request().headers()});
          if(fail)return route.abort();
          if(u.pathname==='/count')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
          const daily=u.search==='?start=2026-12-19';
          if(daily&&delayed){
            await gate;
            if(timeout){await route.abort().catch(()=>{});return;}
          }
          const status=daily?todayStatus:totalStatus,headers={'access-control-allow-origin':'*'};
          if(daily&&badJson)return route.fulfill({status,body:'{invalid',contentType:'application/json',headers});
          return route.fulfill({status,json:{count:daily?today:total,count_unique:999},headers});
        }
        if(u.origin!==origin)return route.abort();
        const file=path.resolve(ROOT,'.'+(u.pathname==='/'?'/index.html':u.pathname));
        if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
        return route.fulfill({path:file,contentType:TYPES[path.extname(file)]||'application/octet-stream'});
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-19T01:05:00Z')});
      await page.goto(origin+'/?paradero=NO_ENVIAR',{waitUntil:'load'});
      if(record){
        for(let tries=0;requests.length<3&&tries<50;tries++)await new Promise(resolve=>setTimeout(resolve,50));
        assert.equal(requests.length,3);
        const pixel=requests.find(x=>x.url.pathname==='/count');
        assert.ok(pixel);
        assert.deepEqual([...pixel.url.searchParams],[['p','/horarios-santiago/inicio']]);
        const reads=requests.filter(x=>x.url.pathname===metrics);
        assert.equal(reads.length,2);
        assert.deepEqual(reads.map(x=>x.url.search).sort(),['?start=2026-12-18','?start=2026-12-19']);
        assert.ok(requests.every(x=>!x.headers.referer&&!x.headers.cookie&&!x.url.href.includes('NO_ENVIAR')));
      }else assert.equal(requests.length,0);
      if(delayed){
        await page.waitForFunction(()=>document.querySelector('#visitorTotal')?.textContent==='42');
        assert.equal(await page.locator('#visitorStats').isVisible(),true);
        assert.equal(await page.locator('#visitorToday').textContent(),'Cargando…');
        // The transport UI remains interactive while GoatCounter is pending.
        await selectMode(page,'daily');assert.equal(await page.locator('#dailyPanel').isVisible(),true);
        if(timeout){
          await page.clock.runFor(6500);
          await page.waitForFunction(()=>document.querySelector('#visitorToday')?.textContent==='Sin datos');
        }
        release();
      }
      if(expected){
        await page.waitForFunction(([a,b])=>document.querySelector('#visitorTotal')?.textContent===a&&document.querySelector('#visitorToday')?.textContent===b,expected);
        assert.equal(await page.locator('#visitorStats').isVisible(),true);
        assert.match(await page.locator('#visitorStats').innerText(),/Visitas hoy \(UTC\)/);
        if(!BASELINE)for(const [i,id] of ['visitorTotal','visitorToday'].entries()){
          assert.equal(await page.locator('#'+id).getAttribute('data-visitor-state'),expected[i]===missing?'unavailable':'available');
        }
        assert.ok(await page.locator('#visitorStats').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
        if(screenshot&&EVIDENCE)await page.locator('#visitorStats').screenshot({path:path.join(EVIDENCE,(BASELINE?'before':'after')+'-404-390.png')});
      }else{
        if(record&&!BASELINE)await page.waitForFunction(()=>['visitorTotal','visitorToday'].every(id=>document.getElementById(id)?.dataset.visitorState==='unavailable'));
        assert.equal(await page.locator('#visitorStats').isVisible(),false);
      }
      await selectMode(page,'daily');
      assert.equal(await page.locator('#dailyPanel').isVisible(),true);
      assert.equal(requests.length,record?3:0);
      assert.deepEqual(errors,[]);
      console.log(name+': '+requests.length+' solicitudes interceptadas; '+(expected?expected.join(' / '):'contador oculto')+'; consulta operativa.');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
