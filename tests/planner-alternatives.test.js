const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const date='2026-12-21';
function extract(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  return source.slice(start,source.indexOf('\n}',start)+2);
}
function load(gtfs){
  gtfs.routeMap=Object.fromEntries(gtfs.routes.map(r=>[r.id,r]));
  const stationByKey=new Map(gtfs.stations.map(s=>[s.key,s]));
  const names=['activeServices','metroChristmasRule','isMetroRoute','buildIndex','displayStationName','resolveStation','stationName','routeMeta','findJourneys','journeySignature','findLatestFewerTransfers','findLatestJourneys'];
  const globals=source.slice(source.indexOf('const norm='),source.indexOf('const {formatTime'));
  return new Function('gtfs','stationByKey','timetableCache','$',globals+'\n'+names.map(extract).join('\n')+'\nreturn {'+names.join(',')+'};')(gtfs,stationByKey,new Map(),()=>({checked:true}));
}
function assertJourney(gtfs,j,origin,target,minTransfer){
  const visited=new Set();
  let previous=null;
  for(const l of j.legs){
    const t=gtfs.trips[l.tripIndex],seq=t[4];
    const start=seq.findIndex(r=>gtfs.stops[r[0]][1]===l.fromKey&&r[2]===l.departure&&r[3]===1);
    const end=seq.findIndex((r,i)=>i>start&&gtfs.stops[r[0]][1]===l.toKey&&r[1]===l.arrival&&r[4]===1);
    assert.ok(start>=0&&end>start,'boarding and alighting must exist in GTFS');
    if(previous){
      assert.equal(l.fromKey,previous.toKey);
      assert.ok(l.departure-previous.arrival>=minTransfer*60);
    }else assert.equal(l.fromKey,origin);
    for(let i=start+(previous?1:0);i<=end;i++){
      const key=gtfs.stops[seq[i][0]][1];
      assert.ok(!visited.has(key),'no repeated station: '+key);
      visited.add(key);
    }
    previous=l;
  }
  assert.equal(previous.toKey,target);
}
const gtfs=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','planner-alternatives-v171.json'),'utf8'));
const api=load(gtfs);
const journeys=api.findLatestJourneys('Parque Bustamante','Protectora de la Infancia',date,2).journeys;
assert.equal(journeys.length,2);
assert.deepEqual(journeys.map(j=>[j.legs[0].departure,j.time,j.transfers]),[[81843,84848,2],[81312,83408,1]]);
assert.deepEqual(journeys[1].legs.map(l=>[l.routeId,l.fromKey,l.toKey]),[['L5','PB','VVA-VV'],['L4','VVA-VV','PIN']]);
assert.equal(journeys[0].criterion,'Última salida disponible');
assert.equal(journeys[1].criterion,'Menos transbordos');
for(const j of journeys)assertJourney(gtfs,j,'PB','PIN',2);
assert.equal(new Set(journeys.map(api.journeySignature)).size,journeys.length);
assert.equal(api.findLatestFewerTransfers(api.buildIndex(date),'PB','PIN',2,0),null);
// At 7 minutes the one-transfer alternative at Vicente Valdés is infeasible.
assert.equal(api.findLatestFewerTransfers(api.buildIndex(date),'PB','PIN',7,1),null);
assert.equal(api.findLatestJourneys('Parque Bustamante','Protectora de la Infancia','2027-01-01',2).journeys.length,0);

// Synthetic schedules (not passenger times): reverse through A is not a valid shortcut.
const stations=['A','B','C','D','E'];
const synthetic={feedStart:'2026-12-01',feedEnd:'2026-12-31',calendar:gtfs.calendar,exceptions:[],routes:['L1','L2','L3','L4'].map(id=>({id,name:id,color:'#000000'})),stations:stations.map(key=>({key,name:key,routes:['L1','L2','L3','L4']})),stops:stations.map(key=>[key,key,key]),trips:[]};
const row=(station,time,pickup=1,dropoff=1)=>[stations.indexOf(station),time,time,pickup,dropoff];
const trip=(route,rows)=>[route,'LJ',rows.at(-1)[0].toString(),0,rows,0,0,0];
synthetic.trips.push(
 trip('L1',[row('A',1000),row('B',1100)]),
 trip('L2',[row('B',1220),row('A',1280),row('D',1400)]),
 trip('L3',[row('A',900),row('C',1000)]),
 trip('L4',[row('C',1120),row('D',1300)]),
 // A more recent direct train is not boardable at A.
 trip('L4',[row('A',1600,0),row('D',1900)])
);
const s=load(synthetic),idx=s.buildIndex(date);
assert.equal(s.findLatestFewerTransfers(idx,'A','D',2,1).legs[0].departure,1280,'A is boardable later on L2 directly');
assert.equal(s.findLatestFewerTransfers(idx,'A','D',2,1).transfers,0);
// Make the looped intermediate stop non-boardable but still traversed.
synthetic.trips[1][4][1][3]=0;
const s2=load(synthetic),alternative=s2.findLatestFewerTransfers(s2.buildIndex(date),'A','D',2,1);
assert.equal(alternative.legs[0].departure,900);
assertJourney(synthetic,alternative,'A','D',2);
console.log('Planner: real V171 last departure and fewer transfers; margin, calendar, no loops or duplicate paths.');
