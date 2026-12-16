"""Diagnostic only: no production integration, no token logging."""
import base64
import json
import re
import sys
import unittest
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = "https://www.red.cl"
PAGE = "/planifica-tu-viaje/cuando-llega/"
API = "/predictorPlus/prediccion"

def token_from_page(html):
    match = re.search(r"\$jwt\s*=\s*'([^']+)'", html)
    if match:
        value = match.group(1)
        return base64.b64decode(value + "=" * (-len(value) % 4)).decode()
    match = re.search(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", html)
    if match:
        return match.group()
    raise ValueError("No public predictor token found")

def request(path, params, referer=None, *, timeout=20):
    headers = {"User-Agent": "Mozilla/5.0", "Accept": "application/json,text/html"}
    if referer:
        headers["Referer"] = referer
    with urlopen(Request(BASE + path + "?" + urlencode(params), headers=headers), timeout=timeout) as response:
        return response.read().decode("utf-8"), response.headers.get("Access-Control-Allow-Origin", "absent")

def summarize(data):
    if not isinstance(data, dict) or "servicios" not in data:
        raise ValueError("Missing servicios")
    services = data["servicios"]
    print("Prediction timestamp:", data.get("fechaprediccion"), data.get("horaprediccion"))
    print("Stop status:", data.get("respuestaParadero"))
    print("Services type:", type(services).__name__, "count:", len(services) if isinstance(services, (list, dict)) else 0)
    if isinstance(services, list):
        for service in services[:3]:
            if isinstance(service, dict):
                print("Service sample:", json.dumps(service, ensure_ascii=False)[:3000])
    elif isinstance(services, dict):
        print("Services sample:", json.dumps(services, ensure_ascii=False)[:3000])
    return services

def probe_ibus(stop):
    try:
        url = "http://m.ibus.cl/Servlet?" + urlencode({"paradero": stop, "servicio": "", "button": "Consulta Paradero"})
        with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0 (Linux; Android 13) Mobile Safari/537.36"}), timeout=15) as response:
            html = response.read().decode("utf-8", errors="replace")
            print("iBus", stop, "HTTP", response.status, "header table:", "cabecera4" in html, "result table:", "menu_respuesta_cabecera" in html)
    except Exception as exc:
        print("iBus unavailable:", type(exc).__name__, getattr(exc, "code", ""))

def probe(stops):
    token = None
    failures = 0
    for query in stops:
        stop, _, service = query.partition(":")
        try:
            if token is None:
                html, cors = request(PAGE, {"codsimt": stop})
                token = token_from_page(html)
                print("Page CORS:", cors)
            raw, cors = request(API, {"t": token, "codsimt": stop, "codser": service}, BASE + PAGE + "?codsimt=" + stop)
            data = json.loads(raw)
            if not isinstance(data, (dict, list)):
                raise ValueError("Unexpected JSON type")
            print(stop, "JSON received", "keys:", sorted(data) if isinstance(data, dict) else "list", "CORS:", cors)
            print("Service filter:", service or "all")
            summarize(data)
        except Exception as exc:
            failures += 1
            print(stop, "failed:", type(exc).__name__, getattr(exc, "code", ""))
    probe_ibus("PA433")
    return int(failures > 0)

class Tests(unittest.TestCase):
    def test_encoded(self):
        value = "eyJabc.payload.signature"
        encoded = base64.b64encode(value.encode()).decode()
        self.assertEqual(token_from_page("$jwt = '" + encoded + "'"), value)
    def test_direct(self):
        self.assertEqual(token_from_page("eyJabc.payload.signature"), "eyJabc.payload.signature")
    def test_missing(self):
        with self.assertRaises(ValueError):
            token_from_page("<html>no token</html>")

if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        sys.exit(probe(sys.argv[1:] or ["PA121", "PA433", "PH123", "PA433:506"]))
