const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const marker=require('../po-official-source.json');
const {selectMode}=require('./helpers/navigation.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
   const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Santiago'});
   await page.goto('http://127.0.0.1:4173/');
   await page.waitForFunction(()=>Boolean(poSpecialData));
   await page.waitForFunction(day=>document.querySelector('#poFeedCoverage').textContent.includes(day),marker.downloadedAt.slice(0,10).split('-').reverse().join('/'));
   await selectMode(page,'po');
   await page.locator('#poRoute').fill('F05');
   await page.locator('#poDate').fill('2026-12-29');
   await page.locator('#poSearch').click();
   await page.locator('#poResults').getByText(/Código TS: 295/).waitFor({timeout:30000});
   assert.match(await page.locator('#poResults').innerText(),/TS anterior: 925/);
   assert.equal(await page.locator('#poResults').getByText(/Código TS: 925/).count(),0);
   await page.locator('#poDate').fill('2027-01-09');
   await page.locator('#poResults').getByText(/Código TS: 925/).waitFor({timeout:30000});
   assert.equal(await page.locator('#poResults').getByText(/Código TS: 295/).count(),0);
   await selectMode(page,'redts');
   await page.locator('#redtsTableWrap table').waitFor({timeout:30000});
   await page.locator('#redtsSpecialDate').selectOption('2026-12-29');
   assert.match(await page.locator('#redtsSourceDetails').innerText(),/Anexo 1 de PO especial/);
   await page.locator('#redtsSpecialDate').selectOption('');
   assert.match(await page.locator('#redtsSourceDetails').innerText(),/tabla Excel de RED Movilidad/);
   console.log('Navegador: F05 925→295→925 y documentos especiales, fecha de descarga.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
