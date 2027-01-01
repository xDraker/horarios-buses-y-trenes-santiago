// Pruebas de regresión de funciones de horarios, sin modificar la aplicación.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('./transit-clock.test.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function extract(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, 'No se encontró el bloque: ' + start);
  return source.slice(from, to);
}

const code = [
  extract('const {formatTime', 'function activeServices'),
  extract('function activeServices', 'function dateLabel'),
  extract('function stationHasRoute', 'function routeMeta'),
  extract('function arrivalRouteMatches', 'function arrivalOptions'),
  extract('// Salidas programadas desde', 'async function renderTrainArrivals')
].join('\n');

const weekdays = {
  sunday: '1', monday: '1', tuesday: '1', wednesday: '1',
  thursday: '1', friday: '1', saturday: '1'
};
const gtfs = {
  calendar: [{
    service_id: 'S1',
    start_date: '20260101',
    end_date: '20261231',
    ...weekdays
  }],
  exceptions: [{ service_id: 'S1', date: '20261225', exception_type: '2' }],
  stops: [['stop-1', 'EST1','Nos'],['stop-2','EST2','Alameda']],
  trips: [
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 85800, 1, 1], [1, 86400, 86400, 1, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 87600, 1, 1], [1, 88200, 88200, 1, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 21600, 1, 1], [1, 22200, 22200, 1, 1]]],
    ['MTN', 'S1', 'Nos', 0, [[0, 0, 22000, 1, 1], [1, 22600, 22600, 1, 1]]],
    ['MTR', 'S1', 'Rancagua', 0, [[0, 0, 23000, 1, 1], [1, 23600, 23600, 1, 1]]]
  ]
};

const api = new Function('gtfs', code +
  ';return {santiagoNow,shiftDate,activeServices,upcomingDepartures,dailyDepartures,dailyStationLines,stationHasRoute};'
)(gtfs);

// Hora de Santiago en verano (UTC-3) e invierno (UTC-4).
assert.deepEqual(
  api.santiagoNow(new Date('2026-12-02T03:30:00Z')),
  { date: '2026-12-02', seconds: 1800 }
);
assert.deepEqual(
  api.santiagoNow(new Date('2026-07-02T03:30:00Z')),
  { date: '2026-07-01', seconds: 84600 }
);

// Cambios de mes y año.
assert.equal(api.shiftDate('2026-03-01', -1), '2026-02-28');
assert.equal(api.shiftDate('2026-01-01', -1), '2025-12-31');

// Calendario semanal y excepción de servicio.
assert.ok(api.activeServices('2026-12-02').has('S1'));
assert.ok(!api.activeServices('2026-12-25').has('S1'));

// Los horarios GTFS superiores a 24:00 continúan después de medianoche.
const afterMidnight = api.upcomingDepartures(
  'EST1', 'metro', '2026-12-03', 600, 10
).map(row => row.departure);
assert.equal(afterMidnight[0], 1200);
assert.ok(afterMidnight.includes(21600));
assert.ok(!afterMidnight.includes(-600));

// Respeta el límite solicitado de resultados.
assert.equal(
  api.upcomingDepartures('EST1', 'metro', '2026-12-02', 0, 2).length,
  2
);

// La detección de rutas no falla con estaciones nulas.
const metro = { key: 'X', routes: ['L1', 'L5'] };
const nos = { key: 'Y', routes: ['MTN'] };
assert.ok(api.stationHasRoute(metro, 'L1'));
assert.ok(!api.stationHasRoute(metro, 'MTN'));
assert.ok(api.stationHasRoute(nos, 'MTN'));
assert.ok(!api.stationHasRoute(null, 'L1'));

for(const [mode,route] of [['metro','L1'],['tren','MTN'],['rancagua','MTR']]){
  const rows=api.upcomingDepartures('EST1',mode,'2026-12-02',0,10);
  assert.ok(rows.length>0);
  assert.ok(rows.every(row=>row.trip[0]===route));
}
// Un tren que termina en la estación no es una salida, aunque permita subir.
for(const [mode,route] of [['metro','L1'],['tren','MTN'],['rancagua','MTR']]){
  assert.equal(api.upcomingDepartures('EST2',mode,'2026-12-02',0,10).length,0);
  gtfs.trips.push([route,'S1','Nos',1,[[1,24000,24000,1,1],[0,24600,24600,1,1]]]);
  const rows=api.upcomingDepartures('EST2',mode,'2026-12-02',0,10);
  assert.ok(rows.length>0);
  assert.ok(rows.every(row=>row.direction==='Nos'));
}
// Día civil completo: incluye madrugada del servicio anterior, excluye mañana.
assert.deepEqual(api.dailyDepartures('EST1','metro','2026-12-02').map(r=>r.departure),[1200,21600,85800]);
assert.equal(api.dailyDepartures('EST1','metro','2026-12-25').length,1);
assert.equal(api.dailyDepartures('EST1','tren','2026-12-02').length,1);
assert.equal(api.dailyDepartures('EST1','rancagua','2026-12-02').length,1);
assert.deepEqual(api.dailyStationLines({routes:['L6','L1','MTN','L1']},'metro'),['L1','L6']);
assert.deepEqual(api.dailyStationLines({routes:['L6','MTN','MTR']},'tren'),['MTN']);
assert.deepEqual(api.dailyStationLines({routes:['L6','MTN','MTR']},'rancagua'),['MTR']);
console.log('app-logic: OK');

// Verificar los datos publicados de Rancagua, no solo los ejemplos sintéticos.
const published=JSON.parse(fs.readFileSync(path.join(__dirname,'..','gtfs-data.json'),'utf8'));
if(published.routes.some(r=>r.id==='MTR')){
  const real=new Function('gtfs',code+';return {upcomingDepartures};')(published);
  const station=published.stations.find(s=>s.routes.includes('MTR')&&s.key==='EL');
  assert.ok(station);
  const rows=real.upcomingDepartures(station.key,'rancagua',published.feedStart,0,100);
  assert.ok(rows.length>0,'Estación Central debe tener salidas de Rancagua');
  assert.ok(rows.every(r=>r.trip[0]==='MTR'));
}

// EFE: índice compartido, fecha exacta, terminales y planificación con el feed publicado.
const efePath=path.join(__dirname,'..','efe-trips.json');
if(fs.existsSync(efePath)){
  const efe=JSON.parse(fs.readFileSync(efePath,'utf8'));
  const fixture=JSON.parse(JSON.stringify(published));
  fixture.routeMap=Object.fromEntries(fixture.routes.map(r=>[r.id,r]));
  const integrationCode=[
    extract('const esc=', 'function dateLabel'),
    extract('function buildIndex', 'function distanceMeters'),
    extract('function stationName', 'function renderJourneys'),
    extract('function journeySignature', 'function runPlanner'),
    extract('let efeFeed=null;', 'async function loadEfe')
  ].join('\n');
  const api2=new Function('gtfs','feed',
    'let stationByKey=new Map(gtfs.stations.map(s=>[s.key,s])),timetableCache=new Map();const $=()=>({checked:true});'+integrationCode+
    ';if(!validEfe(feed))throw Error("Invalid EFE fixture");efeFeed=feed;integrateEfe();return {buildIndex,resolveStation,findJourneys,findLatestJourneys,efeRoute,parseTime};'
  )(fixture,efe);
  const index=api2.buildIndex(efe.date,true);
  const central=api2.resolveStation('Estación Central');
  const sf=api2.resolveStation('San Fernando');
  assert.ok(central&&sf);
  assert.ok(index.byStation.get(central.key).every(o=>{const t=fixture.trips[o.tripIndex];return t[0]!=='MTR'||t[1]==='EFE-DATED';}));
  for(const name of new Set(efe.trips.flatMap(t=>t.stops.map(s=>s.station)))){
    const station=api2.resolveStation(name);
    assert.ok(station,name);
    const expected=new Map();
    for(const t of efe.trips){const s=t.stops.find(s=>s.station===name);if(!s?.departure)continue;const key=api2.efeRoute(t)+'|'+t.destination;const times=expected.get(key)||[];times.push(api2.parseTime(s.departure));expected.set(key,times);}
    for(const [key,times] of expected){for(const [map,fn] of [[index.firstByStation,Math.min],[index.lastByStation,Math.max]]){const row=[...map.get(station.key).values()].find(r=>r.routeId+'|'+r.direction===key);assert.ok(row,key);assert.equal(row.departure,fn(...times));assert.equal(fixture.trips[row.tripIndex][1],'EFE-DATED');}}
  }
  const otherDate=api.shiftDate(efe.date,1);
  const fallback=api2.buildIndex(otherDate);
  assert.ok([...fallback.byStation.values()].flat().every(o=>fixture.trips[o.tripIndex][1]!=='EFE-DATED'));
  const direct=api2.findJourneys('Estación Central','San Fernando',efe.date,0,5);
  assert.ok(direct.journeys.some(j=>j.legs.some(l=>l.source==='EFE'&&l.routeId==='EFE-SF')));
  const latest=api2.findLatestJourneys('San Fernando','Estación Central',efe.date,5);
  assert.ok(latest.journeys.length>0);
  assert.equal(latest.journeys[0].legs[0].departure,Math.max(...efe.trips.filter(t=>t.origin==='San Fernando').map(t=>api2.parseTime(t.stops[0].departure))));
  console.log('EFE first/last and planner: OK');
}

// Los nombres visibles se acortan sin cambiar los identificadores de estación.
const nameCode=extract('function displayStationName','function distanceMeters');
const nameApi=new Function('gtfs','norm',nameCode+';return {displayStationName,resolveStation};')({stations:[{key:'EL',name:'Estación Central'},{key:'EFE:estacionnos',name:'Nos'},{key:'EFE:estacionrancagua',name:'Rancagua'}]},s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''));
assert.equal(nameApi.displayStationName('Estación Central'),'Estación Central');
assert.equal(nameApi.displayStationName('Estación Nos'),'Nos');
assert.equal(nameApi.resolveStation('Estación Nos').key,'EFE:estacionnos');
assert.equal(nameApi.resolveStation('Nos').key,'EFE:estacionnos');
assert.equal(nameApi.resolveStation('Alameda').key,'EL');

// Modo Todos: intercambio Metro/tren o Nos/tren regional.
const allCode=[extract('const esc=', 'function dateLabel'),extract('let efeFeed=null;', 'async function loadEfe'),extract('function isRailInterchange','function arrivalOptions'),extract('// Salidas programadas desde','function dailyOptions')].join('\n');
const allApi=new Function('gtfs','feed',allCode+';efeFeed=feed;return {isRailInterchange,panelRows,panelSource};')(published,fs.existsSync(efePath)?JSON.parse(fs.readFileSync(efePath,'utf8')):null);
const interchanges=published.stations.filter(allApi.isRailInterchange);
assert.deepEqual(interchanges.map(s=>s.key).sort(),['EFE:estacionsanbernardo','EL','LVA'].sort());
assert.ok(!allApi.isRailInterchange({routes:['L1','L2']}));
assert.ok(!allApi.isRailInterchange({routes:['MTR','EFE-SF']}));
assert.ok(allApi.isRailInterchange({routes:['MTN','MTR']}));
for(const s of interchanges){const rows=allApi.panelRows(s,'all',published.feedStart,0,Infinity);assert.ok(rows.some(r=>r.trip[0]==='MTN'));assert.ok(rows.some(r=>r.trip[0]!=='MTN'));assert.ok(rows.every((r,i)=>i===0||rows[i-1].departure<=r.departure));}
if(fs.existsSync(efePath)){
 const efe=JSON.parse(fs.readFileSync(efePath,'utf8'));
 for(const s of interchanges.filter(s=>s.routes.includes('MTR'))){const name=s.key==='EL'?'Estación Central':'San Bernardo';const rows=allApi.panelRows(s,'all',efe.date,0,Infinity);assert.equal(rows.filter(r=>r.trip[0]==='MTR'||r.trip[0]==='EFE-SF').length,efe.trips.filter(t=>t.stops.some(s=>s.station===name&&s.departure)).length);assert.ok(allApi.panelSource('all',efe.date,s).includes('EFE'));}
}
console.log('Arrivals all interchanges: OK');

const expressApi=new Function('gtfs',extract('function activeServices','function dateLabel')+';return {expressAvailable};')(published);
const syntheticExpress={feedStart:'2026-12-01',feedEnd:'2026-12-31',calendar:[{service_id:'LJ',start_date:'20261201',end_date:'20261231',monday:'1',tuesday:'1',wednesday:'1',thursday:'1',friday:'1',saturday:'0',sunday:'0'}],exceptions:[{service_id:'F',date:'20261208',exception_type:'1'},{service_id:'D',date:'20261225',exception_type:'1'}],trips:[['L2','LJ','',0,[],0,0,1]]};
const syntheticApi=new Function('gtfs',extract('function activeServices','function dateLabel')+';return {expressAvailable};')(syntheticExpress);
for(const [day,visible] of [['2026-12-07',true],['2026-12-08',false],['2026-12-09',true],['2026-12-12',false],['2026-12-13',false],['2026-12-25',false],['2027-01-01',false],['',false]])assert.equal(syntheticApi.expressAvailable(day),visible,day);
// Salidas del día: el mismo conjunto de intercambios y filtros de línea/sentido.
const dailyCode=allCode+'\n'+extract('function dailyOptions','async function renderTrainArrivals');
function dailyFixture(station,date){
  const fields=new Map();
  function option(label,value){this.label=label;this.value=value;}
  function element(){return {value:'',checked:true,hidden:false,children:[],replaceChildren(...options){this.children=options;this.value='';},add(o){this.children.push(o);},appendChild(o){this.children.push(o);}};}
  const $=id=>{if(!fields.has(id))fields.set(id,element());return fields.get(id);};
  $('dailyMode').value='all';$('dailyStation').value=station.name;$('dailyDate').value=date;
  // Esta prueba compara el día completo, incluso si feedStart coincide con hoy.
  $('dailyFromNow').checked=false;
  const doc={createElement:()=>({value:''})};
  const extra='function panelStation(value){return gtfs.stations.find(s=>s.name===value);}';
  const api=new Function('gtfs','feed','$','Option','document','dateLabel','routeMeta',dailyCode+extra+extract('function metroLineNumber','function routeMeta')+';efeFeed=feed;return {dailyOptions,renderDaily};')(published,fs.existsSync(efePath)?JSON.parse(fs.readFileSync(efePath,'utf8')):null,$,option,doc,String,id=>({name:id,color:'#000'}));
  api.dailyOptions();api.renderDaily();return {$,api};
}
for(const station of interchanges){
 const date=published.feedStart;const {$,api}=dailyFixture(station,date);
 assert.deepEqual($('dailyOptions').children.map(o=>o.value).sort(),interchanges.map(s=>s.name).sort());
 assert.equal(nameApi.resolveStation('ESTACION CENTRAL').key,'EL');
 assert.equal(nameApi.resolveStation('estación central').key,'EL');
 assert.equal($('dailyLineField').hidden,false);
  assert.equal($('dailyExpressFilter').hidden,true);
 const expected=allApi.panelRows(station,'all',date,0,Infinity).filter(r=>r.departure<86400);
 assert.ok(expected.length>10);
 assert.equal(($('dailyResults').innerHTML.match(/<tr>/g)||[]).length-1,expected.length);
 $('dailyLine').value='MTN';api.renderDaily();
 assert.equal(($('dailyResults').innerHTML.match(/<tr>/g)||[]).length-1,expected.filter(r=>r.trip[0]==='MTN').length);
 $('dailyLine').value='';$('dailyDirection').value='';$('dailyExpress').checked=false;api.renderDaily();
 assert.equal(($('dailyResults').innerHTML.match(/<tr>/g)||[]).length-1,expected.length);
  $('dailyMode').value='metro';api.dailyOptions();
  assert.equal($('dailyExpressFilter').hidden,!expressApi.expressAvailable(date));
  $('dailyMode').value='all';api.dailyOptions();
  assert.equal($('dailyExpressFilter').hidden,true);
}
// Date changes update visibility even before a station is entered.
const dateFixture=dailyFixture(interchanges[0],published.feedStart);
dateFixture.$('dailyMode').value='metro';
dateFixture.$('dailyStation').value='';
for(let day=published.feedStart,i=0;day<=published.feedEnd&&i<60;day=api.shiftDate(day,1),i++){
  dateFixture.$('dailyDate').value=day;
  dateFixture.api.renderDaily();
  assert.equal(dateFixture.$('dailyExpressFilter').hidden,!expressApi.expressAvailable(day),day);
}
console.log('Daily all interchanges and DLN express filter: OK');

// Próximas llegadas: los sentidos se derivan del día completo; filtrar antes del límite.
const directionsApi=new Function('panelMeta',extract('function arrivalDirectionKey','let arrivalDirectionContext')+';return {arrivalDirectionKey,arrivalDirections,filterArrivalRows};')(id=>({name:id}));
const fixtureRows=Array.from({length:15},(_,i)=>({trip:['L1'],departure:100+i,direction:'Los Dominicos'})).concat([{trip:['MTN'],departure:200,direction:'Nos'},{trip:['MTR'],departure:210,direction:'Nos'}]);
assert.equal(directionsApi.arrivalDirections(fixtureRows).length,3);
assert.equal(directionsApi.filterArrivalRows(fixtureRows,0,'').length,10);
const nosKey=directionsApi.arrivalDirectionKey(fixtureRows[15]);
assert.deepEqual(directionsApi.filterArrivalRows(fixtureRows,0,nosKey),[fixtureRows[15]]);
assert.deepEqual(directionsApi.filterArrivalRows(fixtureRows,201,nosKey),[]);
assert.equal(directionsApi.arrivalDirections(fixtureRows).some(([key])=>key===nosKey),true);
for(const station of interchanges){
  const rows=allApi.panelRows(station,'all',published.feedStart,0,Infinity);
  for(const [key] of directionsApi.arrivalDirections(rows)){
    assert.deepEqual(directionsApi.filterArrivalRows(rows,0,key),rows.filter(r=>directionsApi.arrivalDirectionKey(r)===key).slice(0,10));
  }
}
console.log('Arrival direction filters: OK');

 // Simulate desktop browsers without GPS, permission denial and fallback.
(async()=>{
  const request=new Function(extract('function requestBrowserPosition','async function useCurrentLocation')+';return requestBrowserPosition;')();
  const position={coords:{latitude:-33.45,longitude:-70.66,accuracy:100}};
  let calls=[];
  const success={getCurrentPosition(ok,fail,opts){calls.push(opts);ok(position);}};
  assert.equal(await request(success),position);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{enableHighAccuracy:true,timeout:4000,maximumAge:0});
  calls=[];
  const retry={getCurrentPosition(ok,fail,opts){calls.push(opts);if(calls.length===1)fail({code:3});else ok(position);}};
  assert.equal(await request(retry),position);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{enableHighAccuracy:false,timeout:6000,maximumAge:0});
  calls=[];
  await assert.rejects(request({getCurrentPosition(ok,fail,opts){calls.push(opts);fail({code:1});}}),e=>e.code===1);
  assert.equal(calls.length,1);
  await assert.rejects(request({getCurrentPosition(ok,fail){fail({code:3});}}),e=>e.code===3);
  const approximate={coords:{latitude:-33.45,longitude:-70.66,accuracy:9000}};
  calls=[];
  assert.equal(await request({getCurrentPosition(ok,fail,opts){calls.push(opts);ok(calls.length===1?approximate:position);}}),position);
  assert.equal(calls.length,2);
  calls=[];
  assert.equal(await request({getCurrentPosition(ok,fail,opts){calls.push(opts);if(calls.length===1)ok(approximate);else fail({code:2});}}),approximate);
  assert.equal(calls.length,2);
  calls=[];
  assert.equal(await request({getCurrentPosition(ok,fail,opts){
    calls.push(opts);ok(calls.length===1?approximate:{coords:{...position.coords,accuracy:15000}});
  }}),approximate);
  assert.equal(calls.length,2);
  calls=[];
  assert.equal(await request({getCurrentPosition(ok,fail,opts){
    calls.push(opts);ok(calls.length===1?{coords:{...position.coords,latitude:NaN}}:position);
  }}),position);
  assert.equal(calls.length,2);
  calls=[];
  await assert.rejects(request({getCurrentPosition(ok,fail,opts){
    calls.push(opts);if(calls.length===1)ok(approximate);else fail({code:1});
  }}),e=>e.code===1);
  assert.equal(calls.length,2);
  assert.ok(calls.every(x=>x.maximumAge===0));
  console.log('Fresh geolocation: accuracy, bounded network fallback and permission OK');
})().catch(error=>{console.error(error);process.exitCode=1;});



// Location by IP is intentionally unavailable; native geolocation remains supported.
assert.equal(/ipapi\\.co|useNetworkLocation|fetchNetworkPosition|desktopLocationEligible|locatePlannerIp|locateArrivalIp|locateLastTrainsIp/.test(source),false);
assert.equal(source.includes('function useCurrentLocation('),true);

const nearestBusStopsTest=new Function(extract('function distanceMeters','function nearestStation')+extract('function nearestBusStops','async function locateBusArrivals')+';return nearestBusStops;')();
const nearbyFixture=[
 ['internal','Near','PH123','-33.45','-70.66'],
 ['PH124','Second','','-33.451','-70.66'],
 ['duplicate','Far duplicate','PH123','-33.49','-70.66'],
 ['invalid','Invalid','PH999','','-70.66'],
 ...Array.from({length:6},(_,i)=>['PH'+(200+i),'Other','','-33.46','-70.66'])
];
const nearbyResult=nearestBusStopsTest(nearbyFixture,-33.45,-70.66);
assert.equal(nearbyResult.length,5);
assert.equal(nearbyResult[0].code,'PH123');
assert.equal(nearbyResult[0].distance,0);
assert.equal(nearbyResult[1].code,'PH124');
assert.ok(nearbyResult.every((item,i)=>i===0||item.distance>=nearbyResult[i-1].distance));
assert.deepEqual(nearestBusStopsTest([],-33.45,-70.66),[]);
console.log('RED nearby bus stops: OK');
