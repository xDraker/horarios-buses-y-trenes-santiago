#!/usr/bin/env python3
"""Genera el índice compacto de salidas de buses desde el GTFS DTPM y RED-TS."""
import base64, csv, gzip, json, os, sys, zipfile
from collections import defaultdict

DAY_TYPES = ("laboral", "sabado", "domingo")

def read(archive, name):
    with archive.open(name) as f:
        return list(csv.DictReader((line.decode("utf-8-sig") for line in f)))

def seconds(value):
    h, m, s = (int(part) for part in value.split(":"))
    return h * 3600 + m * 60 + s

def norm_code(value):
    return "".join(ch for ch in str(value or "").strip().lower() if ch.isalnum())

def load_redts_starts():
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        "redts-first-departures.json.gz.b64")
    if not os.path.exists(path):
        print("Aviso: no se encontró el mapeo RED-TS; se usan primeras salidas GTFS.")
        return {}
    with open(path, "rt", encoding="ascii") as source:
        payload = gzip.decompress(base64.b64decode(source.read().strip()))
    data = json.loads(payload.decode("utf-8"))
    starts = data.get("starts", {})
    print("RED-TS: cargadas", len(starts), "reglas de inicio de servicio.")
    return starts

def adjusted_first_start(route_code, direction_id, day_type, start, end, headway, redts_starts):
    key = f"{norm_code(route_code)}|{direction_id}|{day_type}"
    redts_start = redts_starts.get(key)
    if redts_start is None:
        return start
    candidate = max(start, int(redts_start))
    if candidate > start:
        candidate = start + ((candidate - start + headway - 1) // headway) * headway
    return None if candidate >= end else candidate

def main(source, destination):
    redts_starts = load_redts_starts()
    with zipfile.ZipFile(source) as archive:
        routes = read(archive, "routes.txt")
        trips = read(archive, "trips.txt")
        stop_times = read(archive, "stop_times.txt")
        stops = read(archive, "stops.txt")
        frequencies = read(archive, "frequencies.txt")
        calendar = read(archive, "calendar.txt")
        exceptions = read(archive, "calendar_dates.txt")
        feed_info = read(archive, "feed_info.txt")

    bus_routes = [r for r in routes if r["agency_id"] in ("RM", "BAA")]
    route_index = {r["route_id"]: i for i, r in enumerate(bus_routes)}
    route_by_id = {r["route_id"]: r for r in bus_routes}
    bus_trips = {t["trip_id"]: t for t in trips if t["route_id"] in route_index}
    directions = sorted({t["trip_headsign"] for t in bus_trips.values()})
    direction_index = {value: i for i, value in enumerate(directions)}
    services = sorted({c["service_id"] for c in calendar})
    service_index = {value: i for i, value in enumerate(services)}

    sequences = defaultdict(list)
    for row in stop_times:
        if row["trip_id"] in bus_trips:
            sequences[row["trip_id"]].append((int(row["stop_sequence"]), row["stop_id"], seconds(row["departure_time"])))
    for trip_id in sequences:
        sequences[trip_id].sort()

    windows = defaultdict(list)
    for row in frequencies:
        if row["trip_id"] in bus_trips:
            windows[row["trip_id"]].append(row)

    first_by_day = {}
    latest = {}
    for trip_id, trip in bus_trips.items():
        sequence = sequences.get(trip_id, [])
        if not sequence:
            continue
        base_departure = sequence[0][2]
        route_code = route_by_id[trip["route_id"]]["route_short_name"]
        raw_direction = trip.get("direction_id", "")
        direction_id = int(raw_direction) if raw_direction in ("0", "1") else -1
        for window in windows.get(trip_id, []):
            headway = int(window["headway_secs"] or 0)
            if headway <= 0:
                continue
            start, end = seconds(window["start_time"]), seconds(window["end_time"])
            final_start = start + ((end - 1 - start) // headway) * headway
            last_shift = final_start - base_departure
            first_starts = {
                day: adjusted_first_start(route_code, direction_id, day, start, end, headway, redts_starts)
                for day in DAY_TYPES
            }
            for _, stop_id, departure in sequence:
                key = (stop_id, route_index[trip["route_id"]], direction_index[trip["trip_headsign"]], service_index[trip["service_id"]])
                if key not in first_by_day:
                    first_by_day[key] = [None, None, None]
                for day_index, day in enumerate(DAY_TYPES):
                    first_start = first_starts[day]
                    if first_start is None:
                        continue
                    first_time = departure + first_start - base_departure
                    old = first_by_day[key][day_index]
                    if old is None or first_time < old:
                        first_by_day[key][day_index] = first_time
                last_time = departure + last_shift
                latest[key] = max(latest.get(key, last_time), last_time)

    by_stop = defaultdict(list)
    for key, last_departure in latest.items():
        stop_id, route_i, direction_i, service_i = key
        first_times = first_by_day.get(key, [None, None, None])
        # Índices: 3=Laboral, 4=última salida, 5=Sábado, 6=Domingo.
        by_stop[stop_id].append([route_i, direction_i, service_i,
                                 first_times[0], last_departure,
                                 first_times[1], first_times[2]])

    stop_rows = []
    for stop in stops:
        stop_id = stop["stop_id"]
        if stop_id in by_stop:
            stop_rows.append([stop_id, stop["stop_name"], stop["stop_code"], stop["stop_lat"], stop["stop_lon"], by_stop[stop_id]])

    calendar_map = {}
    day_names = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    for row in calendar:
        calendar_map[row["service_id"]] = {
            "days": [int(row[name]) for name in day_names],
            "start": row["start_date"], "end": row["end_date"]
        }
    exception_map = defaultdict(dict)
    for row in exceptions:
        exception_map[row["date"]][row["service_id"]] = int(row["exception_type"])

    info = feed_info[0] if feed_info else {}
    result = {
        "r": [[r["route_short_name"], r["route_long_name"], r["route_color"], r["route_text_color"]] for r in bus_routes],
        "d": directions, "v": services, "c": calendar_map, "e": dict(exception_map),
        "s": stop_rows,
        "m": {
            "feedStart": info.get("feed_start_date", ""),
            "feedEnd": info.get("feed_end_date", ""),
            "source": info.get("feed_version", "GTFS"),
            "frequencyApproximation": True,
            "firstDepartureSource": "RED-TS Hora Inicio Servicio; frecuencias GTFS alineadas al headway"
        }
    }
    with gzip.open(destination, "wt", encoding="utf-8", compresslevel=9) as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    print("Buses:", len(bus_routes), "servicios;", len(stop_rows), "paradas;", sum(len(s[5]) for s in stop_rows), "combinaciones")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_bus_data.py GTFS.zip bus-data.json.gz")
    main(sys.argv[1], sys.argv[2])
