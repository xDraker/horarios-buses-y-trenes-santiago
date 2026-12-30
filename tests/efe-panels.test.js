const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const start=source.indexOf('let efeFeed=null;');
const end=source.indexOf('function panelStation(',start);
assert.ok(start>=0&&end>start,'No se encontró la sección pura de EFE');
const code=source.slice(start,end);
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const api=new Function('norm',code+';return {validEfe,efeRows,efeFor,efeName,set:f=>efeFeed=f};')(norm);
const trip={origin:'Estación Central',destination:'Buin',stops:[{station:'Estación Central',arrival:null,departure:'09:45'},{station:'Buin',arrival:'10:12',departure:null}]};
const feed={source:'EFE',schemaVersion:1,date:'2026-12-05',tripCount:1,trips:[trip]};
assert.ok(api.validEfe(feed));api.set(feed);
assert.equal(api.efeRows('Estación Central',feed.date,0,10)[0].direction,'Buin');
assert.equal(api.efeRows('Buin',feed.date,0,10).length,0);
assert.equal(api.efeRows('Estación Central','2026-12-06',0,10).length,0);
assert.equal(api.efeFor('metro',feed.date),false);
assert.equal(api.efeName('Alameda'),'Estación Central');
assert.equal(api.validEfe({...feed,tripCount:2}),false);
console.log('EFE panel tests passed');

// Coverage reads the actual timetable, not the handset's current date.
// The small footer request and the rail panels share one validated response.
const clock=require('../transit-clock.js'); // installs the shared TransitClock
function definition(name){
 const at=source.indexOf('function '+name+'(');
 assert.ok(at>=0,name);
 return source.slice(at,source.indexOf('\n}',at)+2);
}
const today=structuredClone(feed);today.fetchedAt='2026-12-05T01:34:09-03:00';
const tomorrow={...today,date:'2026-12-06',fetchedAt:'2026-12-06T01:05:09-03:00'};
function documentFor(responses){
 const el={textContent:'EFE: pendiente de consultar.'};let requests=0;
 const page=new Function('$','fetch','validEfe','santiagoNow','formatTime',
  'let efeFeed=null,efeRequest=null;'+['feedDateLabel','showEfeCoverage','loadEfe'].map(definition).join('\n')+';return {loadEfe};'
 )(id=>{assert.equal(id,'efeFeedCoverage');return el;},async()=>{
  const data=responses[requests++];return data?{ok:true,json:async()=>data}:{ok:false,status:503};
 },api.validEfe,globalThis.TransitClock.santiagoNow,globalThis.TransitClock.formatTime);
 return {el,page,requests:()=>requests};
}
(async()=>{
 const first=documentFor([today]);
 await Promise.all([first.page.loadEfe(),first.page.loadEfe()]);
 assert.equal(first.requests(),1);
 assert.equal(first.el.textContent,'EFE: horarios para 05/12/2026 · consulta 05/12/2026 01:34 h');
 // New document after the daily timetable update.
 const next=documentFor([tomorrow]);await next.page.loadEfe();
 assert.equal(next.el.textContent,'EFE: horarios para 06/12/2026 · consulta 06/12/2026 01:05 h');
 const retry=documentFor([null,tomorrow]);await retry.page.loadEfe();
 assert.equal(retry.el.textContent,'EFE: datos no disponibles.');
 await retry.page.loadEfe();
 assert.match(retry.el.textContent,/06\/12\/2026/);
 const invalid=documentFor([{...today,date:'2026-02-30'}]);await invalid.page.loadEfe();
 assert.equal(invalid.el.textContent,'EFE: datos no disponibles.');
 const noTimestamp=documentFor([{...today,fetchedAt:'invalid'}]);await noTimestamp.page.loadEfe();
 assert.equal(noTimestamp.el.textContent,'EFE: horarios para 05/12/2026');
 console.log('EFE footer: real date, next daily timetable, shared request, failed/invalid source, optional consulted timestamp.');
})().catch(error=>{console.error(error);process.exitCode=1;});
