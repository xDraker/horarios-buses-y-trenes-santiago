import json
import time
import threading
from collections import OrderedDict
from fastapi import FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from scripts.probe_red_predictor import request, token_from_page, BASE, PAGE, API

app = FastAPI(title="RED predictions")
app.add_middleware(CORSMiddleware, allow_origins=["https://horariosbustrenmetrostgo.runs-on.dev", "https://xdraker.github.io", "https://horarios-transporte-preview.onrender.com"], allow_origin_regex=r"https://horarios-transporte-preview-pr-[0-9]+\.onrender\.com", allow_methods=["GET"], allow_headers=[])
lock = threading.Lock()
cache = OrderedDict()
token = None
token_at = 0

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/api/predictions/{stop}")
def predictions(stop: str = Path(pattern=r"^[A-Za-z0-9]{2,12}$"), service: str = Query(default="", pattern=r"^[A-Za-z0-9]{0,10}$")):
    global token, token_at
    stop, service = stop.upper(), service.upper()
    key = (stop, service)
    with lock:
        now = time.monotonic()
        if key in cache and now - cache[key][0] < 30:
            return cache[key][1]
        try:
            for attempt in range(2):
                if token is None or now - token_at > 240 or attempt:
                    html, _ = request(PAGE, {"codsimt": stop})
                    token = token_from_page(html)
                    token_at = time.monotonic()
                try:
                    raw, _ = request(API, {"t": token, "codsimt": stop, "codser": service}, BASE + PAGE + "?codsimt=" + stop)
                    data = json.loads(raw)
                    items = data["servicios"]["item"]
                    if isinstance(items, dict):
                        items = [items]
                    if not isinstance(items, list):
                        raise ValueError("Unexpected services")
                    break
                except Exception:
                    token = None
                    if attempt:
                        raise
            result = {"source": "RED", "stop": stop, "date": data.get("fechaprediccion"), "time": data.get("horaprediccion"), "status": data.get("respuestaParadero"), "services": []}
            for item in items:
                buses = []
                for i in (1, 2):
                    eta = item.get(f"horaprediccionbus{i}")
                    if eta:
                        buses.append({"eta": eta, "distance": item.get(f"distanciabus{i}"), "plate": item.get(f"ppubus{i}")})
                result["services"].append({"service": item.get("servicio"), "destination": item.get("destino"), "direction": item.get("sentido"), "status": item.get("respuestaServicio"), "code": item.get("codigorespuesta"), "buses": buses})
            cache[key] = (time.monotonic(), result)
            cache.move_to_end(key)
            while len(cache) > 256:
                cache.popitem(last=False)
            return result
        except Exception:
            raise HTTPException(status_code=503, detail="RED predictor unavailable")
