const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const zlib=require('node:zlib');
const {chromium}=require('playwright');

const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const baseline=process.env.TEST_BASELINE==='1';
const evidence=process.env.EVIDENCE_DIR;
const workbook=JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync('redts-data.json.gz.b64','utf8').trim(),'base64')));
const rows=workbook.sheets[0].rows;
const header=rows.findIndex(row=>row.some(c=>c.v==='Código Usuario Servicio'));
const col=rows[header].findIndex(c=>c.v==='Código Usuario Servicio');
const records=rows.slice(header+1).map(r=>String(r[col]?.v??'').replace(/\s/g,'').toUpperCase()).filter(v=>/^[A-Z0-9]+$/.test(v));
const services=[
  {service:'103',destination:'San Joaquín',direction:'1',buses:[{eta:'En menos de 4 min',distance:1222}]},
  {service:'117',destination:'Departamental Ote.',direction:'1',buses:[{eta:'En menos de 2 min',distance:536}]}
];
async function open(browser,width,payload,firstFailure=false){
  const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
  let liveRequests=0;
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='red-transporte-backend.onrender.com'&&url.pathname==='/api/predictions/PC7'){
      liveRequests++;
      return (liveRequests===2||firstFailure&&liveRequests===1)?route.fulfill({status:503,body:'Indisponible'}):route.fulfill({json:{date:'24-12-2026',time:liveRequests===1?'12:30':'12:32',services}});
    }
    if(url.origin!==new URL(site).origin)return route.abort();
    if(payload&&url.pathname.endsWith('/redts-data.json.gz.b64'))return route.fulfill({contentType:'text/plain',body:zlib.gzipSync(JSON.stringify(payload)).toString('base64')});
    return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.clock.install({time:new Date('2026-12-24T15:30:00Z')});
  await page.goto(site,{waitUntil:'domcontentloaded'});
  return {context,page,errors,requests:()=>liveRequests};
}
async function snap(page,name,width){
  if(evidence){
    fs.mkdirSync(evidence,{recursive:true});
    const target={initial:'#arrivalResults',stale:'#arrivalStatus',redts:'#redtsSheetTitle'}[name];
    await page.locator(target).evaluate(node=>node.scrollIntoView({block:'center'}));
    await page.screenshot({path:evidence+'/'+name+'-'+width+'.png'});
  }
}
async function redTable(page){
  await selectMode(page,'redts');
  await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
  await page.locator('#redtsDaySelect').selectOption('todos'); // El oráculo incluye todos los tipos de día.
  const title=await page.locator('#redtsSheetTitle').innerText();
  // The documentary provenance moved into a disclosure; exercise the visible control
  // before verifying the same source and download-date assertions.
  const disclosure=page.locator('#redtsSourceDisclosure');
  if(await disclosure.count()){
    assert.equal(await disclosure.evaluate(e=>e.open),false);
    assert.equal(await page.locator('#redtsScheduleSummary').isVisible(),true);
    await disclosure.locator('summary').click();
    assert.equal(await page.locator('#redtsSourceDetails').isVisible(),true);
  }
  const detail=await page.locator(await disclosure.count()?'#redtsSourceDetails':'#redtsPanel .footnote').innerText();
  return {title,detail};
}
function variant(values){
  const fixture=structuredClone(workbook);
  const row=fixture.sheets[0].rows[0];
  for(let i=1;i<row.length;i++)row[i].v=values[i-1]||'';
  return fixture;
}
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [320,390,1280]){
      const {context,page,errors,requests}=await open(browser,width);
      const mode=page.locator('#arrivalMode'),query=page.locator('#arrivalQuery'),results=page.locator('#arrivalResults'),status=page.locator('#arrivalStatus');
      const initial=await results.innerText();
      if(!baseline){
        assert.match(initial,/código de parada.*PA1/i);assert.doesNotMatch(initial,/estación/i);
        assert.equal(await query.getAttribute('placeholder'),'Ej.: PA1');
        assert.equal(await page.locator('#arrivalQueryLabel').innerText(),'Código de parada');
      }
      if(width===390)await snap(page,'initial',width);
      for(const rail of ['metro','tren','rancagua','all']){
        await mode.selectOption(rail);
        assert.equal(await page.locator('#arrivalScheduled').isVisible(),false);
        if(!baseline){
          assert.match(await results.innerText(),/Selecciona una estación/);
          assert.doesNotMatch(await results.innerText(),/código de parada/);
          assert.equal(await page.locator('#arrivalQueryLabel').innerText(),'Estación');
          assert.match(await query.getAttribute('placeholder'),/^Ej\.:/);
        }
        await page.waitForFunction(()=>!document.querySelector('#searchArrivals').disabled,{timeout:30000});
        await mode.selectOption('bus');
        if(!baseline){
          assert.match(await results.innerText(),/código de parada.*PA1/i);
          assert.doesNotMatch(await results.innerText(),/estación/i);
        }
      }
      assert.equal(requests(),0,'No debe consultar RED cuando se cambia el medio de transporte');
      await query.fill('P');
      await page.locator('#searchArrivals').click();
      if(!baseline)assert.match(await results.innerText(),/código de parada válido.*PA1/);
      assert.equal(requests(),0,'No debe consultar RED si el código no es válido');
      await query.fill('PC7');await query.press('Enter');
      await results.getByText('En menos de 4 min',{exact:true}).waitFor();
      await page.locator('#arrivalScheduled').check();
      await results.getByText(/Estimaciones independientes de RED/).waitFor({timeout:30000});
      const read=()=>results.locator('tbody tr').evaluateAll(rs=>rs.map(row=>[...row.cells].map(c=>c.textContent)));
      const liveRows=await read();
      assert.match(await results.locator('thead').innerText(),/En vivo.*RED/i);
      assert.match(await results.locator('thead').innerText(),/Programado/i);
      await page.locator('#refreshArrivals').click();
      await page.waitForFunction(()=>!document.querySelector('#arrivalStatus').hasAttribute('aria-busy')&&document.querySelector('#arrivalStatus').textContent.includes('proveedor RED'));
      const stale=await results.locator('thead').innerText();
      if(!baseline){
        assert.match(stale,/Guardadas.*RED/i);assert.doesNotMatch(stale,/En vivo/i);
        assert.match(await results.innerText(),/Última respuesta RED: 24-12-2026 12:30/);
        assert.match(await status.innerText(),/no están actualizadas/);
        assert.equal(await results.locator('.red-live-signal').count(),0);
      }
      // Do not recalculate/remove the existing ETAs or planned rows because the label changed.
      assert.deepEqual(await read(),liveRows);
      if(width===390)await snap(page,'stale',width);
      await page.locator('#refreshArrivals').click();
      await page.waitForFunction(()=>!document.querySelector('#arrivalStatus').hasAttribute('aria-busy')&&document.querySelector('#arrivalStatus').textContent.includes('12:32'));
      assert.match(await results.locator('thead').innerText(),/En vivo.*RED/i);
      assert.doesNotMatch(await results.innerText(),/Última respuesta RED/);
      assert.deepEqual(await read(),liveRows);
      assert.equal(requests(),3);
      await page.locator('#arrivalScheduled').uncheck();
      await mode.selectOption('metro');
      await mode.selectOption('bus');
      await query.fill('PC7');
      if(!baseline)assert.doesNotMatch(await results.innerText(),/En menos de 4 min/);
      const red=await redTable(page);
      if(!baseline){
        assert.equal(red.title,'Horarios de RED Movilidad');
        assert.match(red.detail,/Hoja original: /);
        // Current workbook date is explicitly a download date, never service validity.
        const marker=rows.slice(0,header).flat().find(c=>/^\d{2}[-/]\d{2}[-/]\d{4}\s*\|\s*Descarga PO/i.test(String(c.v)));
        if(marker)assert.ok(red.detail.includes('Descarga del PO: '+String(marker.v).slice(0,10).replaceAll('-','/')));
        assert.match(red.detail,/no acredita la vigencia/);
        assert.doesNotMatch(red.detail,/actualizado al 29-11-2026/i);
      }
      assert.equal(await page.locator('#redtsTableWrap tr').count(),rows.length);
      const count=await page.locator('#redtsResultCount').innerText();
      assert.ok(count.startsWith(records.length.toLocaleString('es-CL')));
      await page.locator('#redtsSearchInput').fill('211');
      assert.equal(await page.locator('#redtsResultCount').innerText(),records.filter(c=>c.includes('211')).length+' de '+records.length+' registros');
      await page.locator('#redtsExactSearch').check();
      assert.equal(await page.locator('#redtsResultCount').innerText(),records.filter(c=>c==='211').length+' de '+records.length+' registros');
      await page.locator('#redtsSearchInput').fill('211c');
      assert.equal(await page.locator('#redtsResultCount').innerText(),records.filter(c=>c==='211C').length+' de '+records.length+' registros');
      if(width===390){await page.locator('#redtsClearSearch').click();await snap(page,'redts',width);}
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,initial,stale,red,count,liveRows}));
      await context.close();
    }
    if(!baseline){
      // A first failed request may coexist with PO estimates but must never
      // advertise a live RED prediction or a fictitious last response.
      const failed=await open(browser,390,null,true);
      await failed.page.locator('#arrivalQuery').fill('PC7');
      await failed.page.locator('#searchArrivals').click();
      await failed.page.waitForFunction(()=>!document.querySelector('#arrivalStatus').hasAttribute('aria-busy')&&document.querySelector('#arrivalStatus').textContent.includes('proveedor RED'));
      await failed.page.locator('#arrivalScheduled').check();
      await failed.page.locator('#arrivalResults').getByText(/Estimaciones independientes de RED/).waitFor({timeout:30000});
      const unavailable=await failed.page.locator('#arrivalResults thead').innerText();
      assert.match(unavailable,/Predicciones RED/i);assert.doesNotMatch(unavailable,/En vivo|Guardadas/i);
      assert.doesNotMatch(await failed.page.locator('#arrivalResults').innerText(),/Última respuesta RED/);
      assert.equal(failed.requests(),1);
      assert.deepEqual(failed.errors,[]);
      await failed.context.close();
      for(const [metadata,expectDate] of [
        [['22-12-2026 | Descarga PO vigente'],'22/12/2026'],
        [['29/12/2026 | Descarga PO'],'29/12/2026'],
        [['31-02-2026 | Descarga PO vigente'],null],
        [['22-12-2026 | Vigencia hasta'],null],
        [['22-12-2026 | Descarga PO vigente','23-12-2026 | Descarga PO vigente'],null],
        [[],null]
      ]){
        const {context,page,errors}=await open(browser,390,variant(metadata));
        const red=await redTable(page);
        assert.equal(red.title,'Horarios de RED Movilidad');
        if(expectDate)assert.ok(red.detail.includes('Descarga del PO: '+expectDate),red.detail);
        else assert.match(red.detail,/Fecha de descarga no informada/);
        assert.equal(await page.locator('#redtsTableWrap tr').count(),rows.length);
        assert.deepEqual(errors,[]);
        await context.close();
      }
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
