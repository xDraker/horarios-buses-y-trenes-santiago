// Pruebas de regresión de funciones de horarios, sin modificar la aplicación.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function extract(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, 'No se encontró el bloque: ' + start);
  return source.slice(from, to);
}

const code = [
  extract('const SANTIAGO_TZ', 'function activeServices'),
  extract('function activeServices', 'function dateLabel'),
  extract('function stationHasRoute', 'function routeMeta'),
  extract('function arrivalRouteMatches', 'function arrivalOptions'),
  extract('// Salidas programadas desde', 'async function renderTrainArrivals')
].join('\n');

const weekdays = {
  sunday: '1', monday: '1', tuesday: '1', wednesday: '1',
  thursday: '1', friday: '1', saturday: '1'
};
const gtfs = {
  calendar: [{
    service_id: 'S1',
    start_date: '20260101',
    end_date: '20261231',
    ...weekdays
  }],
  exceptions: [{ service_id: 'S1', date: '20261225', exception_type: '2' }],
  stops: [['stop-1', 'EST1','Nos'],['stop-2','EST2','Alameda']],
  trips: [
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 85800, 1, 1], [1, 86400, 86400, 1, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 87600, 1, 1], [1, 88200, 88200, 1, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 21600, 1, 1], [1, 22200, 22200, 1, 1]]],
    ['MTN', 'S1', 'Nos', 0, [[0, 0, 22000, 1, 1], [1, 22600, 22600, 1, 1]]],
    ['MTR', 'S1', 'Rancagua', 0, [[0, 0, 23000, 1, 1], [1, 23600, 23600, 1, 1]]]
  ]
};

const api = new Function('gtfs', code +
  ';return {santiagoNow,shiftDate,activeServices,upcomingDepartures,dailyDepartures,dailyStationLines,stationHasRoute};'
)(gtfs);

// Hora de Santiago en verano (UTC-3) e invierno (UTC-4).
assert.deepEqual(
  api.santiagoNow(new Date('2026-12-02T03:30:00Z')),
  { date: '2026-12-02', seconds: 1800 }
);
assert.deepEqual(
  api.santiagoNow(new Date('2026-07-02T03:30:00Z')),
  { date: '2026-07-01', seconds: 84600 }
);

// Cambios de mes y año.
assert.equal(api.shiftDate('2026-03-01', -1), '2026-02-28');
assert.equal(api.shiftDate('2026-01-01', -1), '2025-12-31');

// Calendario semanal y excepción de servicio.
assert.ok(api.activeServices('2026-12-02').has('S1'));
assert.ok(!api.activeServices('2026-12-25').has('S1'));

// Los horarios GTFS superiores a 24:00 continúan después de medianoche.
const afterMidnight = api.upcomingDepartures(
  'EST1', 'metro', '2026-12-03', 600, 10
).map(row => row.departure);
assert.equal(afterMidnight[0], 1200);
assert.ok(afterMidnight.includes(21600));
assert.ok(!afterMidnight.includes(-600));

// Respeta el límite solicitado de resultados.
assert.equal(
  api.upcomingDepartures('EST1', 'metro', '2026-12-02', 0, 2).length,
  2
);

// La detección de rutas no falla con estaciones nulas.
const metro = { key: 'X', routes: ['L1', 'L5'] };
const nos = { key: 'Y', routes: ['MTN'] };
assert.ok(api.stationHasRoute(metro, 'L1'));
assert.ok(!api.stationHasRoute(metro, 'MTN'));
assert.ok(api.stationHasRoute(nos, 'MTN'));
assert.ok(!api.stationHasRoute(null, 'L1'));

for(const [mode,route] of [['metro','L1'],['tren','MTN'],['rancagua','MTR']]){
  const rows=api.upcomingDepartures('EST1',mode,'2026-12-02',0,10);
  assert.ok(rows.length>0);
  assert.ok(rows.every(row=>row.trip[0]===route));
}
// Un tren que termina en la estación no es una salida, aunque permita subir.
for(const [mode,route] of [['metro','L1'],['tren','MTN'],['rancagua','MTR']]){
  assert.equal(api.upcomingDepartures('EST2',mode,'2026-12-02',0,10).length,0);
  gtfs.trips.push([route,'S1','Nos',1,[[1,24000,24000,1,1],[0,24600,24600,1,1]]]);
  const rows=api.upcomingDepartures('EST2',mode,'2026-12-02',0,10);
  assert.ok(rows.length>0);
  assert.ok(rows.every(row=>row.direction==='Nos'));
}
// Día civil completo: incluye madrugada del servicio anterior, excluye mañana.
assert.deepEqual(api.dailyDepartures('EST1','metro','2026-12-02').map(r=>r.departure),[1200,21600,85800]);
assert.equal(api.dailyDepartures('EST1','metro','2026-12-25').length,1);
assert.equal(api.dailyDepartures('EST1','tren','2026-12-02').length,1);
assert.equal(api.dailyDepartures('EST1','rancagua','2026-12-02').length,1);
assert.deepEqual(api.dailyStationLines({routes:['L6','L1','MTN','L1']},'metro'),['L1','L6']);
assert.deepEqual(api.dailyStationLines({routes:['L6','MTN','MTR']},'tren'),['MTN']);
assert.deepEqual(api.dailyStationLines({routes:['L6','MTN','MTR']},'rancagua'),['MTR']);
console.log('app-logic: OK');

// Verificar los datos publicados de Rancagua, no solo los ejemplos sintéticos.
const published=JSON.parse(fs.readFileSync(path.join(__dirname,'..','gtfs-data.json'),'utf8'));
if(published.routes.some(r=>r.id==='MTR')){
  const real=new Function('gtfs',code+';return {upcomingDepartures};')(published);
  const station=published.stations.find(s=>s.routes.includes('MTR')&&s.key==='EL');
  assert.ok(station);
  const rows=real.upcomingDepartures(station.key,'rancagua',published.feedStart,0,100);
  assert.ok(rows.length>0,'Estación Central debe tener salidas de Rancagua');
  assert.ok(rows.every(r=>r.trip[0]==='MTR'));
}
