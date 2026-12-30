const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const date='2026-12-21';
function extract(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  return source.slice(start,source.indexOf('\n}',start)+2);
}
function load(gtfs,efeFeed=null){
  gtfs.routeMap=Object.fromEntries(gtfs.routes.map(r=>[r.id,r]));
  const stationByKey=new Map(gtfs.stations.map(s=>[s.key,s]));
  const names=['activeServices','metroChristmasRule','isMetroRoute','buildIndex','displayStationName','resolveStation','stationName','routeMeta','findJourneys','journeySignature','findLatestFewerTransfers','findLatestJourneys','findMetroTransferAlternatives','expressAvailable','plannerExpressColor','findExpressTransferAlternatives','findTrenNosInterchangeAlternatives','findJourneysByLine','adaptL5Express','efeName','integrateEfe','efeRoute'];
  const globals=source.slice(source.indexOf('const norm='),source.indexOf('const {formatTime'));
  const efeStations=source.match(/const efeStations=\[[^\n]+/)[0];
  return new Function('gtfs','stationByKey','timetableCache','$','efeFeed','parseTime',globals+'\n'+efeStations+'\n'+names.map(extract).join('\n')+'\nreturn {'+names.join(',')+'};')(gtfs,stationByKey,new Map(),()=>({checked:true}),efeFeed,s=>{const [h,m]=s.split(':').map(Number);return h*3600+m*60;});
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

// Exact V171 GTFS extracted from the Christmas deployment, with all Metro
// trips F/D/V overlapping 14:30–17:00. Both distinct transfer paths reach PIN
// on the same train. The underlying service IDs and times are not estimates.
const transferFeed=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures','planner-transfer-alternatives-v171.json.gz'))));
const transferApi=load(transferFeed),christmas='2026-12-25',query=14*3600+53*60;
const regular=transferApi.findJourneysByLine('Inés de Suárez','Protectora de la Infancia',christmas,query,3).journeys;
assert.equal(regular.length,3);
const byPath=new Map(regular.map(j=>[j.legs.map(l=>l.routeId).join('>'),j]));
const viaL3=byPath.get('L6>L3>L4'),viaL5=byPath.get('L6>L5>L4');
assert.ok(viaL3&&viaL5,'same initial/final line with different interchanges');
assert.deepEqual(viaL3.legs.map(l=>[l.routeId,l.fromKey,l.toKey,l.departure,l.arrival]),[['L6','ISU','NUN-NUO',53862,54010],['L3','NUN-NUO','PEG-PZE',54413,54727],['L4','PEG-PZE','PIN',54921,56465]]);
assert.deepEqual(viaL5.legs.map(l=>[l.routeId,l.fromKey,l.toKey,l.departure,l.arrival]),[['L6','ISU','NU-NUB',53862,54265],['L5','NU-NUB','VVA-VV',54583,55326],['L4','VVA-VV','PIN',55770,56465]]);
assert.equal(viaL3.time,viaL5.time);
assert.equal(viaL3.transfers,2);assert.equal(viaL5.transfers,2);
for(const j of regular){assertJourney(transferFeed,j,'ISU','PIN',3);assert.ok(j.legs.every(l=>transferFeed.trips[l.tripIndex][1]!=='V'));}
assert.equal(new Set(regular.map(transferApi.journeySignature)).size,regular.length);
const reverse=transferApi.findJourneysByLine('Protectora de la Infancia','Inés de Suárez',christmas,query,3).journeys;
assert.ok(reverse.some(j=>j.legs.map(l=>l.routeId).join('>')==='L4>L5>L6'));
assert.ok(reverse.some(j=>j.legs.map(l=>l.routeId).join('>')==='L4>L3>L6'));
for(const j of reverse)assertJourney(transferFeed,j,'PIN','ISU',3);
const constrained=transferApi.findJourneysByLine('Inés de Suárez','Protectora de la Infancia',christmas,query,8).journeys;
assert.ok(constrained.length>0);
assert.ok(constrained.every(j=>j.time>viaL3.time));
for(const j of constrained)assertJourney(transferFeed,j,'ISU','PIN',8);
assert.equal(transferApi.findJourneysByLine('Inés de Suárez','Protectora de la Infancia','2027-01-01',query,3).journeys.length,0);
assert.equal(transferApi.findJourneysByLine('Inés de Suárez','Protectora de la Infancia',christmas,86399,3).journeys.length,0);
console.log('Planner: Christmas ordinary-time alternatives L6>L3>L4 and L6>L5>L4 arrive at 15:41:05; reverse, margin, coverage, no loops.');

// Passenger-facing itinerary modes are independent of the data provider.
const modeLabel=new Function('isMetroRoute',extract('plannerTransportLabel')+';return plannerTransportLabel;')(id=>/^L[1-6]A?$/.test(id));
const metro={routeId:'L6',source:'GTFS'},metro2={routeId:'L4A',source:'GTFS'},nos={routeId:'MTN',source:'GTFS'},rancagua={routeId:'MTR',source:'EFE'},fallback={routeId:'MTR',source:'GTFS (respaldo)'},sf={routeId:'EFE-SF',source:'EFE'};
assert.equal(modeLabel([metro,metro2]),'Metro');
for(const train of [nos,rancagua,fallback,sf]){
 assert.equal(modeLabel([train]),'Tren');
 assert.equal(modeLabel([metro,train]),'Metro + tren');
}
console.log('Planner display: transport classification independent of source.');

// Validate against the actual V173 feed, after the existing L5 stop-local adjustment.
const current=JSON.parse(fs.readFileSync(path.join(__dirname,'..','gtfs-data.json'),'utf8'));
if(current.version==='V173.20261226'){
 const expressApi=load(current);expressApi.adaptL5Express(current);
 const weekday='2026-12-28',start=7*3600,margin=5;
 const result=expressApi.findJourneysByLine('Inés de Suárez','Vicente Valdés',weekday,start,margin).journeys;
 const pairs=[['L6>L5','L5','NU-NUB','VVA-VV'],['L6>L3>L4','L4','PEG-PZE','VVA-VV']];
 for(const [sequence,line,from,to] of pairs){
   const matches=result.filter(j=>j.legs.map(l=>l.routeId).join('>')===sequence&&j.legs.some(l=>l.routeId===line&&l.fromKey===from&&l.toKey===to));
   const colors=new Set(matches.map(j=>j.legs.find(l=>l.routeId===line).direction.match(/Ruta (Roja|Verde)/)?.[1]));
   assert.deepEqual(colors,new Set(['Roja','Verde']),sequence);
   for(const j of matches)assertJourney(current,j,'ISU','VVA-VV',margin);
 }
 assert.equal(new Set(result.map(expressApi.journeySignature)).size,result.length);
 const viaNuble=result.filter(j=>j.legs.map(l=>l.routeId).join('>')==='L6>L5');
 assert.deepEqual(viaNuble.map(j=>[j.legs[1].departure,j.legs[1].arrival]).sort((a,b)=>a[0]-b[0]),[[26148,26876],[26336,27036]]);
 for(const [destination,forbidden] of [['Pedrero','Verde'],['Mirador','Roja']]){
  const routes=expressApi.findJourneysByLine('Baquedano',destination,weekday,start,margin).journeys;
  assert.ok(routes.length>0);assert.ok(routes.every(j=>j.legs.every(l=>!l.express||l.routeId!=='L5'||!l.direction.includes('Ruta '+forbidden))));
 }
 const sunday=expressApi.findJourneysByLine('Inés de Suárez','Vicente Valdés','2026-12-27',start,margin).journeys;
 assert.ok(sunday.length>0&&sunday.every(j=>j.legs.every(l=>!l.express)));
 const midday=expressApi.findJourneysByLine('Inés de Suárez','Vicente Valdés',weekday,12*3600,margin).journeys;
 assert.ok(midday.length>0&&midday.every(j=>j.legs.every(l=>!l.express)));
 console.log('V173 express: both colors via Ñuble and Plaza Egaña, exact times, pickup/dropoff and margins; no incompatible colors or off-peak alternatives.');
}

const efeToday=JSON.parse(fs.readFileSync(path.join(__dirname,'..','efe-trips.json'),'utf8'));
if(current.version==='V173.20261226'&&efeToday.date==='2026-12-28'){
 const real=JSON.parse(fs.readFileSync(path.join(__dirname,'..','gtfs-data.json'),'utf8'));
 const railApi=load(real,efeToday);railApi.adaptL5Express(real);railApi.integrateEfe();
 const date=efeToday.date,start=7*3600,margin=5;
 const mixed=railApi.findJourneysByLine('Inés de Suárez','Rancagua',date,start,margin).journeys;
 const viaNos=mixed.filter(j=>j.legs.map(l=>l.routeId).join('>')==='L6>MTN>MTR');
 assert.equal(viaNos.length,2);
 const terminal=Object.fromEntries(viaNos.map(j=>[j.legs[1].to,j]));
 assert.deepEqual(Object.keys(terminal).sort(),['Estación Central','San Bernardo']);
 for(const j of viaNos){
   assert.equal(j.legs[0].to,'Lo Valledor');assert.equal(j.legs[1].approximate,true);assert.equal(j.legs[2].source,'EFE');
   assertJourney(real,j,'ISU','EFE:estacionrancagua',margin);
   assert.equal(j.time,8*3600+55*60);
 }
 assert.equal(terminal['Estación Central'].legs[2].departure,7*3600+45*60);
 assert.equal(terminal['San Bernardo'].legs[2].departure,7*3600+59*60);
 assert.ok(mixed.some(j=>j.legs.map(l=>l.routeId).join('>')==='L6>L1>MTR'));
 assert.equal(new Set(mixed.map(railApi.journeySignature)).size,mixed.length);
 const sf=railApi.findJourneysByLine('Inés de Suárez','San Fernando',date,start,margin).journeys.filter(j=>j.legs.map(l=>l.routeId).join('>')==='L6>MTN>EFE-SF');
 assert.deepEqual(new Set(sf.map(j=>j.legs[1].to)),new Set(['Estación Central','San Bernardo']));
 for(const j of sf)assertJourney(real,j,'ISU','efe:San Fernando',margin);
 const reverse=railApi.findJourneysByLine('Rancagua','Inés de Suárez',date,start,margin).journeys.filter(j=>j.legs.map(l=>l.routeId).join('>').match(/^(?:MTR|EFE-SF)>MTN>L6$/));
 assert.ok(reverse.some(j=>j.legs[0].to==='San Bernardo'));assert.ok(reverse.some(j=>j.legs[0].to==='Estación Central'));
 for(const j of reverse)assertJourney(real,j,'EFE:estacionrancagua','ISU',margin);
 const sanBernardo=railApi.findJourneysByLine('Inés de Suárez','San Bernardo',date,start,margin).journeys;
 assert.ok(sanBernardo.some(j=>j.legs.map(l=>l.routeId).join('>')==='L6>MTN'));
 const fallback=railApi.findJourneysByLine('Inés de Suárez','Rancagua','2026-12-29',start,margin).journeys.filter(j=>j.legs.map(l=>l.routeId).join('>')==='L6>MTN>MTR');
 assert.deepEqual(new Set(fallback.map(j=>j.legs[1].to)),new Set(['Estación Central','San Bernardo']));
 for(const j of fallback){assert.equal(j.legs.at(-1).source,'GTFS (respaldo)');assertJourney(real,j,'ISU','EFE:estacionrancagua',margin);}
 assert.equal(railApi.findTrenNosInterchangeAlternatives(railApi.buildIndex('2026-12-29'),railApi.resolveStation('Inés de Suárez'),railApi.resolveStation('San Fernando'),'2026-12-29',start,margin,[]).length,0);
 console.log('V173 + EFE: both Lo Valledor connections to Rancagua and San Fernando, reverse, direct San Bernardo, date-specific fallback.');
}
