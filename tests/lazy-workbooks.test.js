const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const section=source.slice(source.indexOf('function setMode('),source.indexOf('function initializeQueryDates('));
let downloads=0;
const mode=new Function('$','document','setCurrentPlannerTime','ensureBusData','ensureMetroWorkbook','ensureRedWorkbook','ensureRailGtfs','pendingBusArrival',section+'; return setMode;')(
()=>({hidden:false,value:'bus'}),{querySelectorAll:()=>[]},()=>{},()=>{},()=>{downloads+=1;},()=>{downloads+=1;},()=>{},null
);
assert.equal(downloads,0);
mode('arrivals'); mode('planner'); assert.equal(downloads,0);
mode('sheets'); mode('redts'); assert.equal(downloads,2);
assert.match(source,/if\(metroWorkbookRequest\)return metroWorkbookRequest/);
assert.match(source,/if\(redWorkbookRequest\)return redWorkbookRequest/);

async function redFailureAndRetry(){
  const start=source.indexOf('function ensureRedWorkbook('),end=source.indexOf("select.addEventListener('change'",start);
  assert.ok(start>=0&&end>start);
  const element=()=>({children:[],textContent:'',append(...c){this.children.push(...c);},replaceChildren(...c){this.children=c;},addEventListener(_,fn){this.click=fn;}});
  const wrap=element();
  let attempts=0,rendered=0;
  const attempt=new Function('$','document','loadRedts','renderRedts','console','ensureSpecialPoData','configureRedtsSpecialDates',
    'let redWorkbookRequest,redts;const pendingAutoRefreshState=null;'+source.slice(start,end)+';return ensureRedWorkbook;')(
      ()=>wrap,{createElement:element},()=>{attempts++;return attempts===1?Promise.reject(Error('503')):Promise.resolve({rows:[]});},
      ()=>{rendered++;wrap.replaceChildren();},{warn(){}},()=>Promise.resolve(null),()=>{});
  const first=attempt();
  assert.equal(first,attempt());
  await first;
  const [notice]=wrap.children;
  assert.equal(notice.children[0].textContent,'No se pudo cargar la tabla RED');
  assert.equal(notice.children[1].textContent,'Reintentar');
  notice.children[1].click();
  await attempt();
  assert.equal(attempts,2);
  assert.equal(rendered,1);
}
redFailureAndRetry().catch(error=>{console.error(error);process.exitCode=1;});
