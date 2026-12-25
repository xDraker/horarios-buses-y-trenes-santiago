const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [base,candidate,output='excel-comparison']=process.argv.slice(2);
if(!base||!candidate)throw Error('Uso: node tools/compare_excel_tables.cjs URL_BASE URL_CANDIDATO [DIRECTORIO]');
fs.mkdirSync(output,{recursive:true});
(async()=>{
 const b=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:undefined);
 try{
 for(const width of [390,1280]){
  const tabs=[];
  for(const [name,url] of [['before',base],['after',candidate]]){
   const site=url.replace(/\/?$/,'/');
   const c=await b.newContext({viewport:{width,height:844},timezoneId:'America/Santiago',serviceWorkers:'block'});
   await c.route('**/*',r=>r.request().url().startsWith(site)?r.continue():r.abort());
   const p=await c.newPage();await p.goto(site);await p.locator('.mode-button[data-mode=sheets]').click();await p.locator('#tableWrap table').waitFor();
   tabs.push({name,c,p});
  }
  async function snapshot(p,selector){return p.locator(selector+' tr').evaluateAll(rs=>rs.map(r=>[...r.cells].map(c=>{const s=getComputedStyle(c);return [c.textContent,s.backgroundColor,s.color,s.fontSize,s.fontWeight,s.fontStyle,s.textAlign,s.verticalAlign,s.padding,s.whiteSpace]})))}
  for(let i=0;i<15;i++){
   for(const t of tabs)await t.p.locator('#sheetSelect').selectOption(String(i));
   assert.deepEqual(await snapshot(tabs[1].p,'#tableWrap'),await snapshot(tabs[0].p,'#tableWrap'),'estilos hoja '+i+' / '+width);
  }
  for(const t of tabs){
   await t.p.locator('#sheetSelect').selectOption('0');await t.p.locator('#searchInput').fill('Héroes');
   await t.p.locator('#tableWrap').screenshot({path:path.join(output,'h0204-'+t.name+'-heroes-'+width+'.png')});
   await t.p.locator('#sheetSelect').selectOption('8');await t.p.locator('#searchInput').fill('Héroes');
   await t.p.locator('#tableWrap').screenshot({path:path.join(output,'h0204-'+t.name+'-combination-'+width+'.png')});
   await t.p.locator('.mode-button[data-mode=redts]').click();await t.p.locator('#redtsTableWrap table').waitFor();
  }
  assert.deepEqual(await snapshot(tabs[1].p,'#redtsTableWrap'),await snapshot(tabs[0].p,'#redtsTableWrap'),'estilos RED '+width);
  console.log('Estilos calculados y valores idénticos: 15 hojas y RED, '+width);
  for(const t of tabs)await t.c.close();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
