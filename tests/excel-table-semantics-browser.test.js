const {selectMode}=require('./helpers/navigation.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const zlib=require('node:zlib');
const {chromium}=require('playwright');
const site=process.env.TEST_SITE_URL||'http://127.0.0.1:4173/';
const workbook=JSON.parse(fs.readFileSync('data.json','utf8'));
const red=JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync('redts-data.json.gz.b64','utf8').trim(),'base64'))).sheets[0];
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const text=c=>String(c?.v??'');
const clock=v=>/^\d{1,2}:\d{2}(:\d{2})?$/.test(v);
// Oracle from source: stations/connection records have a name and a time
// after a station or direction heading. A preamble is not a station record.
function oracle(sheet){
  const out=[],headers=[],sections=[];
  let current=-1,section=-1,dir=-1;
  sheet.rows.forEach((r,i)=>{
    if(norm(text(r[0]))==='estacion'){
      current=i;headers.push(i);
      if(i>0&&sheet.rows[i-1].some(c=>norm(text(c))==='direccion')){dir=i-1;headers.push(dir);}
    }else if(/^Combinación\s/i.test(text(r[0]))){section=i;current=-1;sections.push(i);}
    else if(section>=0&&norm(text(r[0]))==='direccion'){current=i;headers.push(i);}
    else if(current>=0&&text(r[0])&&r.slice(1).some(c=>clock(text(c)))){
      out.push({i,section,header:current,dir,query:norm(text(r[0]))});
    }
  });
  return {out,headers,sections};
}
async function rows(page,wrap){
  return page.locator(wrap+' tr').evaluateAll(rs=>rs.map(r=>({
    i:Number(r.dataset.row),kind:r.dataset.excelKind,hidden:r.hidden,
    cells:(()=>{
      const cells=Array.from(r.cells,c=>({text:c.textContent,tag:c.tagName,scope:c.scope,id:c.id,headers:c.getAttribute('headers'),
        bg:c.style.background,color:c.style.color,bold:c.classList.contains('bold'),
        display:getComputedStyle(c).display,weight:getComputedStyle(c).fontWeight,col:c.hasAttribute('data-excel-col')?Number(c.dataset.excelCol):c.cellIndex,span:c.colSpan}));
      if(!cells.some(c=>c.span>1))return cells;
      const logical=Array.from({length:cells.reduce((n,c)=>n+c.span,0)},()=>({text:''}));
      for(const cell of cells)logical[cell.col]=cell;
      return logical;
    })()
  })));
}
async function checkAssociations(page,wrap){
  const errors=await page.locator(wrap+' table').evaluate(table=>{
    const result=[];
    for(const cell of table.querySelectorAll('td[headers]')){
      for(const id of cell.getAttribute('headers').split(' ')){
        const h=document.getElementById(id);
        if(!h||h.tagName!=='TH'||h.closest('table')!==table||(!cell.closest('tr').hidden&&h.closest('tr').hidden))result.push({id,row:cell.closest('tr').dataset.row});
      }
    }
    return result;
  });
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
  try{
    for(const width of [320,390,1280]){
      const context=await browser.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
      await context.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(site,{waitUntil:'domcontentloaded'});
      await selectMode(page,'sheets');
      await page.locator('#tableWrap table').waitFor({timeout:30000});
      assert.equal(await page.locator('#sheetSelect option').count(),workbook.sheets.length);
      const results=[];
      for(const [si,sheet] of workbook.sheets.entries()){
        await page.locator('#sheetSelect').selectOption(String(si));
        const o=oracle(sheet),all=await rows(page,'#tableWrap');
        assert.ok(o.out.length,sheet.name+' tiene registros');
        assert.equal(all.length,sheet.rows.length,sheet.name);
        assert.deepEqual(all.map(r=>r.cells.map(c=>c.text)),sheet.rows.map(r=>r.map(text)),sheet.name+' valores y orden');
        assert.ok(all.every(r=>!r.hidden));
        assert.deepEqual(all.filter(r=>r.kind==='data').map(r=>r.i),o.out.map(r=>r.i),sheet.name+' registros');
        // La hora permanece asociada a su estación y a la dirección
        // inmediatamente anterior; en combinaciones también al título del bloque.
        for(const x of o.out){
          const row=all[x.i],heading=all[x.header];
          assert.equal(row.cells[0].tag,'TH');assert.equal(row.cells[0].scope,'row');
          for(let c=1;c<row.cells.length;c++){
            const h=heading.cells[c];
            assert.equal(h.tag,'TH');assert.equal(h.scope,'col');
            const ids=row.cells[c].headers.split(' ');
            assert.ok(ids.includes(row.cells[0].id));assert.ok(ids.includes(h.id));
            if(x.section>=0)assert.ok(ids.includes(all[x.section].cells[0].id));
            if(x.dir>=0&&text(sheet.rows[x.dir][c]))assert.ok(ids.includes(all[x.dir].cells[c].id));
          }
        }
        await checkAssociations(page,'#tableWrap');
        // Elegir la primera estación y, en combinaciones, exigir los dos sentidos.
        const target=sheet.name==='Linea 1'?'Héroes':text(sheet.rows[o.out[0].i][0]).split(' (')[0];
        await page.locator('#searchInput').fill(target);
        const filtered=await rows(page,'#tableWrap');
        const want=o.out.filter(x=>norm(sheet.rows[x.i].map(text).join('')).includes(norm(target)));
        assert.deepEqual(filtered.filter(r=>r.kind==='data'&&!r.hidden).map(r=>r.i),want.map(x=>x.i));
        assert.equal(await page.locator('#resultCount').innerText(),want.length+' de '+o.out.length+' registros');
        for(const x of want){
          assert.ok(!filtered[x.header].hidden);
          if(x.section>=0)assert.ok(!filtered[x.section].hidden);
          if(x.dir>=0)assert.ok(!filtered[x.dir].hidden);
        }
        await checkAssociations(page,'#tableWrap');
        if(sheet.name==='Linea 1'){
          assert.equal(want.length,1);
          assert.deepEqual(filtered[want[0].i].cells.map(c=>c.text),['Los Héroes','23:00','23:00','23:23','23:13']);
        }
        await page.locator('#searchInput').fill('estacion-inexistente-987654');
        assert.equal(await page.locator('#resultCount').innerText(),'0 de '+o.out.length+' registros');
        assert.equal((await rows(page,'#tableWrap')).filter(r=>r.kind==='data'&&!r.hidden).length,0);
        if(o.sections.length===0)for(const i of o.headers)assert.equal(await page.locator('#tableWrap tr[data-row="'+i+'"]').isVisible(),true);
        await page.locator('#searchInput').fill('');
        assert.ok((await rows(page,'#tableWrap')).every(r=>!r.hidden));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
        results.push({sheet:sheet.name,rows:sheet.rows.length,records:o.out.length,match:target,hits:want.length});
      }
      await selectMode(page,'redts');
      await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
      await page.locator('#redtsDaySelect').selectOption('todos'); // Verificar encabezados de todas las filas.
      const redRows=await rows(page,'#redtsTableWrap');
      assert.equal(redRows.length,red.rows.length);
      const header=redRows.find(r=>r.kind==='header');
      assert.ok(header.cells.every(c=>c.tag==='TH'&&c.scope==='col'));
      for(const r of redRows.filter(r=>r.kind==='data')){
        const service=r.cells.find(c=>c.scope==='row');assert.ok(service);
        for(const c of r.cells.filter(c=>c.tag==='TD')){
          const ids=c.headers.split(' ');assert.ok(ids.includes(service.id));
        }
      }
      await checkAssociations(page,'#redtsTableWrap');
      await page.locator('#redtsSearchInput').fill('211');
      const serviceCol=red.rows[header.i].findIndex(c=>norm(text(c))==='codigousuarioservicio');
      const dayCol=red.rows[header.i].findIndex(c=>norm(text(c))==='tipodia');
      const records=red.rows.slice(header.i+1).filter(r=>/^[a-z0-9]+$/i.test(text(r[serviceCol])));
      assert.equal(await page.locator('#redtsResultCount').innerText(),records.filter(r=>norm(text(r[serviceCol])).includes('211')).length+' de '+records.length+' registros');
      await page.locator('#redtsExactSearch').check();
      assert.equal(await page.locator('#redtsResultCount').innerText(),records.filter(r=>norm(text(r[serviceCol]))==='211').length+' de '+records.length+' registros');
      await page.locator('#redtsDaySelect').selectOption('laboral');
      const laboral=records.filter(r=>norm(text(r[dayCol]))==='laboral');
      assert.equal(await page.locator('#redtsResultCount').innerText(),laboral.filter(r=>norm(text(r[serviceCol]))==='211').length+' de '+laboral.length+' registros');
      await checkAssociations(page,'#redtsTableWrap');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,results,redRows:redRows.length}));
      await context.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
