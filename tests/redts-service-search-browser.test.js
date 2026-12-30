const {selectMode}=require('./helpers/navigation.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const {chromium} = require('playwright');

const site = process.env.TEST_SITE_URL || 'http://127.0.0.1:4173/';
const bytes = fs.readFileSync('redts-data.json.gz.b64');
const sourceHash = crypto.createHash('sha256').update(bytes).digest('hex');
const workbook = JSON.parse(zlib.gunzipSync(Buffer.from(bytes.toString().trim(),'base64')));
const sheet = workbook.sheets[0];
const auditedHash = 'd4d02fbac68d77291b41bf16ce768d33aca02f2d177c883d3f9b3c3c6dabff6e';
// Compute the oracle from the source, independently of the UI filter.
const label = x => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const code = x => String(x ?? '').toUpperCase().replace(/\s/g,'');
const header = sheet.rows.findIndex(r=>r.some(c=>['codigousuarioservicio','codigousuario','codigoservicio','codigodeservicio'].includes(label(c.v))));
assert.ok(header>=0,'El fixture RED debe tener un encabezado de código reconocido');
const col = sheet.rows[header].findIndex(c=>['codigousuarioservicio','codigousuario','codigoservicio','codigodeservicio'].includes(label(c.v)));
const dayCol = sheet.rows[header].findIndex(c=>['tipodia','tipodedia'].includes(label(c.v)));
const senseCol = sheet.rows[header].findIndex(c=>label(c.v)==='sentido');
const records = sheet.rows.map((r,index)=>({index,code:code(r[col]?.v),day:label(r[dayCol]?.v),sense:r[senseCol]?.v}))
  .filter(r=>r.index>header && /^[A-Z0-9]+$/.test(r.code));
const expected = (query,exact,day='todos') => records.filter(r=>(day==='todos'||r.day===day)&&
  (!query||(exact?r.code===query:r.code.includes(query))));
if(sourceHash===auditedHash){
  assert.equal(records.length,1982);
  assert.equal(expected('211',false).length,8);
  assert.equal(expected('211',true).length,6);
  assert.equal(expected('211C',true).length,2);
}

async function open(browser, width, payload){
  const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const u=route.request().url();
    if(!u.startsWith(site))return route.abort();
    if(payload&&u.includes('redts-data.json.gz.b64'))return route.fulfill({contentType:'text/plain',body:zlib.gzipSync(JSON.stringify(payload)).toString('base64')});
    return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-23T15:00:00Z')});
  await page.goto(site,{waitUntil:'domcontentloaded'});
  await selectMode(page,'redts');
  await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
  return {context,page,errors};
}
async function visibleIndices(page){
  return page.locator('#redtsTableWrap tr:not([hidden])').evaluateAll(rows=>rows.map(row=>Number(row.dataset.row)));
}
async function search(page,value,exact,day='todos'){
  await page.locator('#redtsDaySelect').selectOption(day);
  await page.locator('#redtsExactSearch').setChecked(exact);
  await page.locator('#redtsSearchInput').fill(value);
}
async function verifyReal(page,value,exact,day='todos'){
  await search(page,value,exact,day);
  const raw=value.trim(),q=code(value);
  const want=(!raw||/^[A-Z0-9]+$/.test(q))?expected(q,exact,day):[];
  const indices=await visibleIndices(page);
  assert.ok(indices.includes(header),'El encabezado siempre permanece visible');
  assert.deepEqual(indices.filter(i=>i>header&&records.some(r=>r.index===i)),want.map(r=>r.index),
    JSON.stringify({value,exact,day}));
  if(raw)assert.ok(!indices.some(i=>i<header),'Fila de metadatos fuera de la búsqueda');
  const count=await page.locator('#redtsResultCount').innerText();
  if(raw)assert.equal(count,want.length+' de '+expected('',false,day).length+' registros');
  return {count,codes:want.map(r=>r.code),senses:want.map(r=>r.sense)};
}
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [320,390,1280]){
      const {context,page,errors}=await open(browser,width);
      assert.equal(await page.locator('#redtsExactSearch').isChecked(),false);
      // La revisión histórica no tiene PO especiales: probar el valor inicial
      // real sin seleccionar manualmente ningún tipo de día.
      assert.equal(await page.locator('#redtsDaySelect').inputValue(),'auto');
      assert.equal(await page.locator('#redtsDaySelect option[value=auto]').innerText(),'Automático · Laboral (DLN)');
      await page.locator('#redtsSearchInput').fill('211');
      assert.deepEqual((await visibleIndices(page)).filter(i=>i>header),expected('211',false,'laboral').map(r=>r.index));
      assert.equal(await page.locator('#redtsResultCount').innerText(),expected('211',false,'laboral').length+' de '+expected('',false,'laboral').length+' registros');
      await page.locator('#redtsExactSearch').check();
      assert.deepEqual((await visibleIndices(page)).filter(i=>i>header),expected('211',true,'laboral').map(r=>r.index));

      const partial=await verifyReal(page,'211',false);
      const exact=await verifyReal(page,'211',true);
      const variant=await verifyReal(page,' 211 c ',false);
      await verifyReal(page,'211C',true);
      await verifyReal(page,'  G 09 ',false);
      await verifyReal(page,'g09',true);
      await verifyReal(page,'21:15',false);
      await verifyReal(page,'987654321098765',false);
      for(const day of ['laboral','sabado','domingo']){
        await verifyReal(page,'211',false,day);
        await verifyReal(page,'211',true,day);
      }
      await verifyReal(page,'',false);
      await page.locator('#redtsSearchInput').fill('211c');
      await page.locator('#redtsClearSearch').click();
      assert.equal(await page.locator('#redtsSearchInput').inputValue(),'');
      assert.equal(await page.locator('#redtsTableWrap tr:not([hidden])').count(),sheet.rows.length);
      if(width===390){
        await search(page,'211',true,'laboral');
        await page.evaluate(()=>saveAutoRefreshState());
        await page.reload({waitUntil:'domcontentloaded'});
        await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
        assert.equal(await page.locator('#redtsDaySelect').inputValue(),'laboral');
        assert.equal(await page.locator('#redtsSearchInput').inputValue(),'211');
        assert.equal(await page.locator('#redtsExactSearch').isChecked(),true);
        assert.deepEqual((await visibleIndices(page)).filter(i=>i>header),expected('211',true,'laboral').map(r=>r.index));
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,sourceHash,registered:records.length,partial,exact,variant}));
      await context.close();
    }
    // Future workbook: move the code to the very last column and hours first.
    // Include a metadata row containing "211" and a service with hour 21:15.
    const chosen=records.filter(r=>['211','211C','313E','G09'].includes(r.code));
    const permutation=[5,0,6,2,4,3,1];
    const order=row=>permutation.map(i=>row[i]);
    const fixture={...workbook,sheets:[{...sheet,rows:[
      order(sheet.rows[0]).map((c,i)=>i===6?{v:'Descarga 211'}:c),
      order(sheet.rows[header]).map((c,i)=>i===6?{...c,v:'Código de servicio'}:c),
      ...chosen.map(r=>order(sheet.rows[r.index]))
    ]}]};
    const c=await open(browser,390,fixture);
    for(const [query,exact,day] of [['211',false,'todos'],['211',true,'todos'],[' 211 C ',true,'todos'],[' g09 ',false,'laboral'],['211',false,'sabado']]){
      await search(c.page,query,exact,day);
      const q=code(query),want=chosen.map((r,i)=>({...r,index:i+2})).filter(r=>(day==='todos'||r.day===day)&&(exact?r.code===q:r.code.includes(q)));
      assert.deepEqual((await visibleIndices(c.page)).filter(i=>i>1),want.map(r=>r.index));
      assert.ok(!(await visibleIndices(c.page)).includes(0));
    }
    assert.deepEqual(c.errors,[]);await c.context.close();
    // Unknown code header: retain the unfiltered sheet, but fail closed for lookup.
    fixture.sheets[0].rows[1][6]={v:'Campo desconocido'};
    const missing=await open(browser,390,fixture);
    await search(missing.page,'211',false);
    assert.match(await missing.page.locator('#redtsResultCount').innerText(),/No se reconoció/);
    assert.deepEqual((await visibleIndices(missing.page)).filter(i=>i>1),[]);
    await search(missing.page,'',false);
    assert.equal((await visibleIndices(missing.page)).length,fixture.sheets[0].rows.length);
    assert.deepEqual(missing.errors,[]);await missing.context.close();
    // Two equally specific candidates must not silently select either one.
    fixture.sheets[0].rows[1][6]={v:'Código de servicio'};
    fixture.sheets[0].rows[1][0]={v:'Código de servicio'};
    const ambiguous=await open(browser,390,fixture);
    await search(ambiguous.page,'211',false);
    assert.match(await ambiguous.page.locator('#redtsResultCount').innerText(),/No se reconoció/);
    assert.deepEqual((await visibleIndices(ambiguous.page)).filter(i=>i>1),[]);
    assert.deepEqual(ambiguous.errors,[]);await ambiguous.context.close();
    console.log('RED Excel: columnas reordenadas y encabezados desconocidos/ambiguos sin falsos positivos.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
