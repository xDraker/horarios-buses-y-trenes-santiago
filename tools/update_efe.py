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

RANCAGUA = dict(STATIONS)
STATIONS.update({"14": "Requínoa", "15": "Rosario", "16": "Rengo", "18": "San Fernando"})
NETWORKS = {"1": RANCAGUA, "9": STATIONS}
def query_pairs(service, all_stations, origin, destination):
    companies = NETWORKS if service == "both" else {service: NETWORKS[service]}
    return [(company,a,b) for company,stations in companies.items()
            for a,b in (combinations(stations,2) if all_stations else [(origin,destination)])
            if a in stations and b in stations]

def parse(html, origin, destination, day, company="1"):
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
        result.append({"company": company, "date": day, "origin": STATIONS[a], "destination": STATIONS[b], "journeys": sorted(rows,key=lambda x:x["departure"])})
    return result

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--date", default=datetime.now(ZoneInfo("America/Santiago")).date().isoformat())
    p.add_argument("--origin", choices=STATIONS, default="1")
    p.add_argument("--destination", choices=STATIONS, default="7")
    p.add_argument("--output", default="efe-data.json")
    p.add_argument("--html", type=Path, help="HTML local para pruebas sin red")
    p.add_argument("--all-stations", action="store_true")
    p.add_argument("--service", choices=["1","9","both"], default="1")
    args = p.parse_args()
    if args.html and (args.all_stations or args.service == "both"):
        p.error("--html solo admite una pareja")
    day = date.fromisoformat(args.date).isoformat()
    if args.origin == args.destination:
        p.error("Estaciones deben ser distintas")
    pairs = query_pairs(args.service,args.all_stations,args.origin,args.destination)
    if not pairs:
        p.error("Estaciones fuera del servicio seleccionado")
    def query_url(company,a,b):
        return BASE + "/planificador/?" + urlencode(dict(empresa=company, hsalida="", hregreso="", usuario=1, ida=2, origen=a, destino=b, salida=day, regreso=day))
    result = []
    urls = []
    if args.html:
        urls.append(query_url(*pairs[0]))
        company,a,b = pairs[0]
        result.extend(parse(args.html.read_text(encoding="utf-8"),a,b,day,company))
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
            for i,(company,a,b) in enumerate(pairs,1):
                url = query_url(company,a,b)
                if robots.status_code != 404 and not rules.can_fetch(AGENT,url):
                    raise PermissionError("robots.txt no permite la consulta")
                if i > 1:
                    time.sleep(delay)
                print(f"[{i}/{len(pairs)}] empresa={company} {STATIONS[a]} <-> {STATIONS[b]}", flush=True)
                response = session.get(url, timeout=45)
                response.raise_for_status()
                try:
                    records = parse(response.text,a,b,day,company)
                except ValueError as exc:
                    raise ValueError(f"{STATIONS[a]} / {STATIONS[b]}: {exc}") from exc
                result.extend(records)
                urls.append(url)
                print("Sentidos:", [len(x["journeys"]) for x in records], flush=True)
    expected = {(c,STATIONS[a],STATIONS[b]) for c,a,b in pairs} | {(c,STATIONS[b],STATIONS[a]) for c,a,b in pairs}
    actual = {(x["company"],x["origin"],x["destination"]) for x in result}
    if actual != expected or len(result) != len(expected):
        raise ValueError("Cobertura incompleta o duplicada")
    data = {"schemaVersion":2,"companies":sorted({c for c,a,b in pairs}),"source":"EFE","sourceUrl":urls[0],"sourceUrls":urls,"mode":"offline" if args.html else "live","fetchedAt":datetime.now(ZoneInfo("America/Santiago")).isoformat(),"coverage":"all-pairs" if args.all_stations else "single-pair","date":day,"pairCount":len(pairs),"directionCount":len(result),"journeyCount":sum(len(x["journeys"]) for x in result),"services":result}
    print(f"Cobertura: {len(pairs)} parejas, {len(result)} sentidos, {data['journeyCount']} itinerarios", flush=True)
    target = Path(args.output)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2)
        name=f.name
    Path(name).replace(target)
    for item in result:
        print(item["company"],item["origin"], "->", item["destination"], len(item["journeys"]))

if __name__ == "__main__":
    main()
