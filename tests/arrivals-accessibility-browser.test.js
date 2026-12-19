const assert=require('node:assert/strict');
const playwright=require('playwright');

const url=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const engine=process.env.TEST_BROWSER||'chromium';
const baseline=process.env.TEST_BASELINE==='1';
const services=[
  {service:'103',destination:'San Joaquín',direction:'1',buses:[{eta:'En menos de 4 min',distance:1222}]},
  {service:'117',destination:'Departamental Ote.',direction:'1',buses:[{eta:'En menos de 2 min',distance:536}]},
  {service:'QA',destination:'Destino deliberadamente extenso para probar lectura sin recortes en pantallas angostas',buses:[{eta:'Información de prueba extensa que se debe ajustar a la columna sin recortar ni desplazar horizontalmente'}]}
];

(async()=>{
  const browser=await playwright[engine].launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{});
  try{
    for(const width of [320,390,768,1280]){
      const context=await browser.newContext({viewport:{width,height:820},timezoneId:'America/Santiago',serviceWorkers:'block'});
      let redRequests=0;
      await context.route('**/*',route=>{
        const request=new URL(route.request().url());
        if(request.hostname==='red-transporte-backend.onrender.com'&&request.pathname==='/api/predictions/PC7')
          return route.fulfill({json:{date:'18-12-2026',time:++redRequests===1?'14:35':'14:36',services}});
        return request.origin===new URL(url).origin?route.continue():route.abort();
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:new Date('2026-12-18T17:35:00Z')});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '));
      if(!baseline){
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement?.className),'skip-link');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(()=>document.activeElement?.id),'inicio');
        const planner=page.getByRole('button',{name:'Planificador Metro y Trenes'});
        assert.equal(await planner.getAttribute('aria-controls'),'plannerPanel');
        await planner.focus();
        await page.keyboard.press('Enter');
        assert.equal(await planner.getAttribute('aria-pressed'),'true');
        const arrivals=page.getByRole('button',{name:'Próximas Llegadas'});
        await arrivals.focus();
        await page.keyboard.press('Enter');
      }

      const check=page.locator('#arrivalScheduled'), mode=page.locator('#arrivalMode');
      await mode.selectOption('metro');
      assert.equal(await check.isVisible(),false);
      await mode.selectOption('bus');
      assert.equal(await check.isVisible(),true);
      await page.locator('#arrivalQuery').fill('PC7');
      await page.locator('#arrivalQuery').press('Enter');
      const table=page.locator('#arrivalResults .arrivals-table');
      await table.getByText('San Joaquín',{exact:true}).waitFor();
      const liveOnly=await page.locator('.arrival-scroll').evaluate(n=>({
        overflow:n.scrollWidth-n.clientWidth,
        columns:n.querySelectorAll('th').length,
        tabIndex:n.tabIndex,
        cellFont:getComputedStyle(n.querySelector('td')).fontSize,
        pageOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
      }));
      assert.equal(liveOnly.columns,2);
      if(!baseline){
        assert.ok(liveOnly.overflow<=1,JSON.stringify(liveOnly));
        assert.ok(liveOnly.pageOverflow<=1,JSON.stringify(liveOnly));
        assert.equal(liveOnly.tabIndex,-1);
        assert.ok(parseInt(liveOnly.cellFont,10)>=13);
      }

      await check.check();
      await page.locator('#arrivalResults').getByText(/Estimaciones independientes de RED/).waitFor();
      assert.equal(await table.getByRole('columnheader').count(),3);
      const rows=await table.locator('tbody tr').evaluateAll(all=>all.map(r=>({service:r.cells[0].querySelector('.transport-badge')?.textContent.trim(),destination:r.cells[0].textContent,live:r.cells[1].textContent,scheduled:r.cells[2].textContent})));
      for(const [code,dest,eta] of [['103','San Luis De Macul','En menos de 4 min'],['117','Departamental Oriente','En menos de 2 min']]){
        const r=rows.filter(x=>x.service===code);
        assert.equal(r.length,1,JSON.stringify(r));
        assert.ok(r[0].destination.includes(dest)&&r[0].live.includes(eta)&&/\d\d:\d\d/.test(r[0].scheduled),JSON.stringify(r));
      }
      const region=page.locator('.arrival-scroll'), overflow=await region.evaluate(n=>n.scrollWidth-n.clientWidth);
      if(!baseline&&width<=390){
        assert.ok(overflow>1);
        assert.equal(await region.getAttribute('aria-describedby'),'redArrivalScrollHint');
        assert.equal(await region.evaluate(n=>n.tabIndex),0);
        const sticky=table.locator('th').first(), before=await sticky.boundingBox();
        await region.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(()=>document.querySelector('.arrival-scroll').scrollLeft>0);
        const after=await sticky.boundingBox();
        assert.ok(Math.abs(before.x-after.x)<=2,{before,after});
        await page.clock.runFor(60000);
        // Avanzar el reloj dispara el temporizador, pero no espera la respuesta HTTP
        // ni que el DOM se reemplace. Esperar la marca de la segunda respuesta.
        await page.waitForFunction(()=>{
          const status=document.querySelector('#arrivalStatus');
          return status?.textContent.includes('14:36')&&!status.hasAttribute('aria-busy');
        });
        assert.equal(redRequests,2,'Debe haber una sola consulta en el primer refresco automático');
        assert.equal(await page.evaluate(()=>{
          const current=document.querySelector('#arrivalResults .arrival-scroll');
          return Boolean(current&&document.activeElement===current);
        }),true,'No se debe perder el foco al completar el refresco RED');
      }
      if(!baseline){
        const colors=await page.locator('#arrivalStatus').evaluate(el=>{
          const fg=getComputedStyle(el).color;
          let node=el;
          while(node&&getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)')node=node.parentElement;
          return [fg,node?getComputedStyle(node).backgroundColor:'rgb(255, 255, 255)'];
        });
        const lum=s=>s.match(/\d+/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[0.2126,0.7152,0.0722][i],0);
        const l=colors.map(lum).sort((a,b)=>b-a);
        assert.ok((l[0]+0.05)/(l[1]+0.05)>=4.5,colors.join(' vs '));
      }
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({engine,width,liveOnly,combinedOverflow:overflow,red:rows.filter(x=>['103','117'].includes(x.service))}));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
