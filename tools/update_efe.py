"""Prueba independiente del planificador EFE. No modifica GTFS."""
import argparse
import json
import re
import tempfile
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
            duration = re.fullmatch(r"(\d+)\s*min", cells[2])
            if not duration:
                raise ValueError("Duración inesperada")
            minutes = lambda t: int(t[:2])*60+int(t[3:])
            if (minutes(arrival)-minutes(departure)) % 1440 != int(duration[1]):
                raise ValueError("Duración inconsistente")
            rows.append({"departure": departure, "arrival": arrival, "durationMinutes": int(duration[1])})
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
    args = p.parse_args()
    day = date.fromisoformat(args.date).isoformat()
    if args.origin == args.destination:
        p.error("Estaciones deben ser distintas")
    params = dict(empresa=1, hsalida="", hregreso="", usuario=1, ida=2, origen=args.origin, destino=args.destination, salida=day, regreso=day)
    url = BASE + "/planificador/?" + urlencode(params)
    if args.html:
        html = args.html.read_text(encoding="utf-8")
    else:
        with requests.Session() as session:
            session.headers["User-Agent"] = AGENT
            robots = session.get(BASE+"/robots.txt", timeout=30)
            if robots.status_code != 404:
                robots.raise_for_status()
                if robots.status_code != 200 or "<html" in robots.text.lower():
                    raise ValueError("robots.txt no verificable")
                rules = RobotFileParser()
                rules.parse(robots.text.splitlines())
                if not rules.can_fetch(AGENT, url):
                    raise PermissionError("robots.txt no permite la consulta")
            response = session.get(url, timeout=45)
            response.raise_for_status()
            html = response.text
    result = parse(html, args.origin, args.destination, day)
    data = {"schemaVersion":1,"source":"EFE","sourceUrl":url,"mode":"offline" if args.html else "live","fetchedAt":datetime.now(ZoneInfo("America/Santiago")).isoformat(),"coverage":"single-pair","services":result}
    target = Path(args.output)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2)
        name=f.name
    Path(name).replace(target)
    for item in result:
        print(item["origin"], "->", item["destination"], len(item["journeys"]))

if __name__ == "__main__":
    main()
