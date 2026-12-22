const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const fields=Object.fromEntries(['plannerDate','lastDate','busDate','dailyDate'].map(id=>[id,{value:''}]));
const gtfs={feedStart:'2026-11-14',feedEnd:'2026-12-31'};
const setLimits=new Function('$','dateISO','gtfs','efeFeed',section('function setDateLimits(){','// La fecha de vigencia')+';return setDateLimits;')(id=>fields[id],()=> '2026-12-22',gtfs,{date:'2027-01-01'});
fields.plannerDate.value='2026-12-25';fields.busDate.value='2026-12-24';fields.lastDate.value='2026-10-01';fields.dailyDate.value='2027-01-01';
setLimits();
assert.deepEqual(Object.values(fields).map(e=>e.value),['2026-12-25','2026-11-14','2026-12-24','2027-01-01']);
fields.busDate.value='2027-01-01';fields.lastDate.value='';setLimits();
assert.equal(fields.busDate.value,'2026-12-31');assert.equal(fields.lastDate.value,'2026-12-22');
const run=(opts={})=>{
  let heavy=0,marker=0,warm=0;
  const nav={onLine:opts.online!==false,standalone:opts.apple===true};
  const window={navigator:nav,matchMedia:()=>({matches:opts.standalone===true}),addEventListener(){}};
  new Function('$','navigator','window','document','pendingAutoRefreshState','ensureRailGtfs','setTimeout','fetch','showGtfsCoverage',section('let railGtfsRequest=null','function ensureRailGtfs(){')+';initRailStartup();')(
    ()=>({value:opts.mode||'bus'}),nav,window,{readyState:'complete'},opts.restore?{}:null,()=>heavy++,()=>warm++,()=>{marker++;return Promise.resolve({ok:false})},()=>{});
  return {heavy,marker,warm};
};
assert.deepEqual(run(),{heavy:0,marker:1,warm:1});
for(const opts of [{apple:true},{standalone:true},{online:false},{restore:true},{mode:'metro'}])assert.deepEqual(run(opts),{heavy:1,marker:0,warm:0},JSON.stringify(opts));
console.log('GTFS startup: selected dates kept, bounds enforced, separate bus date, eager Apple/PWA/offline/restore path OK');
