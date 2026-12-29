const assert=require('node:assert/strict');
const fs=require('node:fs'),zlib=require('node:zlib');
const source=fs.readFileSync('app.js','utf8');
function extract(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  const line=source.slice(start).split('\n')[0];
  return line.endsWith('}')?line:source.slice(start,source.indexOf('\n}',start)+2);
}
const helper=['redtsNorm','redtsServiceCode','redtsDayKey','identifyRedtsServiceHeader','redtsAnnexColumns','redtsAnnexIdentity','mergeRedtsAnnex1','poSpecialGroups'];
const headerMap=source.slice(source.indexOf('const REDTS_SERVICE_HEADERS='),source.indexOf('function identifyRedtsServiceHeader'));
const f=new Function(headerMap+'\nconst poDayInfo=date=>({day:date==="2027-01-01"?"Domingo y Festivos":date==="2027-01-09"?"Sábado":"Laboral"});\n'+helper.map(extract).join('\n')+'\nreturn {'+helper.join(',')+'}')();
// Congelar sólo los registros de los casos verificados: futuros PO válidos
// no deben fallar porque cambien las horas de un servicio.
const frozen=require('./fixtures/redts-annex1-estival-20261229.json');
const {ordinary,special}=frozen;
const read=r=>r.map(c=>c.v);
const values=sheet=>sheet.rows.slice(2).map(read);
const code=(r,c)=>String(r[1]).toUpperCase()===c;
const actual='2026-12-29',groups=f.poSpecialGroups(special,actual);
const merged=f.mergeRedtsAnnex1(ordinary,groups,actual);
assert.ok(merged.groups.length);
const original=values(ordinary),rows=values(merged.sheet);
const by=(data,c,d='Laboral')=>data.filter(r=>code(r,c)&&r[3]===d);
assert.ok(by(rows,'410').every(r=>r[0]===5));
assert.ok(by(original,'410').every(r=>r[0]===8));
assert.deepEqual(by(rows,'F05'),by(original,'F05')); // no Anexo 1 de F05 en este ZIP
assert.deepEqual(by(rows,'211'),by(original,'211')); // unidad no incluida
assert.equal(by(rows,'F03').find(r=>r[2]==='Ida')[6],'23:30:00');
assert.equal(by(original,'F03').find(r=>r[2]==='Ida')[6],'23:40');
assert.deepEqual(rows.filter(r=>r[3]!=='Laboral'),original.filter(r=>r[3]!=='Laboral'));
assert.ok(by(rows,'B07').some(r=>r[0]===3));
assert.ok(by(rows,'B07').some(r=>r[0]===8)); // variante TS 807y no confirmada
assert.ok([...merged.sources.values()].some(v=>v.kind==='no-confirmado'&&v.unit==='8'));
assert.equal(f.mergeRedtsAnnex1(ordinary,f.poSpecialGroups(special,'2027-01-09'),'2027-01-09').sheet,ordinary);
assert.deepEqual(values(ordinary),original);
const festive=f.mergeRedtsAnnex1(ordinary,f.poSpecialGroups(special,'2027-01-01'),'2027-01-01');
assert.ok([...festive.sources.keys()].every(r=>read(r)[3]==='Domingo'));
assert.deepEqual(values(festive.sheet).filter(r=>r[3]!=='Domingo'),original.filter(r=>r[3]!=='Domingo'));
const make=r=>r.map(v=>({v}));
const fixture={rows:[ordinary.rows[0],ordinary.rows[1],...[['2','X1','Ida','Laboral',1,'08:00','10:00'],['2','X1','Ida','Laboral',2,'15:00','18:00'],['2','X1','Ret','Laboral',1,'08:00','22:00'],['2','X1','Ida','Sábado',1,'08:00','22:00'],['2','X1c','Ida','Laboral',1,'08:00','22:00']].map(make)]};
const broad={annex1:[[2,' x1 ','Ida','Laboral',1,'09:00','11:00']]};
const narrow={annex1:[[2,'X1','Ida','Laboral',1,'09:30','11:30']]};
const candidate=f.mergeRedtsAnnex1(fixture,[broad,narrow],actual);
assert.deepEqual(values(candidate.sheet),[narrow.annex1[0],...values(fixture).slice(2)]);
assert.deepEqual(values(fixture).slice(0,2).map(r=>r[4]),[1,2]);
// Los siete campos se alinean por encabezado, no por posición ordinaria.
const order=[5,0,6,2,4,3,1], permute=r=>order.map(i=>r[i]);
const rearranged={rows:fixture.rows.map(permute)};
const reordered=f.mergeRedtsAnnex1(rearranged,[narrow],actual);
assert.deepEqual(values(reordered.sheet),values(candidate.sheet).map(permute));
const unknown={rows:[fixture.rows[0],fixture.rows[1].map((c,i)=>i===0?{v:'desconocido'}:c),...fixture.rows.slice(2)]};
assert.equal(f.mergeRedtsAnnex1(unknown,[narrow],actual).unsupported,true);
assert.equal(f.mergeRedtsAnnex1(unknown,[narrow],actual).sheet,unknown);
// Vigilar también los datos de cada publicación, sin exigir horas históricas.
const liveOrdinary=JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync('redts-data.json.gz.b64','utf8').trim(),'base64'))).sheets[0];
const liveSpecial=JSON.parse(zlib.gunzipSync(fs.readFileSync('po-special-data.json.gz')));
const liveGroups=f.poSpecialGroups(liveSpecial,actual);
const liveMerged=f.mergeRedtsAnnex1(liveOrdinary,liveGroups,actual);
assert.equal(f.mergeRedtsAnnex1(liveOrdinary,[],'2099-01-01').sheet,liveOrdinary);
assert.deepEqual(values(liveMerged.sheet).filter(r=>r[3]!=='Laboral'),values(liveOrdinary).filter(r=>r[3]!=='Laboral'));
console.log('Anexo 1: datos reales, 410 U8→U5, F03, F05 y 211 sin cambios, B07 ambiguo, festivos, tramos, día/sentido, prioridad, columnas reordenadas y restauración exacta.');
