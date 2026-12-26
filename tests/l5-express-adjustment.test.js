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
  const counts={Roja:0,Verde:0},delays={Roja:[],Verde:[]};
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
      if(prev){assert.deepEqual(r.slice(3),prev.slice(3));assert.equal(r[2]-r[1],prev[2]-prev[1]);assert.ok(r[1]>=prev[1]);}
    }
    delays[color].push(t[4].at(-1)[1]-old[4].at(-1)[1]);
  }
  assert.ok(counts.Roja>0&&counts.Verde>0);
  const once=copy(feed);
  assert.equal(adapt(feed),'official');
  assert.deepEqual(feed,once,'no double adjustment');
  console.log('L5:',counts, 'delay range',Object.fromEntries(Object.entries(delays).map(([k,v])=>[k,[Math.min(...v),Math.max(...v)]])));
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
const official=copy(corrected);official.trips.forEach(t=>{if(t[8])t.pop();});const officialBefore=copy(official);
assert.equal(adapt(official),'official');assert.deepEqual(official,officialBefore);
const actual=read('../gtfs-data.json');
if(actual.version==='V173.20261226'){
  const trial=copy(actual);
  if(adapt(trial)==='official'){assert.deepEqual(trial,actual);console.log('V173 officially corrected');process.exit(0);}
  const all=check(actual);
  const adjusted=all.trips.filter(t=>t[8]);
  assert.equal(adjusted.length,512);
  assert.equal(all.trips.filter((t,i)=>JSON.stringify(t)===JSON.stringify(actual.trips[i])).length,11535);
}
console.log('Temporal L5: pattern guards, no partial change, exact source data unchanged, estimated trips only.');
