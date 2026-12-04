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
  stops: [['stop-1', 'EST1']],
  trips: [
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 85800, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 87600, 1]]],
    ['L1', 'S1', 'Dirección', 0, [[0, 0, 21600, 1]]],
    ['MTN', 'S1', 'Nos', 0, [[0, 0, 22000, 1]]],
    ['MTR', 'S1', 'Rancagua', 0, [[0, 0, 23000, 1]]]
  ]
};

const api = new Function('gtfs', code +
  ';return {santiagoNow,shiftDate,activeServices,upcomingDepartures,stationHasRoute};'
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
console.log('app-logic: OK');
