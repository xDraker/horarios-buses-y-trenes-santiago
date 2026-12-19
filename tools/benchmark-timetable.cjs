const fs=require('node:fs');
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const path=require('node:path');
const gtfs=JSON.parse(fs.readFileSync(path.join(__dirname,'../gtfs-data.json'),'utf8'));
function load(file){
  const src=fs.readFileSync(file,'utf8');
  function part(from,to){
    const a=src.indexOf(from),b=src.indexOf(to,a);
    assert.ok(a>=0&&b>a);
    return src.slice(a,b);
  }
  return new Function('gtfs',`
    let checked=true;
    const $=()=>({checked});
    let timetableCache=new Map(),efeFeed=null;
    const stationByKey=new Map(gtfs.stations.map(s=>[s.key,s]));
    ${part('const norm=', 'const ROUTE_FALLBACK')}
    ${part('function activeServices','function updateDailyExpressVisibility')}
    ${part('function buildIndex','function displayStationName')}
    ${part('function stationName','function stationHasRoute')}
    return (date,express,include=true)=>{checked=include;timetableCache.clear();return buildIndex(date,express);};
  `)(gtfs);
}
const original=load(process.argv[2]);
const candidate=load(process.argv[3]??path.join(__dirname,'../app.js'));
const dates=['2026-12-15','2026-12-19','2026-12-20','2026-12-25'];
for(const date of dates) for(const [filter,include] of [[false,true],[true,true],[true,false]]){
  assert.deepEqual(candidate(date,filter,include),original(date,filter,include),date+' filter='+filter+' express='+include);
}
const runs=[[],[]], time=(fn)=>{const start=performance.now();for(const d of dates) fn(d,true);return performance.now()-start;};
for(let i=0;i<30;i++){
  const order=i%2?[1,0]:[0,1];
  for(const n of order){const ms=time([original,candidate][n]);if(i>=10)runs[n].push(ms);}
}
console.log('Identical index output: 12 date/filter cases.');
for(const [i,name] of ['baseline','candidate'].entries()){
  const x=runs[i].sort((a,b)=>a-b);
  console.log(name+': p50 '+((x[9]+x[10])/2).toFixed(2)+' ms, p90 '+x[17].toFixed(2)+' ms per four cold indexes');
}
