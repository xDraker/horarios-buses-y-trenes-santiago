const assert=require('node:assert/strict');
const fs=require('node:fs'),zlib=require('node:zlib');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function extract(name){
 const start=source.indexOf('function '+name+'(');
 assert.ok(start>=0,name);
 return source.slice(start,source.indexOf('\n}',start)+2);
}
const helpers=['poIdentity','poSpecialGroups','poSpecialDayRoutes','mergeSpecialPoRoutes','poDisplayTime','findPoRoutes','poOrdinaryLineage','poOrdinaryForDate','poRoutesForDate'];
// Casos históricos congelados desde la publicación 30/12/2026, incluidos
// Compras Navideñas y Año Nuevo. Un PO nuevo no debe alterar sus expectativas.
const {ordinary:po,special:data}=JSON.parse(zlib.gunzipSync(fs.readFileSync('tests/fixtures/po-special-20261230.json.gz')));
const setup=`const poRoutes=sourcePo.routes,poHistory=sourcePo.history;
const poSpecialData=special;const poDayInfo=date=>({day:date==='2027-01-01'?'Domingo y Festivos':['2026-12-27','2027-01-03','2027-01-09'].includes(date)?(date==='2027-01-09'?'Sábado':'Domingo y Festivos'):'Laboral'});
const busNorm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');`;
const f=new Function('sourcePo','special',setup+'\n'+helpers.map(extract).join('\n')+'\nreturn {'+helpers.join(',')+'};')(po,data);
const byCode=(d,code)=>f.poRoutesForDate(d).filter(r=>r.route.toUpperCase()===code);
assert.equal(f.poDisplayTime('24:10:00'),'00:10:00 (+1 día)');
assert.equal(f.poDisplayTime('05:30'),'05:30:00');
const active=byCode('2026-12-29','F05');
assert.equal(active.length,1);
assert.equal(active[0].ts,'295');
assert.equal(active[0].unit,'2');
assert.equal(active[0].special.previous[0].ts,'925');
assert.equal(f.findPoRoutes(f.poRoutesForDate('2026-12-29'),'TS 925')[0].ts,'295');
assert.equal(byCode('2026-12-18','F05')[0].ts,'925');
for(const date of ['2026-12-19','2026-12-23']){
  const route=byCode(date,'F05')[0];
  assert.equal(route.ts,'295');
  assert.equal(route.unit,'2');
  assert.equal(route.special.previous[0].ts,'925');
  assert.match(route.special.label,/Compras Navideñas/);
}
assert.equal(byCode('2027-01-09','F05')[0].ts,'925');
assert.deepEqual(byCode('2026-12-29','410').map(r=>r.ts).sort(),['590','594']);
const b07=byCode('2026-12-29','B07');
assert.ok(b07.some(r=>r.ts==='399'&&r.special));
assert.ok(b07.some(r=>r.ts.toLowerCase()==='807y'&&r.specialUnverified));
assert.ok(!b07.some(r=>r.ts==='807'));
const day='Laboral',date='2027-02-14',group=day+'|Diurno',night=day+'|Nocturno';
const mk=(ts,groups)=>({unit:'2',ts,route:ts,id:'U2_'+ts,validity:'01-01-27 al 02-28-27',groups});
const base=[mk('1',{[group]:[['08:00','09:00']],[night]:[['01:00','02:00']]}),mk('2',{[group]:[['07:00','07:05']]})];
const fixture={packages:[{label:'Parcial',source:'https://www.dtpm.cl/descargas/especiales/test.zip',groups:[{dates:[date],routes:[mk('1',{[group]:[['10:00',null]],[night]:[]})],issues:[]}]}]};
const merged=f.mergeSpecialPoRoutes(base,fixture,date,day);
assert.deepEqual(merged[0].groups[group],[['10:00','09:00']]);
assert.deepEqual(merged[0].groups[night],[[null,'02:00']]);
assert.equal(merged[1],base[1]);
assert.deepEqual(f.mergeSpecialPoRoutes(base,fixture,'2027-02-15',day),base);
assert.deepEqual(base[0].groups[night],[['01:00','02:00']]);
console.log('PO especial histórico: Compras Navideñas y Estival, variantes, coincidencia parcial, vuelta ordinaria y horas 24+.');
const busData=JSON.parse(zlib.gunzipSync(fs.readFileSync('bus-data.json.gz')));
function extractLine(name){
 const i=source.indexOf('function '+name+'('),line=source.slice(i).split('\n')[0];
 return line.endsWith('}')?line:extract(name);
}
const busNames=['busNorm','busDateKey','activeFrom','busService','busDayTypeIndex','busDepartureField','poIdentity','poSpecialGroups','poSpecialDayRoutes','mergeSpecialPoRoutes','poOrdinaryLineage','poOrdinaryForDate','poRoutesForDate','specialBusContext','busTimeForStop','busFmtTime'];
const busSetup=`let mode='first';const poSpecialData=special,poRoutes=po.routes,poHistory=po.history,busData=data;
const poDayInfo=d=>({day:'Domingo y Festivos'});const document={getElementById:()=>({value:mode})};`;
const b=new Function('data','po','special',busSetup+busNames.map(extractLine).join('\n')+'\nreturn {'+busNames.join(',')+',setMode:v=>mode=v}')(busData,po,data);
if(busData.m.source==='V173.20261226'){
 for(const date of ['2027-01-01','2027-01-03']){
   const active=b.activeFrom(busData.c,busData.e,date);
   const context=b.specialBusContext(busData,date,active,b.poRoutesForDate(date));
   const stop=busData.s.find(x=>x[0]==='PG741');
   for(const [mode,expected] of [['first','09:00:00'],['last','23:00:00']]){
     b.setMode(mode);
     const row=b.busTimeForStop(stop,active,date,context).find(x=>busData.r[x.routeIndex][0]==='G37'&&busData.d[x.dirIndex]==='El Romeral');
     assert.ok(row?.special);assert.equal(b.busFmtTime(row.time),expected);
   }
   const other=busData.s.find(x=>x[0]==='PG212');
   assert.ok(!b.busTimeForStop(other,active,date,context).some(x=>busData.r[x.routeIndex][0]==='G15'&&busData.d[x.dirIndex]==='Santo Tomas'));
 }
}
console.log('PO especial + GTFS: G37 09:00–23:00 y G15 sin pasos inventados.');

// #126: normalized lineage, no perpetual reassignment without a full
// official ordinary source. Test the actual frontend selector rather than
// matching strings in Python output.
const old={id:'U8_b03',unit:'8',ts:'803',route:'B03',validity:'11-14-26 al 11-12-27'};
const temp={id:'U15_B03',unit:'15',ts:'1503',route:'B03',validity:'12-26-26 al 01-08-27'};
const changed={...temp,validity:'01-09-27 al 01-31-27'};
const ordinary={history:[old,temp]};
assert.equal(f.poOrdinaryForDate(ordinary,'2026-12-25')[0].ts,'803');
assert.equal(f.poOrdinaryForDate(ordinary,'2026-12-26')[0].ts,'1503');
assert.equal(f.poOrdinaryForDate(ordinary,'2027-01-09')[0].ts,'803');
const confirmed={history:[old,temp,changed],ordinary_assignments:{U8_B03:[{from:'2027-01-09',identity:'15|1503'}]}};
assert.equal(f.poOrdinaryForDate(confirmed,'2027-01-09')[0].ts,'1503');
assert.deepEqual(f.poOrdinaryForDate(confirmed,'2027-02-01'),[]);
confirmed.ordinary_assignments.U8_B03.push({from:'2027-02-05',identity:'8|803'});
assert.equal(f.poOrdinaryForDate(confirmed,'2027-02-05')[0].ts,'803');
const dynamic={history:[
 {id:'U9_F05',unit:'9',ts:'925',route:'F05',validity:'11-14-26 al 11-12-27'},
 {id:'U2_F05',unit:'2',ts:'295',route:'F05',validity:'01-09-27 al 01-31-27'},
],ordinary_lineages:{'9|925':'U9_F05','2|295':'U9_F05'},ordinary_assignments:{U9_F05:[{from:'2027-01-09',identity:'2|295'}]}};
assert.equal(f.poOrdinaryForDate(dynamic,'2027-01-08')[0].ts,'925');
assert.equal(f.poOrdinaryForDate(dynamic,'2027-01-09')[0].ts,'295');
assert.deepEqual(f.poOrdinaryForDate(dynamic,'2027-02-01'),[]);
console.log('PO ordinario: reasignaciones fechadas, confirmación oficial, caducidad y recuperación sin colores anticipados.');

// Validar también el dataset publicado, sin supeditar futuros PO ordinarios
// válidos a la restitución histórica de un TS específico.
const liveSpecial=JSON.parse(zlib.gunzipSync(fs.readFileSync('po-special-data.json.gz')));
const liveOrdinary=JSON.parse(fs.readFileSync('po-data.json'));
for(const pack of liveSpecial.packages){
  for(const group of pack.groups){
    assert.ok(group.dates.every(d=>pack.dates.includes(d)));
    for (const mapping of group.reassignments||[]){
      assert.ok(group.routes.some(r=>f.poIdentity(r)===f.poIdentity(mapping.to)));
    }
  }
}
const lastPublished=liveSpecial.packages.flatMap(p=>p.dates).sort().at(-1)||'2026-12-30';
const controlDate=new Date(Date.parse(lastPublished+'T12:00:00Z')+86400000).toISOString().slice(0,10);
const control=f.poOrdinaryForDate(liveOrdinary,controlDate);
assert.deepEqual(f.mergeSpecialPoRoutes(control,liveSpecial,controlDate,'Laboral'),control);
console.log('PO publicado: alcance por fecha, destinos TS existentes y restauración ordinaria fuera del período.');
