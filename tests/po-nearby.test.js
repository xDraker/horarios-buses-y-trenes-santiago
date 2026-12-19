const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const helper=app.match(/function poNearbyStopLabel\(code,name\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(helper);
const format=new Function(helper+';return poNearbyStopLabel')();
for(const [code,raw,expected] of [
  ['PC7','PC7-Av. Pedro de Valdivia / esq. Avenida Pocuro','PC7 · Av. Pedro de Valdivia / esq. Avenida Pocuro'],
  ['PC495','pc495 — Parada 2 / (M) Inés de Suarez','PC495 · Parada 2 / (M) Inés de Suarez'],
  ['PC7','PC70 - Otra referencia','PC7 · PC70 - Otra referencia'],
  ['PC7','Avenida PC7','PC7 · Avenida PC7'],
  ['PC7','PC7','PC7 · Paradero'],
  ['PC7','PC7-','PC7 · Paradero'],
  ['PC7',null,'PC7 · Paradero']
])assert.equal(format(code,raw),expected);
assert.match(app,/label:poNearbyStopLabel\(x.code,x.name\)/);
console.log('PO: se eliminan solo prefijos duplicados; se preserva el nombre.');
