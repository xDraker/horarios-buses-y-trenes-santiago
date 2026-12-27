const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function extract(name) {
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  const end=source.indexOf('\n}',start);
  assert.ok(end>start,name);
  return source.slice(start,end+2);
}
const run=new Function("const shiftDate=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10); let mode; const document={getElementById:()=>({get value(){return mode}})};\n"+
  ['poHoliday','poDayInfo','busDayTypeIndex','busHolidayNote','busDepartureField'].map(extract).join('\n')+
  "\nreturn {busDayTypeIndex,busHolidayNote,busDepartureField,setMode:v=>{mode=v;}};")();
for(const [d,index,first,last,holiday] of [
 ['2026-12-24',0,3,4,''],['2026-12-25',2,6,8,'Navidad'],
 ['2026-12-26',1,5,7,''],['2026-12-27',2,6,8,''],
 ['2027-01-01',2,6,8,'Año Nuevo'],['2027-01-02',1,5,7,''],['2027-01-03',2,6,8,''],['2027-01-04',0,3,4,''],
 ['2027-03-26',2,6,8,'Viernes Santo'],['2027-03-27',2,6,8,'Sábado Santo']
]){
 assert.equal(run.busDayTypeIndex(d),index,d);
 run.setMode('first');assert.equal(run.busDepartureField(d),first,d);
 run.setMode('last');assert.equal(run.busDepartureField(d),last,d);
 if(holiday)assert.ok(run.busHolidayNote(d).includes(holiday)&&run.busHolidayNote(d).includes('estimados de domingo y festivos'));
 else assert.equal(run.busHolidayNote(d),'',d);
}
console.log('Anexo 1: campos de inicio y término de Laboral/Sábado/Domingo y Festivos; Navidad y Año Nuevo preservados.');
