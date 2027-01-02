#!/usr/bin/env bash
# Historical schedules must not depend on the feed published on the day CI runs.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
export NODE_PATH="$root/node_modules${NODE_PATH:+:$NODE_PATH}"
fixture_sha=ec9a30229694317b97e1ef940216455604284c9c
lab="$(mktemp -d)"
server_pid=
cleanup() {
  if [[ -n "$server_pid" ]]; then kill "$server_pid" 2>/dev/null || true; wait "$server_pid" 2>/dev/null || true; fi
  rm -rf "$lab"
}
trap cleanup EXIT

start_server() {
  python -m http.server 4173 --bind 127.0.0.1 --directory "$1" > /tmp/horarios-http.log 2>&1 &
  server_pid=$!
  for attempt in $(seq 1 30); do
    if curl --silent --fail http://127.0.0.1:4173/ >/dev/null; then return; fi
    sleep 1
  done
  echo 'No se pudo iniciar el servidor de pruebas' >&2
  exit 1
}
stop_server() {
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  server_pid=
}

# The commit contains the V171 feed, PO and Excel sheets used in the December
# assertions. Fetch from this repository only, not from live data providers.
if ! git cat-file -e "$fixture_sha^{commit}" 2>/dev/null; then
  git fetch --no-tags --depth=1 origin "$fixture_sha"
fi
git archive HEAD | tar -x -C "$lab"
for source in gtfs-data.json gtfs-source.json bus-data.json.gz po-data.json efe-trips.json data.json redts-data.json.gz.b64 redts-first-departures.json.gz.b64 gtfs-data.json.gz.b64; do
  git show "$fixture_sha:$source" > "$lab/$source"
done
# Historical regression fixtures represent the original ordinary timetable.
# Special overlays are tested separately with the current real-source fixture.
python - "$lab" <<'PYFIXTURE'
from pathlib import Path
import gzip,sys
Path(sys.argv[1],'po-special-data.json.gz').write_bytes(gzip.compress(b'{"schema":1,"packages":[]}',mtime=0))
PYFIXTURE
echo "Regresiones históricas: aplicación candidata con datos congelados en $fixture_sha"
start_server "$lab"
(
  cd "$lab"
  for test in frontend-accessibility arrivals-accessibility-browser arrival-aliases-browser arrival-circular-browser red-destination-audit-browser rail-geo-browser gtfs-startup-browser visitor-counter-browser browser-smoke redts-service-search-browser excel-table-semantics-browser planner-alternatives-browser transit-clock-browser metro-last-train-browser transport-microcopy-browser contrast-legibility-browser mobile-navigation-browser metro-christmas bus-christmas po-estimate-note-browser po-nearby-browser scheduled-window-browser; do
    node "tests/$test.test.js"
  done
)
stop_server

# Separately test the actual current feed and responsive UI. Do not hide
# missing coverage or invalid production data by substituting the fixture.
echo 'Regresiones con fuentes actuales, sin reemplazar archivos del checkout'
start_server "$root"
node tests/current-gtfs-browser.test.js
node tests/nearby-location-browser.test.js
node tests/metro-line-badges-browser.test.js
node tests/pc8-arrival-browser.test.js
node tests/po-special-browser.test.js
node tests/bus-exact-search-browser.test.js
node tests/l5-express-browser.test.js
node tests/frontend-audit2-browser.test.js
node tests/newyear-notices-browser.test.js
for engine in chromium firefox webkit; do
  TEST_ENGINE="$engine" node tests/solar-theme-browser.test.js
  TEST_ENGINE="$engine" node tests/notices-browser.test.js
  TEST_ENGINE="$engine" EVIDENCE_DIR=/tmp/frontend-audit-evidence node tests/offline-download-browser.test.js
  TEST_ENGINE="$engine" EVIDENCE_DIR=/tmp/frontend-audit-evidence node tests/frontend-audit-regression.test.js
done
