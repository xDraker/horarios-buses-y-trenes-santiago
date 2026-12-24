const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');

const ROOT=path.resolve(process.env.TEST_SITE_ROOT||path.join(__dirname,'..'));
const MAIN='https://horariosbustrenmetrostgo.runs-on.dev';
const PREVIEW='https://horarios-transporte-preview.onrender.com';
const HOST='draker.goatcounter.com';
const TYPES={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.gz':'application/gzip'};
const metrics='/counter/%2Fhorarios-santiago%2Finicio.json';
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const [name,origin,deny,fail,record] of [
      ['móvil',MAIN,false,false,true],['escritorio',MAIN,false,false,true],
      ['preview',PREVIEW,false,false,false],['GPC',MAIN,true,false,false],['proveedor caído',MAIN,false,true,true]
    ]){
      const context=await browser.newContext({timezoneId:'America/Santiago',viewport:{width:name==='escritorio'?1280:320,height:800},serviceWorkers:'block'});
      if(deny)await context.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true}));
      const requests=[];
      // Toda petición queda controlada en el navegador. Nunca se envía una visita real.
      await context.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.hostname===HOST){
          requests.push({url:u,headers:route.request().headers()});
          if(fail)return route.abort();
          if(u.pathname==='/count')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
          return route.fulfill({json:{count:u.search==='?start=2026-12-19'?'7':'42'},headers:{'access-control-allow-origin':'*'}});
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
      if(record&&!fail){
        await page.waitForFunction(()=>document.querySelector('#visitorTotal')?.textContent==='42'&&document.querySelector('#visitorToday')?.textContent==='7');
        assert.equal(await page.locator('#visitorToday').textContent(),'7');
        assert.equal(await page.locator('#visitorStats').isVisible(),true);
        assert.match(await page.locator('#visitorStats').innerText(),/Visitas hoy \(UTC\)/);
        assert.ok(await page.locator('#visitorStats').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      }else assert.equal(await page.locator('#visitorStats').isVisible(),false);
      await selectMode(page,'daily');
      assert.equal(await page.locator('#dailyPanel').isVisible(),true);
      assert.equal(requests.length,record?3:0);
      assert.deepEqual(errors,[]);
      console.log(name+': '+requests.length+' solicitudes interceptadas; consulta de horarios operativa.');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
