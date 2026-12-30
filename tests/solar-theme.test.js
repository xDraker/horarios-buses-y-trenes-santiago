const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../theme.js'),'utf8');
const solar=vm.runInNewContext(source+';SolarTheme');
// USNO Complete Sun and Moon Data for One Day, coordinates -33.45,-70.6667.
// https://aa.usno.navy.mil/api/rstt/oneday?date=2026-12-30&coords=-33.45,-70.6667&tz=-3
// Values obtained 30 Dec 2026, rounded to the minute by USNO.
const dates=[
  ['2026-12-30','-03:00','06:35','20:55'],
  ['2027-06-21','-04:00','07:47','17:42'],
  ['2027-03-20','-03:00','07:46','19:54'],
  ['2027-09-23','-03:00','07:31','19:40'],
  ['2028-02-29','-03:00','07:31','20:19']
];
for(const [date,offset,rise,set] of dates){
  const wantRise=Date.parse(date+'T'+rise+':00'+offset),wantSet=Date.parse(date+'T'+set+':00'+offset);
  const {sunrise,sunset}=solar.state(Date.parse(date+'T12:00:00'+offset));
  // A one-minute tolerance covers reference rounding and standard refraction.
  assert.ok(Math.abs(sunrise-wantRise)<=60000,date+' sunrise');
  assert.ok(Math.abs(sunset-wantSet)<=60000,date+' sunset');
  assert.equal(solar.state(sunrise-1).theme,'dark');
  assert.equal(solar.state(sunrise).theme,'light');
  assert.equal(solar.state(sunset-1).theme,'light');
  assert.equal(solar.state(sunset).theme,'dark');
  assert.equal(solar.state(sunrise-1).next,sunrise);
  assert.equal(solar.state(sunrise).next,sunset);
  assert.ok(solar.state(sunset).next>sunset);
  assert.equal(solar.state(solar.state(sunset).next).theme,'light');
  console.log(date, new Date(sunrise).toISOString(),new Date(sunset).toISOString());
}
// Santiago day, not UTC midnight nor host timezone. Sunset at the end of
// the local date can occur after midnight UTC; both instants remain dark.
const before=solar.state(Date.parse('2027-01-01T02:59:59Z'));
const after=solar.state(Date.parse('2027-01-01T03:00:01Z'));
assert.equal(before.theme,'dark');assert.equal(after.theme,'dark');
assert.notEqual(before.sunrise,after.sunrise);assert.equal(before.next,after.sunrise);
console.log('Solar: USNO five dates, boundaries, leap day, Santiago midnight.');

// SHOA, Diagrama de Luz y Oscuridad, Santiago, tabla Sol.
// https://www.shoa.cl/php/luzyobscuridad.php?idioma=es#ancla
// Consultado el 30/12/2026. La tabla expresa Santiago en UTC-4 fijo,
// incluso en verano. Los instantes se comparan en UTC, no por hora de reloj.
const shoaDates=[
  ['2026-03-20','06:46','18:53','07:46','19:53'],
  ['2026-06-21','07:46','17:42','07:46','17:42'],
  ['2026-09-22','06:32','18:39','07:32','19:39'],
  ['2026-12-30','05:35','19:55','06:35','20:55']
];
const santiagoTime=new Intl.DateTimeFormat('en-GB',{
  timeZone:'America/Santiago',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
for(const [date,rise,set,localRise,localSet] of shoaDates){
  const referenceRise=Date.parse(date+'T'+rise+':00-04:00');
  const referenceSet=Date.parse(date+'T'+set+':00-04:00');
  assert.equal(santiagoTime.format(referenceRise),localRise,date+' SHOA hora local orto');
  assert.equal(santiagoTime.format(referenceSet),localSet,date+' SHOA hora local ocaso');
  const {sunrise,sunset}=solar.state(Date.parse(date+'T12:00:00-04:00'));
  const riseDiff=Math.abs(sunrise-referenceRise),setDiff=Math.abs(sunset-referenceSet);
  assert.ok(riseDiff<=60000,date+' SHOA orto: '+riseDiff+'ms');
  assert.ok(setDiff<=60000,date+' SHOA ocaso: '+setDiff+'ms');
  console.log(date,'SHOA',Math.round(riseDiff/1000)+'s',Math.round(setDiff/1000)+'s');
}
console.log('Solar: SHOA four dates, fixed UTC-4, offline cross-check.');
