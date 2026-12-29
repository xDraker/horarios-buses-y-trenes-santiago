from datetime import date
import json
import unittest
from backend.alerts import LINES, METRO, NoticeCache, metro_notices, red_notices, red_status


def metro(closed=False):
    return json.dumps({key: {"estado": "1", "estaciones": [
        {"codigo": str(i), "nombre": "Estación " + str(i), "estado": "2" if closed and key == "l1" and i == 0 else "1", "descripcion": "Sin detención"} for i in range(count)
    ]} for key, count in LINES.items()})


def row(*cells):
    return "<tr>" + "".join("<td>" + x + "</td>" for x in cells) + "</tr>"


RED_FIXTURE = "<table>" + row("Fecha","Recorrido","Dirección","Comunas afectadas","Descripción","Enlace") + row("29 Dic 2026 - Hasta que terminen las obras","211","Ida","Santiago","Desvío","<a href='/estado-del-servicio/desvios/211/'>Ver</a>") + "</table><table>" + row("Línea","Estado","Incidencias") + row("MetroTren Nos","Sin alteraciones","") + "</table>"


class AlertTests(unittest.TestCase):
    def test_metro_complete_and_incident(self):
        self.assertEqual(metro_notices(metro()), [])
        record = metro_notices(metro(True))[0]
        self.assertEqual(record["detail"], "Sin detención")
        self.assertEqual(record["status"], "active")
        with self.assertRaises(ValueError):
            metro_notices("{}")
        partial = json.loads(metro())
        partial["l1"]["estaciones"].pop()
        with self.assertRaises(ValueError):
            metro_notices(json.dumps(partial))

    def test_red_dates_and_nos(self):
        day = date(2026, 12, 29)
        rows, nos = red_notices(RED_FIXTURE, day)
        self.assertEqual(rows[0]["status"], "published")
        self.assertEqual(nos["state"], "Sin alteraciones")
        self.assertEqual(red_status("01 Dic 2026 - 28 Dic 2026",day),"scheduled-ended")
        self.assertEqual(red_status("30 Dic 2026 - 31 Dic 2026",day),"upcoming")
        self.assertEqual(red_status("01 Dic 2026 - 30 Dic 2026",day),"active")
        self.assertEqual(red_status("sin fecha",day),"unconfirmed")
        with self.assertRaises(ValueError):
            red_notices("<html>error</html>",day)

    def test_cached_failure_and_confirmed_resolution(self):
        calls=[]
        current=[metro(True)]
        def fetch(url):
            calls.append(url)
            if url != METRO:
                return RED_FIXTURE
            if current[0] is None:
                raise TimeoutError()
            return current[0]
        cache = NoticeCache(fetch)
        first = cache.snapshot()
        self.assertEqual(len(first["metro"]["notices"]),1)
        self.assertEqual(cache.snapshot(),first)
        self.assertEqual(len(calls),2)
        current[0]=None
        cache.attempt["metro"]-=121
        stale=cache.snapshot()["metro"]
        self.assertEqual(stale["status"],"stale")
        self.assertEqual(stale["notices"][0]["status"],"active")
        current[0]=metro()
        cache.attempt["metro"]-=121
        resolved=cache.snapshot()["metro"]
        self.assertEqual(resolved["notices"][0]["status"],"resolved")
        self.assertIn("resolvedAt",resolved["notices"][0])
        self.assertEqual(resolved["notices"][0]["observedAt"],first["metro"]["notices"][0]["observedAt"])

    def test_http_contract_and_cors(self):
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from backend import main
        payload = {"schema":1,"metro":{"status":"unavailable","notices":[]},"red":{"status":"unavailable","notices":[]}}
        with patch.object(main.notices, "snapshot", return_value=payload):
            response = TestClient(main.app).get("/api/notices", headers={"Origin":"https://horariosbustrenmetrostgo.runs-on.dev"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), payload)
        self.assertEqual(response.headers["access-control-allow-origin"], "https://horariosbustrenmetrostgo.runs-on.dev")
