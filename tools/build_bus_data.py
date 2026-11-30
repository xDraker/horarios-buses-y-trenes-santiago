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

def load_redts_rules():
    """Lee Anexo 1 RED-TS; sus horas de inicio/término provienen de itinerarios del Anexo 8."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    path = os.path.join(root, "redts-data.json.gz.b64")
    if not os.path.exists(path):
        print("Aviso: no se encontró RED-TS; se usan límites de frecuencia GTFS.")
        return {}, {}
    with open(path, "rt", encoding="ascii") as source:
        payload = gzip.decompress(base64.b64decode(source.read().strip()))
    data = json.loads(payload.decode("utf-8"))
    sheet = data.get("sheets", [{}])[0]
    rows = sheet.get("rows", [])
    header = [norm_code(cell.get("v", "")) for cell in (rows[1] if len(rows) > 1 else [])]
    required = ("codigousuarioservicio", "sentido", "tipodia", "horainicioservicio", "horaterminoservicio")
    if not all(any(name in value for value in header) for name in required):
        raise ValueError("No se reconocieron las columnas del Excel RED-TS.")
    starts, ends = {}, {}
    for row in rows[2:]:
        values = [cell.get("v") for cell in row]
        if len(values) < 7:
            continue
        route_code, sense, day = str(values[1] or "").strip(), norm_code(values[2]), norm_code(values[3])
        direction = {"ida": 0, "ret": 1, "retorno": 1}.get(sense)
        day_type = {"laboral": "laboral", "sabado": "sabado", "domingo": "domingo"}.get(day)
        if direction is None or day_type is None or not route_code:
            continue
        key = f"{norm_code(route_code)}|{direction}|{day_type}"
        try:
            start_value, end_value = seconds(str(values[5])), seconds(str(values[6]))
        except (TypeError, ValueError):
            continue
        starts[key] = min(starts.get(key, start_value), start_value)
        ends[key] = max(ends.get(key, end_value), end_value)
    print("RED-TS: cargados", len(starts), "límites de operación por servicio, sentido y día.")
    return starts, ends

def main(source, destination):
    redts_starts, redts_ends = load_redts_rules()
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
    latest_window = {}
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
            start_time, end_time = seconds(window["start_time"]), seconds(window["end_time"])
            final_start = start_time + ((end_time - 1 - start_time) // headway) * headway
            rule_prefix = f"{norm_code(route_code)}|{direction_id}|"
            for day_index, day in enumerate(DAY_TYPES):
                rule_key = rule_prefix + day
                redts_start = redts_starts.get(rule_key)
                # La hora RED-TS es la salida exacta desde el primer paradero:
                # no se redondea al headway GTFS.
                if redts_start is not None:
                    if not (start_time <= int(redts_start) < end_time):
                        continue
                    origin_first = int(redts_start)
                else:
                    origin_first = start_time
                for _, stop_id, departure in sequence:
                    key = (stop_id, route_index[trip["route_id"]], direction_index[trip["trip_headsign"]], service_index[trip["service_id"]])
                    if key not in first_by_day:
                        first_by_day[key] = [None, None, None]
                    first_time = origin_first + departure - base_departure
                    old = first_by_day[key][day_index]
                    if old is None or first_time < old:
                        first_by_day[key][day_index] = first_time

            # Conserva el patrón GTFS de la última ventana para trasladar su
            # tiempo de recorrido desde el primer paradero a cada parada.
            origin_last = final_start
            for _, stop_id, departure in sequence:
                key = (stop_id, route_index[trip["route_id"]], direction_index[trip["trip_headsign"]], service_index[trip["service_id"]])
                candidate = (final_start, departure - base_departure)
                if key not in latest_window or candidate[0] > latest_window[key][0]:
                    latest_window[key] = candidate

    last_by_day = {}
    for key, (gtfs_origin_last, stop_offset) in latest_window.items():
        route_i, direction_i = key[1], key[2]
        route_code = bus_routes[route_i]["route_short_name"]
        # direction_id se obtiene desde los viajes asociados al servicio y destino.
        matching_trip = next((t for t in bus_trips.values()
                              if route_index[t["route_id"]] == route_i
                              and direction_index[t["trip_headsign"]] == direction_i), None)
        direction_id = int(matching_trip["direction_id"]) if matching_trip and matching_trip.get("direction_id") in ("0", "1") else -1
        values = [None, None, None]
        for day_index, day in enumerate(DAY_TYPES):
            rule_key = f"{norm_code(route_code)}|{direction_id}|{day}"
            origin_last = redts_ends.get(rule_key, gtfs_origin_last)
            values[day_index] = int(origin_last) + stop_offset
        last_by_day[key] = values

    by_stop = defaultdict(list)
    all_keys = set(first_by_day) | set(last_by_day)
    for key in all_keys:
        stop_id, route_i, direction_i, service_i = key
        first_times = first_by_day.get(key, [None, None, None])
        last_times = last_by_day.get(key, [None, None, None])
        # Índices: 3=primera laboral, 4=última laboral,
        # 5=primera sábado, 6=primera domingo, 7=última sábado, 8=última domingo.
        by_stop[stop_id].append([route_i, direction_i, service_i,
                                 first_times[0], last_times[0],
                                 first_times[1], first_times[2],
                                 last_times[1], last_times[2]])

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
            "departureSource": "RED-TS (Anexo 1, basado en itinerarios del Anexo 8): inicio y término en el primer paradero; GTFS aporta tiempos entre paraderos"
        }
    }
    with gzip.open(destination, "wt", encoding="utf-8", compresslevel=9) as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    print("Buses:", len(bus_routes), "servicios;", len(stop_rows), "paradas;", sum(len(s[5]) for s in stop_rows), "combinaciones")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_bus_data.py GTFS.zip bus-data.json.gz")
    main(sys.argv[1], sys.argv[2])
