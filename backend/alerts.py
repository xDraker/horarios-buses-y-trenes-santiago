"""Passenger notices from fixed official sources; independent of schedules."""
import json
import re
import threading
import time
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

METRO = "https://www.metro.cl/api/estadoRedDetalle.php"
RED = "https://www.red.cl/estado-del-servicio/"
LINES = {"l1": 27, "l2": 26, "l3": 21, "l4": 23, "l4a": 6, "l5": 30, "l6": 10}
MONTHS = dict(zip("ene feb mar abr may jun jul ago sep oct nov dic".split(), range(1, 13)))
SANTIAGO = ZoneInfo("America/Santiago")
USER_AGENT = "HorariosSantiago/1.0 (+https://github.com/xDraker/horarios-buses-y-trenes-santiago)"


def clean(value):
    return " ".join(str(value or "").split())[:1000]


def get_source(url):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=5) as response:
        if urlsplit(response.url).hostname != urlsplit(url).hostname:
            raise ValueError("unexpected source")
        body = response.read(512_001)
        if len(body) > 512_000:
            raise ValueError("source too large")
        return body.decode("utf-8")


def metro_notices(raw):
    document = json.loads(raw)
    if not isinstance(document, dict) or not all(key in document for key in LINES):
        raise ValueError("incomplete Metro feed")
    notices = []
    for line, minimum in LINES.items():
        data = document[line]
        stations = data["estaciones"]
        if not isinstance(stations, list) or len(stations) < minimum or len({s["codigo"] for s in stations}) != len(stations):
            raise ValueError("incomplete Metro stations")
        for key, entry, title in [(line, data, "Línea " + line[1:].upper())] + [
            (line + ":" + s["codigo"], s, "Línea " + line[1:].upper() + " · " + clean(s["nombre"])) for s in stations
        ]:
            if not clean(entry.get("estado")):
                raise ValueError("missing Metro state")
            if str(entry["estado"]) == "1":
                continue
            message = clean(entry.get("mensaje") or entry.get("descripcion_app") or entry.get("descripcion") or entry.get("mensaje_app"))
            notices.append({"id": "metro:" + key, "operator": "metro", "title": title, "detail": message or "Estado distinto de operativo; consulta Metro.", "status": "active", "source": "Metro de Santiago", "url": METRO})
    return notices


class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.table, self.row, self.cell = [], None, None, None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.table = []
        elif tag == "tr" and self.table is not None:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = {"text": "", "links": []}
        elif tag == "a" and self.cell is not None:
            self.cell["links"].append(dict(attrs).get("href", ""))

    def handle_data(self, value):
        if self.cell is not None:
            self.cell["text"] += value + " "

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.cell["text"] = clean(self.cell["text"])
            self.row.append(self.cell)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.table.append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            self.tables.append(self.table)
            self.table = None


def date_value(text):
    match = re.fullmatch(r"(\d{1,2}) ([a-z]{3}) (\d{4})", text.lower().strip())
    if not match or match[2] not in MONTHS:
        return None
    try:
        return date(int(match[3]), MONTHS[match[2]], int(match[1]))
    except ValueError:
        return None


def red_status(period, today):
    start, _, end = period.partition(" - ")
    begins, ends = date_value(start), date_value(end)
    if not begins or not end or (ends and ends < begins):
        return "unconfirmed"
    if begins > today:
        return "upcoming"
    if ends:
        return "scheduled-ended" if ends < today else "active"
    if re.search(r"hasta que terminen|hasta nuevo aviso|indefinid", end, re.I):
        return "published"
    return "unconfirmed"


def red_notices(raw, today):
    parser = Tables()
    parser.feed(raw)
    notices, nos = [], None
    found = False
    for rows in parser.tables:
        if not rows:
            continue
        head = [c["text"] for c in rows[0]]
        if head == ["Fecha", "Recorrido", "Dirección", "Comunas afectadas", "Descripción", "Enlace"]:
            found = True
            if len(rows) < 2:
                raise ValueError("empty RED table")
            for row in rows[1:]:
                if len(row) != 6:
                    raise ValueError("unexpected RED columns")
                period, route, direction, district, message, _ = [c["text"] for c in row]
                url = next((urljoin(RED, link) for link in row[-1]["links"] if urlsplit(urljoin(RED, link)).hostname == "www.red.cl" and urlsplit(urljoin(RED, link)).scheme == "https"), "")
                if not url or not period or not message:
                    raise ValueError("incomplete RED row")
                notices.append({"id": "red:" + url, "operator": "red", "title": (route or "Información general") + " · " + district, "detail": message + (" · " + direction if direction else ""), "period": period, "status": red_status(period, today), "source": "RED Movilidad", "url": url})
        elif head == ["Línea", "Estado", "Incidencias"]:
            for row in rows[1:]:
                if len(row) == 3 and row[0]["text"] == "MetroTren Nos" and row[1]["text"]:
                    nos = {"state": row[1]["text"], "detail": row[2]["text"]}
    if not found:
        raise ValueError("missing RED table")
    return list({n["id"]: n for n in notices}.values()), nos


def observed():
    return datetime.now(timezone.utc).isoformat()


class NoticeCache:
    """Two independent caches; at most one refresh per source and interval."""
    def __init__(self, fetch=get_source):
        self.fetch = fetch
        self.locks = {key: threading.Lock() for key in ("metro", "red")}
        self.last = {}
        self.attempt = {}
        self.resolved = {}

    def source(self, key):
        ttl = 120 if key == "metro" else 300
        with self.locks[key]:
            now = time.monotonic()
            if key in self.last and now - self.attempt[key] < ttl:
                return self.last[key]
            self.attempt[key] = now
            previous = self.last.get(key, {})
            try:
                raw = self.fetch(METRO if key == "metro" else RED)
                stamp = observed()
                if key == "metro":
                    rows = metro_notices(raw)
                    prior = {n["id"]: n for n in previous.get("notices", []) if n["status"] == "active"}
                    active = {n["id"] for n in rows}
                    for n in rows:
                        n["observedAt"] = prior.get(n["id"], {}).get("observedAt", stamp)
                        self.resolved.pop(n["id"], None)
                    for ident, n in prior.items():
                        if ident not in active:
                            self.resolved[ident] = dict(n, status="resolved", resolvedAt=stamp)
                    self.resolved = dict(sorted(self.resolved.items(), key=lambda pair: pair[1]["resolvedAt"], reverse=True)[:100])
                    rows += list(self.resolved.values())
                    extra = {}
                else:
                    rows, nos = red_notices(raw, datetime.now(SANTIAGO).date())
                    for n in rows:
                        n["observedAt"] = stamp
                    extra = {"nos": nos}
                result = {"status": "ok", "observedAt": stamp, "notices": rows, **extra}
            except (OSError, ValueError, TypeError, KeyError, AttributeError):
                result = dict(previous, status="stale" if previous.get("observedAt") else "unavailable")
                result.setdefault("notices", [])
            self.last[key] = result
            return result

    def snapshot(self):
        return {"schema": 1, "metro": self.source("metro"), "red": self.source("red")}


notices = NoticeCache()
