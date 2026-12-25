const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const helper=app.slice(app.indexOf('function redDestinationKey'),app.indexOf('function renderUnifiedBusArrivals'));
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const {matchRedArrivalRows:match,mergeDuplicateRedServices:dedup,redStopDestinationAliasProof:proof,hasPc7Route103Proof:pc7}=new Function('busNorm',helper+';return {matchRedArrivalRows,mergeDuplicateRedServices,redStopDestinationAliasProof,hasPc7Route103Proof};')(norm);
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/red-destination-audit-v171.json'),'utf8'));
function makeData(stop,groups){
  const r=[],d=[],poPatterns=[];
  for(const [route,dir,dest] of groups){
    let ri=r.findIndex(x=>x[0]===route);if(ri<0){ri=r.length;r.push([route]);}
    let di=d.indexOf(dest);if(di<0){di=d.length;d.push(dest);}
    poPatterns.push([ri,dir,null,di]);
  }
  return {r,d,poPatterns,s:[[stop,'','',null,null,null,0]],poStopOffsets:{0:poPatterns.map((_,i)=>[i,0])}};
}
const group=([route,direction,destination])=>({route,direction,destination,steps:[{time:40000,last:40000}]});
const service=(code,destination,direction='1',extra={})=>({service:code,destination,direction,buses:[],status:'No hay buses que se dirijan al paradero',code:'10',...extra});
let input=0,after=0,matched=0,unmatched=[];
for(const entry of fixture.stops){
  const stop=norm(entry.stop),data=makeData(stop,entry.groups),groups=entry.groups.map(group);
  input+=entry.services.length;
  const result=match(entry.services,groups,pc7(data,stop),proof(data,stop));
  const live=result.rows.filter(row=>row.live);
  after+=live.length;matched+=live.filter(row=>row.po).length;
  for(const [route,red,planned] of entry.baselineMatches)assert.ok(live.some(row=>norm(row.service)===norm(route)&&row.destination===red&&row.po?.destination===planned),JSON.stringify({stop:entry.stop,route,red,planned}));
  for(const row of live.filter(row=>!row.po))unmatched.push({stop:entry.stop,route:row.service,destination:row.destination,hasGroup:groups.some(x=>norm(x.route)===norm(row.service))});
  // Every scheduled group survives, and no source row invents a group.
  assert.equal(result.rows.filter(row=>row.po).length,groups.length);
  assert.equal(new Set(result.rows.filter(row=>row.po).map(row=>row.po)).size,groups.length);
}
console.log({input,after,matched,unmatched:unmatched.filter(x=>x.hasGroup)});
assert.equal(input,245);assert.equal(after,243);assert.equal(matched,224);
assert.deepEqual(unmatched.filter(x=>x.hasGroup).map(x=>x.route).sort(),['228','F03','G12']);

// All 205 historically ambiguous service-stop pairs must stay split if
// RED does not identify a known destination or lists both directions.
for(const entry of fixture.ambiguous){
  const tuples=entry.pairs.map(([dir,dest])=>[norm(entry.route),dir,dest]);
  const groups=tuples.map(group),p=proof(makeData(norm(entry.stop),tuples),norm(entry.stop));
  assert.equal(match([service(entry.route,'Destino desconocido')],groups,false,p).rows.length,groups.length+1);
  for(const g of groups){
    const named=g.direction===0?'Retorno':'Ida';
    const denied=match([service(g.route,g.destination,named)],groups,false,p);
    assert.ok(!denied.rows.find(row=>row.live)?.po||denied.rows.find(row=>row.live).po.direction!==g.direction);
  }
}

// Keep distinct buses, even when they have identical ETA/distance but no
// plate. A duplicate identified prediction can only collapse with all fields
// equal; distinct estimates remain visible. Never mutate source payload.
const one=service('B02N','Plaza Italia','1',{buses:[{plate:'TEST01',eta:'4 min',distance:300},{eta:'8 min',distance:700}]});
const two=service('B02n','Plaza Italia','1',{buses:[{plate:'TEST01',eta:'4 min',distance:300},{plate:'TEST02',eta:'6 min',distance:400},{eta:'8 min',distance:700},{plate:'TEST01',eta:'3 min',distance:200}]});
const merged=dedup([one,two]);
assert.equal(merged.length,1);
assert.equal(merged[0].buses.length,5);
assert.equal(one.buses.length,2);assert.equal(two.buses.length,4);
for(const other of [
  {...two,direction:'2'},{...two,destination:'El Barrero'},{...two,service:'B02nc'},
  {...two,code:'20'},{...two,status:'Otro estado'}
])assert.equal(dedup([one,other]).length,2);
assert.equal(dedup([{...one,direction:null},{...two,direction:null}]).length,2);
assert.equal(dedup([{...one,destination:null},{...two,destination:null}]).length,2);
// No generic truncation, plural, or vague keyword matching.
for(const [route,live,po] of [['Z99','Metro Carlos Valdovinos','(M) Carlos Valdovino'],['Z99','Pueblito La Farfana','Pueblito La Farfan'],['F03','San Bernardo','Plaza San Bernardo'],['Z99','Metro Central','(E) Central']]){
 const tuples=[[norm(route),0,po]];
 assert.equal(match([service(route,live)],tuples.map(group),false,proof(makeData('t1',tuples),'t1')).rows.length,2);
}
console.log('19 paraderos, 205 pares ambiguos; duplicados, buses, alias y destinos no verificados aprobados.');

// 25 Dec 00:40, PA88: one genuine predictive response plus one confirmed
// empty response for the same service, destination and RED direction.
const followup=require('./fixtures/red-b02n-pa88-20261225.json');
const b02groups=[group(['b02n',0,'© El Barrero - Plaza Italia'])];
const b02proof=proof(makeData('pa88',[['b02n',0,'© El Barrero - Plaza Italia']]),'pa88');
for(const records of [followup.services,followup.services.slice().reverse()]){
 const response=match(records,b02groups,false,b02proof);
 assert.equal(response.rows.length,1);
 assert.equal(response.rows[0].po.destination,'© El Barrero - Plaza Italia');
 assert.deepEqual(response.rows[0].live.buses,followup.services.find(s=>s.code==='01').buses);
 assert.equal(response.rows[0].live.code,'01');
}
const positive=followup.services.find(s=>s.code==='01'),empty=followup.services.find(s=>s.code==='10');
const twoBuses={...positive,code:'00',status:'Información de tiempos de los próximos 2 buses',buses:[...positive.buses,{eta:'Mas de 55 min',distance:'12345'}]};
assert.deepEqual(dedup([empty,twoBuses])[0].buses,twoBuses.buses);
assert.equal(dedup([positive,empty,{...empty}]).length,1);
for(const other of [
 {...empty,direction:'2'},{...empty,destination:'Otro destino'},{...empty,service:'B02'},
 {...empty,status:'Error no reconocido'},{...empty,code:'20'},{...empty,buses:[{eta:'4 min'}]}
])assert.equal(dedup([positive,other]).length,2);
assert.equal(dedup([{...positive,buses:[]},empty]).length,2);
assert.equal(dedup([positive,twoBuses,empty]).length,3);
assert.equal(dedup([positive,empty,{...empty,code:'20'}]).length,3);
console.log('PA88 B02n/B02N: predicción positiva prevalece sobre respuesta vacía conocida; conflictos restantes preservados.');
