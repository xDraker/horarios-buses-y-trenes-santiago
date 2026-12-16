const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const section=source.slice(source.indexOf('function setMode('),source.indexOf('function setDateLimits('));
let downloads=0;
const mode=new Function('$','document','setCurrentPlannerTime','ensureBusData','ensureMetroWorkbook','ensureRedWorkbook','cancelPendingBusArrival',section+'; return setMode;')(
()=>({hidden:false}),{querySelectorAll:()=>[]},()=>{},()=>{},()=>{downloads+=1;},()=>{downloads+=1;},()=>{}
);
assert.equal(downloads,0);
mode('arrivals'); mode('planner'); assert.equal(downloads,0);
mode('sheets'); mode('redts'); assert.equal(downloads,2);
assert.match(source,/if\(metroWorkbookRequest\)return metroWorkbookRequest/);
assert.match(source,/if\(redWorkbookRequest\)return redWorkbookRequest/);
