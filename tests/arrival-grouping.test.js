const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const helpers=app.slice(app.indexOf('function redDestinationKey'),app.indexOf('function renderUnifiedBusArrivals'));
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const builder=app.slice(app.indexOf('function addScheduledArrivalSteps'),app.indexOf('async function renderArrivalScheduled'));
const {matchRedArrivalRows:match,hasRoute103DestinationProof:proof,redArrivalDestinationLabels:labels,redStopDestinationAliasProof:aliasProof,addScheduledArrivalSteps}=new Function('busNorm',helpers+builder+';return {matchRedArrivalRows,hasRoute103DestinationProof,redArrivalDestinationLabels,redStopDestinationAliasProof,addScheduledArrivalSteps};')(norm);
const live=(service,destination,direction)=>({service,destination,direction,buses:[{eta:'3 min'}]});
const po=(route,destination,direction=0)=>({route,destination,direction,steps:[{time:3600,last:3600}]});
const raw={s:[['stop','','PC7',null,null,null,5],['PC8','','',null,null,null,6],['PD620','','',null,null,null,7]],poStopOffsets:{5:[[0,100],[1,150]],6:[[0,110],[1,160]],7:[[0,3600]]},poPatterns:[[0,0,null,0],[1,0,null,1]],r:[['103'],['117']],d:['San Luis De Macul','Departamental Oriente']};
assert.equal(proof(raw,'pc7'),true);
assert.equal(proof(raw,'pc8'),true);
assert.equal(proof(raw,'not-a-stop'),false);
assert.equal(proof({...raw,poStopOffsets:{...raw.poStopOffsets,7:[]}},'pc8'),false);
// PD620 como parada intermedia, empate al final o un desplazamiento
// incompleto no acreditan el terminal. Tampoco basta una sola variante.
const later={...raw,s:[...raw.s,['ZZ9','','',null,null,null,8]],poStopOffsets:{...raw.poStopOffsets,8:[[0,3601]]}};
assert.equal(proof(later,'pc8'),false);
assert.equal(proof({...later,poStopOffsets:{...later.poStopOffsets,8:[[0,3600]]}},'pc8'),false);
assert.equal(proof({...later,poStopOffsets:{...later.poStopOffsets,8:[[0]]}},'pc8'),false);
const alternate={...later,poPatterns:[...raw.poPatterns,[0,0,null,0]],poStopOffsets:{...later.poStopOffsets,6:[[0,110],[1,160],[2,100]],7:[[0,3600],[2,3550]],8:[[2,3601]]}};
assert.equal(proof(alternate,'pc8'),false);

assert.equal(proof({...raw,poPatterns:[...raw.poPatterns,[0,1,null,0]],poStopOffsets:{...raw.poStopOffsets,6:[[0],[2]]}},'pc8'),false);
assert.equal(proof({...raw,poPatterns:[[0,1,null,0],raw.poPatterns[1]]},'pc7'),false);
assert.equal(proof({...raw,poPatterns:[[0,0,null,1],raw.poPatterns[1]]},'pc7'),false);
const services=[live('117','Departamental Ote.','1'),live('103','San Joaquín','1')];
const scheduled=new Map();
addScheduledArrivalSteps(scheduled,'117',[{destination:'Departamental Oriente',direction:0,time:3600,last:3600}]);
addScheduledArrivalSteps(scheduled,'103',[{destination:'San Luis De Macul',direction:0,time:3600,last:3600}]);
const grouped=[...scheduled.values()];
assert.equal(grouped[1].direction,0);
const sameDestination=new Map();
addScheduledArrivalSteps(sameDestination,'103',[{destination:'Destino',direction:0},{destination:'Destino',direction:1}]);
assert.deepEqual([...sameDestination.values()].map(group=>group.direction),[0,1]);
assert.match(app,/addScheduledArrivalSteps\(groups,r.route,steps\)/);
const pair=match(services,grouped,proof(raw,'pc7'));
assert.equal(pair.rows.length,2);
assert.equal(pair.rows[0].po,grouped[0]);
assert.equal(pair.rows[0].distinctDestination,false);
assert.equal(pair.rows[1].destination,'San Joaquín');
assert.equal(pair.rows[1].po.destination,'San Luis De Macul');
assert.equal(pair.rows[1].distinctDestination,true);
assert.equal(match(services,grouped).rows.length,3);
assert.equal(match([live('103','San Joaquín','Retorno')],grouped,true).rows.length,3);
assert.equal(match([live('103','San Joaquín','2')],[grouped[1]],true).rows.length,2);
assert.equal(match([live('103','San Joaquín')],[grouped[1]],true).rows.length,2);
assert.equal(match([live('103','San Joaquín','Ida')],[grouped[1]],true).rows.length,1);
assert.equal(match([live('103','San Joaquín','1')],[po('103','Providencia',1)],false).rows.length,2);
assert.equal(match([services[1],live('103','Otro')],[grouped[1]],true).rows.length,3);
assert.equal(match([services[1]],[grouped[1],po('103','Otro',1)],true).rows.length,3);
assert.equal(match([live('117','Departamental Lote')],[grouped[0]],true).rows.length,2);
assert.equal(match([live('117','Departamental Ote.', 'Retorno')],[grouped[0]],true).rows.length,2);
assert.equal(match([services[0]],[grouped[0],po('117','Departamental Oriente',1)]).rows.length,3);
assert.equal(match([services[0],live('117','Departamental Oriente')],[grouped[0]]).rows.length,3);
assert.equal(match([live('117','Departamental Oriente')],[po('117','Departamental Oriente / Otro')]).rows.length,2);
assert.equal(match([live('500','Plaza de Maipú')],[po('500','PLAZA DE MAIPU')]).rows.length,1);
assert.deepEqual(labels(pair.rows[0]),{primary:'Departamental Oriente',redAlias:''});
assert.deepEqual(labels(pair.rows[1]),{primary:'San Luis De Macul',redAlias:'San Joaquín'});
assert.equal(pair.rows[0].live.destination,'Departamental Ote.');
assert.equal(pair.rows[1].live.destination,'San Joaquín');
assert.deepEqual(match(services,[]).rows.map(labels),[
  {primary:'Departamental Ote.',redAlias:''},
  {primary:'San Joaquín',redAlias:''}
]);
assert.deepEqual(match([services[1]],[po('103','Providencia',1)],false).rows.map(labels),[
  {primary:'San Joaquín',redAlias:''},
  {primary:'Providencia',redAlias:''}
]);
// Dos ejemplos observados, contrastados con todos los patrones publicados.
// Fixture reducido del índice V171.20261114: los 23 patrones por caso
// comparten el mismo sentido/destino. Render contrasta también el índice completo.
const indexed={
  s:[['PC495','','',null,null,null,3389],['PC467','','',null,null,null,42]],
  poStopOffsets:{3389:[[0],[1]],42:[[2],[3]]},
  poPatterns:[[0,1,null,0],[0,1,null,0],[1,0,null,1],[1,0,null,1]],
  r:[['501'],['504']],d:['(M) Parque Bustamante','Hospital Dipreca']
};
for(const [stop,route,liveLabel,liveDir,poLabel,poDir] of [
  ['pc495','501','Metro Pque. Bustamante','2','(M) Parque Bustamante',1],
  ['pc467','504','Hosp. Dipreca','1','Hospital Dipreca',0]
]){
  const L=live(route,liveLabel,liveDir), P=po(route,poLabel,poDir);
  const verify=aliasProof(indexed,stop);
  assert.equal(match([L],[P]).rows.length,2);
  const row=match([L],[P],false,verify).rows;
  assert.equal(row.length,1);
  assert.deepEqual(labels(row[0]),{primary:poLabel,redAlias:''});
  assert.equal(row[0].live,L);
  assert.equal(row[0].po,P);
  assert.equal(match([L],[]).rows[0].destination,liveLabel);
  assert.equal(match([{...L,direction:poDir===0?'Regreso':'Ida'}],[P],false,verify).rows.length,2);
  assert.equal(match([L],[P,po(route,poLabel,1-poDir)],false,aliasProof(indexed,'desconocido')).rows.length,3);
  assert.equal(match([L,{...L}],[P],false,verify).rows.length,1); // Mismo código, destino, sentido y estado: duplicado RED.
}
const stationData={s:[['AB1','','',null,null,null,7]],poStopOffsets:{7:[[0],[1]]},poPatterns:[[0,0,null,0],[0,0,null,0]],r:[['Z99']],d:['(E) Central']};
const station=po('Z99','(E) Central',0);
const verifyStation=aliasProof(stationData,'ab1');
assert.equal(match([live('Z99','Estación Central','Ida')],[station],false,verifyStation).rows.length,1);
assert.equal(match([live('Z99','Metro Central','Ida')],[station],false,verifyStation).rows.length,2);
assert.equal(match([live('Z99','Central','Ida')],[station],false,verifyStation).rows.length,2);
assert.equal(match([live('Z99','Estación Central','Ida')],[po('Z99','(E) Central / Oriente',0)],false,verifyStation).rows.length,2);
const opposite=aliasProof({...stationData,poPatterns:[[0,0,null,0],[0,1,null,0]]},'ab1');
assert.equal(match([live('Z99','Estación Central','1')],[station],false,opposite).rows.length,2);
console.log('RED source matching: PC7, PC495, PC467, station prefixes and ambiguous directions passed.');

// PG1780/PG1202/PG2063/PG1200: todos los patrones del servicio en el
// paradero comparten sentido y headsign en V171 y V173. RED usa sectores.
const circuitIndex={
  s:[['PG1780','','',null,null,null,1],['PG1202','','',null,null,null,2],['PG2063','','',null,null,null,3],['PG1200','','',null,null,null,4]],
  poStopOffsets:{1:[[0]],2:[[0],[2]],3:[[1]],4:[[0],[1]]},
  poPatterns:[[0,0,null,0],[1,0,null,1],[2,1,null,2]],
  r:[['G09'],['G39'],['F03']],d:['© Santa Margarita - Lo Blanco','© Lo Espejo - Santa Mercedes','(M) Plaza Puente Alto']
};
const circuitCases=[
  ['pg1780','G09','Santa Margarita','© Santa Margarita - Lo Blanco',0],
  ['pg2063','G39','Santa Margarita','© Lo Espejo - Santa Mercedes',0],
  ['pg1200','G39','Villa Cordillera','© Lo Espejo - Santa Mercedes',0],
  ['pg1202','F03','Metro Pza. Puente Alto','(M) Plaza Puente Alto',1]
];
for(const [stop,route,liveLabel,poLabel,dir] of circuitCases){
  const L=live(route,liveLabel,dir===0?'1':'2'), P=po(route,poLabel,dir);
  const verify=aliasProof(circuitIndex,stop);
  const matched=match([L],[P],false,verify);
  assert.equal(matched.rows.length,1,stop);
  assert.deepEqual(labels(matched.rows[0]),{primary:poLabel,redAlias:route==='F03'?'':liveLabel});
  assert.equal(matched.rows[0].live,L);assert.equal(matched.rows[0].po,P);
  assert.equal(match([{...L,buses:[],status:'No hay buses que se dirijan al paradero'}],[P],false,verify).rows.length,1);
  assert.equal(match([L],[P],false,aliasProof(circuitIndex,'otro')).rows.length,2);
  assert.equal(match([{...L,direction:dir===0?'Retorno':'Ida'}],[P],false,verify).rows.length,2);
  assert.equal(match([L,{...L}],[P],false,verify).rows.length,1); // Mismo código, destino, sentido y estado: duplicado RED.
  assert.equal(match([L],[P,po(route,'Otro',1-dir)],false,verify).rows.length,route==='F03'?2:3);
  assert.equal(match([L],[po(route+'c',poLabel,dir)],false,verify).rows.length,2);
}
const ambiguousCircuit=aliasProof({...circuitIndex,poPatterns:[...circuitIndex.poPatterns,[0,1,null,0]],poStopOffsets:{...circuitIndex.poStopOffsets,1:[[0],[3]]}},'pg1780');
assert.equal(match([live('G09','Santa Margarita','1')],[po('G09','© Santa Margarita - Lo Blanco')],false,ambiguousCircuit).rows.length,2);
assert.equal(match([live('G09','Santa Margarita','1')],[po('G09','© Santa Margarita - Lo Blanco / Otro')],false,aliasProof(circuitIndex,'pg1780')).rows.length,2);
console.log('Circuitos y Plaza: cinco criterios de exclusión y cuatro agrupaciones verificadas.');

// Captura PC8: las tres horas de PO y la respuesta RED vacía no cambian.
const pc8=require('./fixtures/red-103-pc8-20261229.json');
const capturedGroup=po('103','San Luis De Macul',0);
capturedGroup.steps=pc8.expected103Times.map(h=>({time:h,last:h}));
const pc8Before=match(pc8.services,[po('117','Departamental Oriente'),capturedGroup],false);
const pc8After=match(pc8.services,[po('117','Departamental Oriente'),capturedGroup],proof(raw,'pc8'));
assert.equal(pc8Before.rows.length,3);
assert.equal(pc8After.rows.length,2);
const row103=pc8After.rows.find(row=>row.service==='103');
assert.equal(row103.live,pc8.services[1]);
assert.deepEqual(row103.po.steps.map(x=>x.time),pc8.expected103Times);
assert.deepEqual(labels(row103),{primary:'San Luis De Macul',redAlias:'San Joaquín'});
assert.equal(match([{...pc8.services[1],direction:'2'}],[capturedGroup],proof(raw,'pc8')).rows.length,2);
console.log('PC8 103: 3→2 filas totales con horas de captura intactas, sin inventar una predicción.');

// Auditoría integral de las 149 paradas, ligada a V173; una futura
// revisión del feed no hereda afirmaciones sobre sus datos actuales.
const data=JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'../bus-data.json.gz'))));
if(data.m.source===pc8.routeEvidence.gtfsVersion){
 const audit=pc8.routeEvidence.fullRouteAudit;
 const actual=[new Set(),new Set()];
 for(const stop of data.s)for(const [id] of data.poStopOffsets[stop[6]]||[]){
  const p=data.poPatterns[id];
  if(norm(data.r[p[0]]?.[0])==='103')actual[p[1]].add(stop[0]);
 }
 for(const [dir,side] of ['ida','regreso'].entries()){
  assert.deepEqual([...actual[dir]].sort(),audit[side].gtfsStops);
  assert.deepEqual([...audit[side].redStops].sort(),audit[side].gtfsStops);
  for(const code of actual[dir]){
   assert.equal(proof(data,norm(code)),dir===0,code);
   if(dir===0){
    assert.equal(match([live('103','San Joaquín','1')],[po('103','San Luis De Macul')],proof(data,norm(code))).rows.length,1);
   }else{
    assert.equal(match([live('103','Providencia','2')],[po('103','Providencia',1)],proof(data,norm(code))).rows.length,1);
    assert.equal(match([live('103','San Joaquín','1')],[po('103','Providencia',1)],proof(data,norm(code))).rows.length,2);
   }
  }
 }
 assert.equal([...actual[0]].filter(stop=>actual[1].has(stop)).length,0);
 console.log('V173: 76/76 ida y 73/73 regreso asociados correctamente, 0 paraderos ambiguos.');
}
