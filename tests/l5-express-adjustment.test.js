const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,file),'utf8'));
const src=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const start=src.indexOf('function adaptL5Express(');
const adapt=new Function(src.slice(start,src.indexOf('\n}',start)+2)+';return adaptL5Express;')();
const fixture=read('fixtures/l5-v173-express.json');
const copy=structuredClone;
function check(original){
  const feed=copy(original), result=adapt(feed);
  assert.equal(result,'estimated');
  assert.equal(feed.trips.length,original.trips.length);
  assert.deepEqual(feed.stops,original.stops);
  const counts={Roja:0,Verde:0},addedByStation={},removedByStation={};
  let retained=0;
  for(let i=0;i<feed.trips.length;i++){
    const old=original.trips[i],t=feed.trips[i];
    if(old[0]!=='L5'||!old[7]){assert.deepEqual(t,old);continue;}
    const color=/Ruta (Roja|Verde)/.exec(t[2])[1];
    counts[color]++;
    assert.deepEqual(t.slice(0,4),old.slice(0,4));
    assert.deepEqual(t.slice(5,8),old.slice(5,8));
    assert.equal(t[8],'L5-2026-12-14-estimado');
    assert.deepEqual(t[4][0],old[4][0],'origin time preserved');
    const names=t[4].map(r=>feed.stops[r[0]][2]);
    assert.equal(names.includes('Pedrero'),color==='Roja');
    assert.equal(names.includes('Mirador'),color==='Verde');
    assert.ok(names.includes('Camino Agrícola'));
    for(let j=0;j<t[4].length;j++){
      const r=t[4][j];
      assert.ok(r[1]<=r[2]);
      if(j)assert.ok(t[4][j-1][2]<r[1]);
      const prev=old[4].find(x=>x[0]===r[0]);
      if(prev){
        assert.deepEqual(r,prev,'retained stop is byte-for-byte identical: '+feed.stops[r[0]][2]);
        retained++;
      }else{
        const station=feed.stops[r[0]][2];
        assert.ok((color==='Roja'?['Pedrero']:['Mirador','Camino Agrícola']).includes(station));
        assert.equal(r[5],'L5-2026-12-14-estimado');
        addedByStation[station]=(addedByStation[station]||0)+1;
      }
    }
    for(const row of old[4]){
      if(t[4].some(r=>r[0]===row[0]))continue;
      const station=feed.stops[row[0]][2];
      assert.equal(station,color==='Roja'?'Mirador':'Pedrero');
      removedByStation[station]=(removedByStation[station]||0)+1;
    }
    assert.deepEqual(t[4].at(-1),old[4].at(-1),'terminal time preserved');
  }
  assert.ok(counts.Roja>0&&counts.Verde>0);
  const once=copy(feed);
  assert.equal(adapt(feed),'estimated');
  assert.deepEqual(feed,once,'no double adjustment');
  console.log('L5:',counts,'retained unchanged',retained,'added',addedByStation,'removed',removedByStation);
  return once;
}
const corrected=check(fixture);
for(const newVersion of ['V171.20261114','V174.test']){
 const future={...copy(fixture),version:newVersion};const before=copy(future);
 assert.equal(adapt(future),'not-applicable');assert.deepEqual(future,before);
}
const inconsistent=copy(fixture);inconsistent.trips.find(t=>t[7])[2]='Cambio desconocido';
const before=copy(inconsistent);assert.equal(adapt(inconsistent),'unverified');assert.deepEqual(inconsistent,before);
const noReference=copy(fixture);noReference.trips=noReference.trips.filter(t=>t[7]);const noRefBefore=copy(noReference);
assert.equal(adapt(noReference),'unverified');assert.deepEqual(noReference,noRefBefore);
const short=copy(fixture);short.trips.find(t=>t[7])[4].forEach((r,i)=>{r[1]=r[2]=i+1;});
const shortBefore=copy(short);assert.equal(adapt(short),'unverified');assert.deepEqual(short,shortBefore,'insufficient anchor interval cannot shift original times');
const official=copy(corrected);official.trips.forEach(t=>{if(t[8])t.pop();t[4].forEach(r=>{if(r[5]==='L5-2026-12-14-estimado')r.pop();});});const officialBefore=copy(official);
assert.equal(adapt(official),'official');assert.deepEqual(official,officialBefore);
const actual=read('../gtfs-data.json');
if(actual.version==='V173.20261226'){
  const trial=copy(actual);
  if(adapt(trial)==='official'){assert.deepEqual(trial,actual);console.log('V173 officially corrected');process.exit(0);}
  const all=check(actual);
  const adjusted=all.trips.filter(t=>t[8]);
  assert.equal(adjusted.length,512);
  assert.equal(adjusted.flatMap(t=>t[4]).filter(r=>r[5]==='L5-2026-12-14-estimado').length,767);
  assert.equal(all.trips.filter((t,i)=>JSON.stringify(t)===JSON.stringify(actual.trips[i])).length,11535);
}
console.log('Temporal L5: pattern guards, no partial change, exact source data unchanged, only added stops estimated; original times retained.');

const warningStart=src.indexOf('function l5AdjustmentNotice(');
const disclosureStart=src.indexOf('function operationalDisclosure(');
const warning=new Function('gtfs','expressAvailable','const operationalDisclosureState=new Map();'+src.slice(disclosureStart,src.indexOf('\n}',disclosureStart)+2)+src.slice(warningStart,src.indexOf('\n}',warningStart)+2)+';return l5AdjustmentNotice;');
for(const adjustment of ['estimated','unverified','official','not-applicable']){
 for(const expressDay of [true,false]){
  const note=warning({l5ExpressAdjustment:adjustment},()=>expressDay);
  for(const station of actual.stations.filter(s=>s.routes.includes('L5'))){
   const affected=['Pedrero','Mirador','Camino Agrícola'].includes(station.name);
   assert.equal(Boolean(note('2026-12-28',station)),affected&&expressDay&&['estimated','unverified'].includes(adjustment),station.name);
  }
 }
}
