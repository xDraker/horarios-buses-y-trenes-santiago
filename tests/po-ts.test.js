const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const norm=app.match(/^function busNorm.*$/m)?.[0];
const lookup=app.match(/function findPoRoutes\(routes,query\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(norm&&lookup);
const find=new Function(norm+'\n'+lookup+'\nreturn findPoRoutes')();
const routes=[{route:'320',ts:'444'},{route:'121',ts:'320'},
  {route:'421c',ts:'1011c'},{route:'421c2',ts:'1011c'},{route:'X1'},{route:'G09',ts:'469'},
  {route:'T501',ts:'999'},{route:'212',ts:'501'}];
const cases=[
  ['320',['320']], // colisión real: recorrido 320 / TS 320 del 121
  ['TS 320',['121']],['ts:320',['121']],['TS-320',['121']],
  ['ts1011c',['421c','421c2']],['1011C',['421c','421c2']],
  ['T469',['G09']],['t469',['G09']],[' TS 469 ',['G09']],[' 469 ',['G09']],
  ['t1011C',['421c','421c2']],['T501',['T501']],['TS 501',['212']],
  ['T 469',[]],['T469!',[]],['T46',[]],
  ['421C',['421c']],[' 444 ',['320']],['X1',['X1']],
  ['TS 1011',[]],['TS 1011 c',[]],['TS 1011c!',[]],['TS X1',[]],['missing',[]],['',[]]
];
for(const [query,expected] of cases)assert.deepEqual(find(routes,query).map(r=>r.route),expected,query);
console.log('PO: búsqueda TS exacta, variantes, duplicados y prioridad de recorrido verificados.');
