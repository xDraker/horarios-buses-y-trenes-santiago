const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const origin='https://horariosbustrenmetrostgo.runs-on.dev', M='/data.json', R='/redts-data.json.gz.b64', tests=[];
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{
const browser=await chromium.launch();
try{
for(const width of [1280,390]){
const c=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
try{
const p=await c.newPage(),hits={[M]:0,[R]:0};
await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname in hits)hits[u.pathname]++;return r.continue();});
const app=p.waitForResponse(r=>new URL(r.url()).origin===origin&&new URL(r.url()).pathname==='/app.js',{timeout:25000});
const home=await p.goto(origin+'/',{waitUntil:'load',timeout:25000});assert.equal(home.status(),200);
const resource=await app;assert.equal(resource.status(),200);assert.equal(digest(await resource.body()),digest(fs.readFileSync('app.js')),'app.js deployed does not match tested candidate');
await p.waitForFunction(()=>document.querySelector('#gtfsSource')?.textContent.startsWith('GTFS '),null,{timeout:20000});
assert.deepEqual(hits,{[M]:0,[R]:0});
const wb=async (mode,sel)=>{await p.locator('.mode-button[data-mode="'+mode+'"]').click();const rows=p.locator(sel+' table tbody tr');await rows.first().waitFor({timeout:15000});return rows.count();};
const metro=await wb('sheets','#tableWrap');assert.deepEqual(hits,{[M]:1,[R]:0});
const red=await wb('redts','#redtsTableWrap');assert.deepEqual(hits,{[M]:1,[R]:1});
assert(metro>0&&red>0);assert.equal(await wb('sheets','#tableWrap'),metro);assert.equal(await wb('redts','#redtsTableWrap'),red);assert.deepEqual(hits,{[M]:1,[R]:1});
tests.push({test:'Producción Chromium '+width+' px',status:'pass',detail:'app.js exacto, GTFS cargado; 0 libros al inicio y 1 descarga por panel sin repetir; '+metro+' filas Metro y '+red+' RED.'});
}catch(e){tests.push({test:'Producción Chromium '+width+' px',status:'fail',detail:e.message});}
finally{await c.close();}
}
}finally{await browser.close();}
console.log(JSON.stringify(tests));
})().catch(e=>{console.error(e);process.exitCode=1;});