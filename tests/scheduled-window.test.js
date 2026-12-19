const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function extract(name){
  const s=source.indexOf('function '+name+'('),e=source.indexOf('\n}',s);
  assert.ok(s>=0&&e>s,name);
  return source.slice(s,e+2);
}
const helper=extract('scheduledTimeInWindow');
const inWindow=new Function(helper+';return scheduledTimeInWindow')();
for(const [time,expected] of [[35999,false],[36000,true],[39600,true],[39601,false]])assert.equal(inWindow(time,36000),expected);
assert.equal(inWindow(39601,null),true);
assert.equal(inWindow(86401,86350),true); // PO puede tener un paso del mismo servicio pasada la medianoche.
assert.equal(inWindow(89951,86350),false);

const setup=`
  const poGtfs={s:[['PC7','','',0,0,[],5]],m:{feedStart:'20261201',feedEnd:'20261231'},
    poStopOffsets:{5:[[0,0],[0,3601]]},r:[['501']],v:['A'],d:['Destino'],
    poPatterns:[[0,0,0,0,[[0,86400]]]],c:[],e:[]};
  const busNorm=x=>x.toLowerCase(), busDateKey=x=>x.replaceAll('-',''),
    poDayInfo=()=>({day:'Laboral'}),activeFrom=()=>new Set(['A']);
`;
const stopTable=new Function(setup+helper+extract('poStopTable')+';return poStopTable')();
const run=options=>stopTable([['10:00:00',null],['11:00:00',null],['11:00:01',null]],'501','Laboral','2026-12-18',true,{raw:true,code:'PC7',sense:'all',...options});
const both=run({});
assert.deepEqual(both.map(x=>[x.time,x.last]),[[36000,39601],[39600,43201],[39601,43202]]);
const limited=run({windowStart:36000});
assert.deepEqual(limited.map(x=>[x.time,x.last,x.uncertain]),[[36000,36000,true],[39600,39600,true]]);
assert.equal(run({windowStart:72000}).length,0);
assert.deepEqual(run({cutoff:39601}),both,'La consulta de Llegadas conserva su regla de corte anterior.');
console.log('Salidas: límites inclusivos, medianoche, variantes reales y consulta sin filtro verificadas.');
