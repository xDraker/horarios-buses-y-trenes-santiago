// Synthetic fixtures only: values below are not passenger timetables.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
function extract(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name);
  const end = source.indexOf('\n}', start);
  assert.ok(end > start, name);
  return source.slice(start, end + 2);
}
function functions(names, setup) {
  return new Function(setup + '\n' + names.map(extract).join('\n') + '\nreturn {' + names.join(',') + '};')();
}
const days = functions(['poHoliday','poDayInfo'], 'const shiftDate=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);');
assert.equal(days.poDayInfo('2026-12-14').day,'Laboral');
assert.equal(days.poDayInfo('2026-12-12').day,'Sábado');
assert.equal(days.poDayInfo('2026-12-13').day,'Domingo y Festivos');
assert.equal(days.poDayInfo('2026-12-25').day,'Domingo y Festivos');
const bus = functions(['busDepartureField','busTimeForStop'],
  "const document={getElementById:()=>({value:globalThis.fixtureDepartureMode})}; const busDayTypeIndex=d=>[0,1,2].includes(d)?d:0; const busService=i=>['A','B'][i];");
const stop = [null,null,null,null,null,[[5,0,0,6,21,7,8,22,23],[5,0,0,4,24,5,6,25,26],[5,1,0,8,23,9,10,24,25],[5,0,1,2,27,3,4,28,29]]];
for (const [mode, expected] of [['first',[[4,8],[5,9],[6,10]]],['last',[[24,23],[25,24],[26,25]]]]) {
  globalThis.fixtureDepartureMode=mode;
  for(let day=0;day<3;day++) {
    const rows=bus.busTimeForStop(stop,new Set(['A']),day);
    assert.deepEqual(rows.map(r=>r.dirIndex),[0,1]);
    assert.deepEqual(rows.map(r=>r.time),expected[day]);
  }
}
delete globalThis.fixtureDepartureMode;
const express=functions(['expressDirection','expressBadge'], 'const transportBadge=(label,color)=>[label,color];');
assert.equal(express.expressDirection('Destino (Ruta Roja)',true),'Destino');
assert.match(express.expressBadge('Destino (Ruta Roja)',true),/Ruta roja,#c8102e/);
assert.match(express.expressBadge('Destino (Ruta Verde)',true),/Ruta verde,#00843d/);
assert.equal(express.expressBadge('',false),'');
const setup="const box=globalThis.testResultBox={}; const $=()=>box,esc=String,resolveStation=n=>({routes:n==='Metro'?['L1']:['MTN']});";
const plans=functions(['renderJourneys','metroLastTrainNotice','metroChristmasNotice','operationalDisclosure'],setup+' const operationalDisclosureState=new Map();');
for(const [station,seconds,latest,expected] of [
  ['Metro',79199,false,false],['Metro',79200,false,true],['Metro',0,true,true],['Nos',79200,false,false]
]){
  plans.renderJourneys({journeys:[],latestDeparture:latest},station,'Otro','2026-12-16',seconds);
  assert.equal(globalThis.testResultBox.innerHTML.includes('Información sobre el último tren de Metro'),expected);
}
plans.renderJourneys({journeys:[],latestDeparture:true},'Metro','Otro','2026-12-25',79200);
assert.match(globalThis.testResultBox.innerHTML,/Metro en Navidad: verifica el horario oficial/);
assert.doesNotMatch(globalThis.testResultBox.innerHTML,/Información sobre el último tren de Metro/);
const holiday=functions(['metroChristmasRule'], "const gtfs={get exceptions(){return globalThis.fixtureExceptions}};");
globalThis.fixtureExceptions=[{date:'20261225',service_id:'L',exception_type:'2'},{date:'20261225',service_id:'F',exception_type:'1'}];
assert.deepEqual(holiday.metroChristmasRule('2026-12-25'),{omitFriday:true,openingFloor:27000});
assert.deepEqual(holiday.metroChristmasRule('2026-12-25','2026-12-24'),{omitFriday:false,openingFloor:27000});
globalThis.fixtureExceptions.push({date:'20261225',service_id:'V',exception_type:'1'});
assert.equal(holiday.metroChristmasRule('2026-12-25').omitFriday,false);
assert.equal(holiday.metroChristmasRule('2026-12-26'),null);
delete globalThis.fixtureExceptions;
delete globalThis.testResultBox;
const arrivals=functions(['redDestinationKey','redNamedDirection','redDestinationAliasKey','redIndexedStopPatterns','route103TerminalPatterns','redStopDestinationAliasProof','hasRoute103DestinationProof','mergeDuplicateRedServices','matchRedArrivalRows','redArrivalDestinationLabels','renderUnifiedBusArrivals'],
  "const box=globalThis.testArrivalBox={dataset:{},querySelector:()=>null}; const $=id=>({arrivalMode:{value:'bus'},arrivalQuery:{value:'PA9'},arrivalResults:box,arrivalScheduled:{checked:globalThis.useSchedule}}[id]); const busNorm=x=>String(x).toLowerCase(); const transportBadge=String,esc=String,busFmtTime=String; const liveArrivalData=globalThis.liveFixture,poGtfs=null; const scheduledArrivalData={code:'pa9',note:'Estimación de fixture',groups:[{route:'X1',destination:'Norte',steps:[{time:400,last:500,uncertain:true}]}]};");
globalThis.useSchedule=true;
arrivals.renderUnifiedBusArrivals();
assert.match(globalThis.testArrivalBox.innerHTML,/Programado/);
assert.match(globalThis.testArrivalBox.innerHTML,/400 – 500 \*/);
assert.match(globalThis.testArrivalBox.innerHTML,/Sin predicción/);
globalThis.useSchedule=false;
globalThis.testArrivalBox.innerHTML='';
arrivals.renderUnifiedBusArrivals();
assert.equal(globalThis.testArrivalBox.innerHTML,'');
delete globalThis.testArrivalBox;
delete globalThis.useSchedule;
console.log('Contratos: calendario, sentidos, extremos, expresos, aviso 22:00 y respaldo PO.');
