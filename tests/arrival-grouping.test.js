const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const helpers=app.slice(app.indexOf('function redDestinationKey'),app.indexOf('function renderUnifiedBusArrivals'));
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const builder=app.slice(app.indexOf('function addScheduledArrivalSteps'),app.indexOf('async function renderArrivalScheduled'));
const {matchRedArrivalRows:match,hasPc7Route103Proof:proof,redArrivalDestinationLabels:labels,addScheduledArrivalSteps}=new Function('busNorm',helpers+builder+';return {matchRedArrivalRows,hasPc7Route103Proof,redArrivalDestinationLabels,addScheduledArrivalSteps};')(norm);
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
console.log('RED source matching: screenshot case and ambiguous directions passed.');
