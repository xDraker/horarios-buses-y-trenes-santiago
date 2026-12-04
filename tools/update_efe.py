"""Prueba independiente del planificador EFE. No modifica GTFS."""
import argparse
import json
import re
import tempfile
import time
from itertools import combinations
from datetime import datetime, date, timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.robotparser import RobotFileParser
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup

BASE = "https://www.efe.cl"
AGENT = "HorariosSantiago/1.0 (+https://github.com/xDraker/horarios-buses-y-trenes-santiago)"
STATIONS = {"1": "Estación Central", "3": "San Bernardo", "6": "BuinZoo", "7": "Buin", "8": "Linderos", "9": "Paine", "10": "Hospital", "11": "San Francisco", "12": "Graneros", "13": "Rancagua"}

def parse(html, origin, destination, day):
    soup = BeautifulSoup(html, "html.parser")
    tables = soup.select("table.tablaTren.tabla-salidas")
    if len(tables) != 2:
        raise ValueError(f"Se esperaban dos tablas; recibidas {len(tables)}")
    result = []
    for table, (a, b) in zip(tables, [(origin, destination), (destination, origin)]):
        headers = [x.get_text(strip=True) for x in table.select("thead th")]
        if headers[:2] != ["Salida", "Llegada"]:
            raise ValueError("Encabezados inesperados")
        rows = []
        for tr in table.select("tbody tr"):
            cells = [x.get_text(strip=True) for x in tr.select("td")]
            if len(cells) != 4 or not all(re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", x) for x in cells[:2]):
                raise ValueError("Fila inesperada")
            departure, arrival = cells[:2]
            minutes = lambda t: int(t[:2])*60+int(t[3:])
            elapsed = (minutes(arrival)-minutes(departure)) % 1440
            raw = cells[2]
            normalized = re.sub(r"\s+", " ", raw.lower()).strip()
            duration = re.fullmatch(r"(\d+)\s*(?:min(?:uto)?s?\.?)", normalized)
            hours = re.fullmatch(r"(\d+)\s*(?:h(?:r|rs|ora|oras)?\.?)\s*(?:(\d+)\s*(?:min(?:uto)?s?\.?)?)?", normalized)
            clock = re.fullmatch(r"(\d{1,2}):([0-5]\d)", normalized)
            if duration:
                declared = int(duration[1])
            elif hours and int(hours[2] or 0) < 60:
                declared = int(hours[1])*60+int(hours[2] or 0)
            elif clock:
                declared = int(clock[1])*60+int(clock[2])
            else:
                raise ValueError(f"Duración inesperada: {raw!r}; salida {departure}, llegada {arrival}")
            if elapsed != declared:
                raise ValueError(f"Duración inconsistente: {raw!r}; salida {departure}, llegada {arrival}")
            rows.append({"departure": departure, "arrival": arrival, "durationMinutes": elapsed})

        if not rows or len({(x["departure"],x["arrival"]) for x in rows}) != len(rows):
            raise ValueError("Tabla vacía o duplicados")
        result.append({"date": day, "origin": STATIONS[a], "destination": STATIONS[b], "journeys": sorted(rows,key=lambda x:x["departure"])})
    return result

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--date", default=datetime.now(ZoneInfo("America/Santiago")).date().isoformat())
    p.add_argument("--origin", choices=STATIONS, default="1")
    p.add_argument("--destination", choices=STATIONS, default="7")
    p.add_argument("--output", default="efe-data.json")
    p.add_argument("--html", type=Path, help="HTML local para pruebas sin red")
    p.add_argument("--all-stations", action="store_true")
    args = p.parse_args()
    if args.html and args.all_stations:
        p.error("--html solo admite una pareja")
    day = date.fromisoformat(args.date).isoformat()
    if args.origin == args.destination:
        p.error("Estaciones deben ser distintas")
    pairs = list(combinations(STATIONS, 2)) if args.all_stations else [(args.origin,args.destination)]
    def query_url(a,b):
        return BASE + "/planificador/?" + urlencode(dict(empresa=1, hsalida="", hregreso="", usuario=1, ida=2, origen=a, destino=b, salida=day, regreso=day))
    result = []
    urls = []
    if args.html:
        urls.append(query_url(*pairs[0]))
        result.extend(parse(args.html.read_text(encoding="utf-8"), *pairs[0], day))
    else:
        with requests.Session() as session:
            session.headers["User-Agent"] = AGENT
            robots = session.get(BASE+"/robots.txt", timeout=30)
            rules = RobotFileParser()
            delay = 5
            if robots.status_code != 404:
                robots.raise_for_status()
                if robots.status_code != 200 or "<html" in robots.text.lower():
                    raise ValueError("robots.txt no verificable")
                rules.parse(robots.text.splitlines())
                delay = max(delay, rules.crawl_delay(AGENT) or 0)
                rate = rules.request_rate(AGENT)
                if rate and rate.requests:
                    delay = max(delay, rate.seconds / rate.requests)
            for i,(a,b) in enumerate(pairs,1):
                url = query_url(a,b)
                if robots.status_code != 404 and not rules.can_fetch(AGENT,url):
                    raise PermissionError("robots.txt no permite la consulta")
                if i > 1:
                    time.sleep(delay)
                print(f"[{i}/{len(pairs)}] {STATIONS[a]} <-> {STATIONS[b]}", flush=True)
                response = session.get(url, timeout=45)
                response.raise_for_status()
                try:
                    records = parse(response.text,a,b,day)
                except ValueError as exc:
                    raise ValueError(f"{STATIONS[a]} / {STATIONS[b]}: {exc}") from exc
                result.extend(records)
                urls.append(url)
                print("Sentidos:", [len(x["journeys"]) for x in records], flush=True)
    expected = {(STATIONS[a],STATIONS[b]) for a,b in pairs} | {(STATIONS[b],STATIONS[a]) for a,b in pairs}
    actual = {(x["origin"],x["destination"]) for x in result}
    if actual != expected or len(result) != len(expected):
        raise ValueError("Cobertura incompleta o duplicada")
    data = {"schemaVersion":1,"source":"EFE","sourceUrl":urls[0],"sourceUrls":urls,"mode":"offline" if args.html else "live","fetchedAt":datetime.now(ZoneInfo("America/Santiago")).isoformat(),"coverage":"all-pairs" if args.all_stations else "single-pair","date":day,"pairCount":len(pairs),"directionCount":len(result),"journeyCount":sum(len(x["journeys"]) for x in result),"services":result}
    print(f"Cobertura: {len(pairs)} parejas, {len(result)} sentidos, {data['journeyCount']} itinerarios", flush=True)
    target = Path(args.output)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2)
        name=f.name
    Path(name).replace(target)
    for item in result:
        print(item["origin"], "->", item["destination"], len(item["journeys"]))

if __name__ == "__main__":
    main()
