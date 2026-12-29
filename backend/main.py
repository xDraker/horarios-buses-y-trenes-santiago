import asyncio
import json
import logging
import time
import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from fastapi import FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from backend.alerts import notices
from scripts.probe_red_predictor import request, token_from_page, BASE, PAGE, API


app = FastAPI(title="RED predictions")
app.add_middleware(CORSMiddleware, allow_origins=["https://horariosbustrenmetrostgo.runs-on.dev", "https://xdraker.github.io", "https://horarios-transporte-preview.onrender.com"], allow_origin_regex=r"https://horarios-transporte-preview-pr-[0-9]+\.onrender\.com", allow_methods=["GET"], allow_headers=[])

logger = logging.getLogger("uvicorn.error")


@app.middleware("http")
async def log_prediction_result(request, call_next):
    if not request.url.path.startswith("/api/predictions/"):
        return await call_next(request)
    started = time.monotonic()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        logger.info("%s", json.dumps({
            "event": "red_prediction_response",
            "status": status,
            "duration_ms": round((time.monotonic() - started) * 1000),
        }))


CACHE_TTL = 30
CACHE_MAX = 256
TOKEN_TTL = 240
MAX_UPSTREAM = 4
RESPONSE_TIMEOUT = 9
SOCKET_TIMEOUT = 4


def remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError("Prediction deadline")
    return seconds


class Admission:
    """Process-wide admission control without trusting proxy headers or retaining IPs."""

    def __init__(self, capacity=40, refill_per_second=8):
        self.capacity = capacity
        self.refill = refill_per_second
        self.balance = capacity
        self.updated = time.monotonic()
        self.lock = threading.Lock()

    def allow(self):
        with self.lock:
            now = time.monotonic()
            self.balance = min(self.capacity, self.balance + (now - self.updated) * self.refill)
            self.updated = now
            if self.balance < 1:
                return False
            self.balance -= 1
            return True


admission = Admission()


class Predictor:
    def __init__(self, max_upstream=MAX_UPSTREAM):
        self.max_upstream = max_upstream
        self.executor = ThreadPoolExecutor(max_workers=max_upstream)
        self.state_lock = threading.Lock()
        self.token_lock = threading.Lock()
        self.cache = OrderedDict()
        self.inflight = {}
        self.cooldown_until = 0
        self.token = None  # (value, issued_at); object identity distinguishes renewals.

    def submit(self, key):
        with self.state_lock:
            now = time.monotonic()
            entry = self.cache.get(key)
            if entry is not None:
                if now < entry[0]:
                    self.cache.move_to_end(key)
                    return entry[1], None
                del self.cache[key]
            future = self.inflight.get(key)
            if future is None:
                if now < self.cooldown_until or len(self.inflight) >= self.max_upstream:
                    raise HTTPException(status_code=503, detail="RED predictor unavailable")
                future = self.executor.submit(self._run, key, now + RESPONSE_TIMEOUT)
                self.inflight[key] = future
        return None, future

    def _run(self, key, deadline):
        try:
            result = self.fetch(*key, deadline)
            with self.state_lock:
                remaining(deadline)
                self.cache[key] = (time.monotonic() + CACHE_TTL, result)
                self.cache.move_to_end(key)
                while len(self.cache) > CACHE_MAX:
                    self.cache.popitem(last=False)
            return result
        finally:
            with self.state_lock:
                del self.inflight[key]

    def get_token(self, stop, deadline, rejected=None):
        if not self.token_lock.acquire(timeout=remaining(deadline)):
            raise TimeoutError("Token renewal deadline")
        try:
            current = self.token
            if current is None or current is rejected or time.monotonic() - current[1] >= TOKEN_TTL:
                html, _ = request(PAGE, {"codsimt": stop}, timeout=min(SOCKET_TIMEOUT, remaining(deadline)))
                self.token = (token_from_page(html), time.monotonic())
            return self.token
        finally:
            self.token_lock.release()

    def invalidate(self, rejected):
        with self.token_lock:
            if self.token is rejected:
                self.token = None

    def fetch(self, stop, service, deadline):
        lease = self.get_token(stop, deadline)
        for attempt in range(2):
            try:
                raw, _ = request(
                    API, {"t": lease[0], "codsimt": stop, "codser": service},
                    BASE + PAGE + "?codsimt=" + stop,
                    timeout=min(SOCKET_TIMEOUT, remaining(deadline)),
                )
                break
            except HTTPError as exc:
                if exc.code == 429:
                    value = (exc.headers or {}).get("Retry-After", "")
                    seconds = max(1, min(30, int(value))) if value.isascii() and value.isdigit() and len(value) <= 3 else 5
                    with self.state_lock:
                        self.cooldown_until = max(self.cooldown_until, time.monotonic() + seconds)
                if exc.code not in (401, 403):
                    raise
                if attempt:
                    self.invalidate(lease)
                    raise
                lease = self.get_token(stop, deadline, rejected=lease)
        data = json.loads(raw)
        items = data["servicios"]["item"]
        if isinstance(items, dict):
            items = [items]
        if not isinstance(items, list) or any(not isinstance(item, dict) for item in items):
            raise ValueError("Unexpected services")
        result = {"source": "RED", "stop": stop, "date": data.get("fechaprediccion"), "time": data.get("horaprediccion"), "status": data.get("respuestaParadero"), "services": []}
        for item in items:
            buses = []
            for i in (1, 2):
                eta = item.get(f"horaprediccionbus{i}")
                if eta:
                    buses.append({"eta": eta, "distance": item.get(f"distanciabus{i}"), "plate": item.get(f"ppubus{i}")})
            result["services"].append({"service": item.get("servicio"), "destination": item.get("destino"), "direction": item.get("sentido"), "status": item.get("respuestaServicio"), "code": item.get("codigorespuesta"), "buses": buses})
        return result


predictor = Predictor()


@app.get("/health")
async def health():
    return {"status": "ok"}


def consume_exception(future):
    if not future.cancelled():
        future.exception()


@app.get("/api/predictions/{stop}")
async def predictions(stop: str = Path(pattern=r"^[A-Za-z0-9]{2,12}$"), service: str = Query(default="", pattern=r"^[A-Za-z0-9]{0,10}$")):
    if not admission.allow():
        raise HTTPException(status_code=429, detail="Too many requests", headers={"Retry-After": "1"})
    cached, future = predictor.submit((stop.upper(), service.upper()))
    if future is None:
        return cached
    wait = asyncio.wrap_future(future)
    wait.add_done_callback(consume_exception)
    try:
        return await asyncio.wait_for(asyncio.shield(wait), timeout=RESPONSE_TIMEOUT)
    except Exception:
        raise HTTPException(status_code=503, detail="RED predictor unavailable") from None


@app.get("/api/notices")
def service_notices():
    return notices.snapshot()
