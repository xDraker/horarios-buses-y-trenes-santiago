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

def request(path, params, referer=None):
    headers = {"User-Agent": "Mozilla/5.0", "Accept": "application/json,text/html"}
    if referer:
        headers["Referer"] = referer
    with urlopen(Request(BASE + path + "?" + urlencode(params), headers=headers), timeout=20) as response:
        return response.read().decode("utf-8"), response.headers.get("Access-Control-Allow-Origin", "absent")

def probe(stops):
    token = None
    failures = 0
    for stop in stops:
        try:
            if token is None:
                html, cors = request(PAGE, {"codsimt": stop})
                token = token_from_page(html)
                print("Page CORS:", cors)
            raw, cors = request(API, {"t": token, "codsimt": stop, "codser": ""}, BASE + PAGE + "?codsimt=" + stop)
            data = json.loads(raw)
            if not isinstance(data, (dict, list)):
                raise ValueError("Unexpected JSON type")
            print(stop, "JSON received", "keys:", sorted(data) if isinstance(data, dict) else "list", "CORS:", cors)
        except Exception as exc:
            failures += 1
            print(stop, "failed:", type(exc).__name__, getattr(exc, "code", ""))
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
        sys.exit(probe(sys.argv[1:] or ["PA121", "PA433", "PH123"]))
