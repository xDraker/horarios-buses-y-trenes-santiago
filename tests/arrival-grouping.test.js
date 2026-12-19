const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const helpers=app.slice(app.indexOf('function redDestinationKey'),app.indexOf('function renderUnifiedBusArrivals'));
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const builder=app.slice(app.indexOf('function addScheduledArrivalSteps'),app.indexOf('async function renderArrivalScheduled'));
const {matchRedArrivalRows:match,hasPc7Route103Proof:proof,redArrivalDestinationLabels:labels,redStopDestinationAliasProof:aliasProof,addScheduledArrivalSteps}=new Function('busNorm',helpers+builder+';return {matchRedArrivalRows,hasPc7Route103Proof,redArrivalDestinationLabels,redStopDestinationAliasProof,addScheduledArrivalSteps};')(norm);
const live=(service,destination,direction)=>({service,destination,direction,buses:[{eta:'3 min'}]});
const po=(route,destination,direction=0)=>({route,destination,direction,steps:[{time:3600,last:3600}]});
const raw={s:[['stop','','PC7',null,null,null,5]],poStopOffsets:{5:[[0,100],[1,150]]},poPatterns:[[0,0,null,0],[1,0,null,1]],r:[['103'],['117']],d:['San Luis De Macul','Departamental Oriente']};
assert.equal(proof(raw,'pc7'),true);
assert.equal(proof(raw,'pc8'),false);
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
  assert.equal(match([L,{...L}],[P],false,verify).rows.length,3);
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
