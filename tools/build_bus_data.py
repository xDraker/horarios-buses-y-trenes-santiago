#!/usr/bin/env python3
"""Genera el índice compacto de salidas de buses desde el GTFS DTPM y RED-TS."""
import base64, csv, gzip, json, os, sys, zipfile, unicodedata
from collections import defaultdict

DAY_TYPES = ("laboral", "sabado", "domingo")

def read(archive, name):
    with archive.open(name) as f:
        return list(csv.DictReader((line.decode("utf-8-sig") for line in f)))

def seconds(value):
    """Convierte HH:MM o HH:MM:SS (incluidas horas mayores que 24) a segundos."""
    parts = str(value or "").strip().split(":")
    if len(parts) == 2:
        h, m = (int(part) for part in parts)
        s = 0
    elif len(parts) == 3:
        h, m, s = (int(part) for part in parts)
    else:
        raise ValueError(f"Hora no válida: {value!r}")
    return h * 3600 + m * 60 + s

def norm_code(value):
    text = unicodedata.normalize("NFKD", str(value or "").strip().lower())
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return "".join(ch for ch in text if ch.isalnum())

def load_redts_rules(path=None):
    """Lee Anexo 1 RED-TS; sus horas de inicio/término provienen de itinerarios del Anexo 8."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    path = path if path is not None else os.path.join(root, "redts-data.json.gz.b64")
    if not os.path.exists(path):
        print("Aviso: no se encontró RED-TS; se usan límites de frecuencia GTFS.")
        return {}, {}
    with open(path, "rt", encoding="ascii") as source:
        payload = gzip.decompress(base64.b64decode(source.read().strip()))
    data = json.loads(payload.decode("utf-8"))
    sheet = data.get("sheets", [{}])[0]
    rows = sheet.get("rows", [])

    def cell_value(cell):
        if isinstance(cell, dict):
            return cell.get("v", cell.get("value"))
        return cell

    # No asumir que el encabezado siempre está en la segunda fila:
    # algunas exportaciones agregan títulos o filas vacías antes de la tabla.
    required = ("codigousuarioservicio", "sentido", "tipodia",
                "horainicioservicio", "horaterminoservicio")
    header_index, column_index = None, {}
    for row_index, row in enumerate(rows[:20]):
        header = [norm_code(cell_value(cell)) for cell in row]
        found = {}
        for name in required:
            matches = [i for i, value in enumerate(header) if name in value]
            if matches:
                found[name] = matches[0]
        if len(found) == len(required):
            header_index, column_index = row_index, found
            break
    if header_index is None:
        previews = [[norm_code(cell_value(cell)) for cell in row]
                    for row in rows[:5]]
        raise ValueError(
            "No se reconocieron las columnas del Excel RED-TS. "
            f"Primeras filas detectadas: {previews}"
        )

    starts, ends = {}, {}
    for row in rows[header_index + 1:]:
        values = [cell_value(cell) for cell in row]
        max_index = max(column_index.values())
        if len(values) <= max_index:
            continue
        route_code = str(values[column_index["codigousuarioservicio"]] or "").strip()
        sense = norm_code(values[column_index["sentido"]])
        day = norm_code(values[column_index["tipodia"]])
        direction = {"ida": 0, "ret": 1, "retorno": 1}.get(sense)
        day_type = {"laboral": "laboral", "sabado": "sabado", "domingo": "domingo"}.get(day)
        if direction is None or day_type is None or not route_code:
            continue
        key = f"{norm_code(route_code)}|{direction}|{day_type}"
        try:
            start_value = seconds(str(values[column_index["horainicioservicio"]]))
            end_value = seconds(str(values[column_index["horaterminoservicio"]]))
        except (TypeError, ValueError):
            continue
        starts[key] = min(starts.get(key, start_value), start_value)
        ends[key] = max(ends.get(key, end_value), end_value)
    print("RED-TS: cargados", len(starts), "límites de operación por servicio, sentido y día.")
    return starts, ends

def main(source, destination, redts_path=None):
    redts_starts, redts_ends = load_redts_rules(redts_path)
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
    # Incluir servicios declarados en calendar.txt, calendar_dates.txt o trips.txt.
    # GTFS permite servicios excepcionales sin una fila base en calendar.txt.
    services = sorted(
        {c["service_id"] for c in calendar}
        | {e["service_id"] for e in exceptions}
        | {t["service_id"] for t in bus_trips.values()}
    )
    service_index = {value: i for i, value in enumerate(services)}
    po_destinations = {}
    for trip in bus_trips.values():
        raw = trip.get("direction_id", "")
        headsign = trip.get("trip_headsign", "").strip()
        if raw not in ("0", "1") or not headsign:
            continue
        code = norm_code(route_by_id[trip["route_id"]]["route_short_name"])
        po_destinations.setdefault(code, {}).setdefault(raw, set()).add(headsign)
    po_destinations = {code: {sense: sorted(names) for sense, names in senses.items()}
                       for code, senses in po_destinations.items()}
    direction_ids = {}
    for trip in bus_trips.values():
        raw = trip.get("direction_id", "")
        direction_ids[(route_index[trip["route_id"]], direction_index[trip["trip_headsign"]],
                       service_index[trip["service_id"]])] = int(raw) if raw in ("0", "1") else -1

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

    first_window = {}
    latest_window = {}
    for trip_id, trip in bus_trips.items():
        sequence = sequences.get(trip_id, [])
        if not sequence:
            continue
        base_departure = sequence[0][2]
        trip_windows = windows.get(trip_id, [])
        # Los viajes sin frequencies.txt son salidas con horario fijo.
        # También deben participar en primeras/últimas salidas por paradero.
        if not trip_windows:
            for _, stop_id, departure in sequence:
                key = (stop_id, route_index[trip["route_id"]], direction_index[trip["trip_headsign"]], service_index[trip["service_id"]])
                candidate = (base_departure, departure - base_departure)
                if key not in first_window or candidate[0] < first_window[key][0]:
                    first_window[key] = candidate
                if key not in latest_window or candidate[0] > latest_window[key][0]:
                    latest_window[key] = candidate
        for window in trip_windows:
            headway = int(window["headway_secs"] or 0)
            if headway <= 0:
                continue
            start_time, end_time = seconds(window["start_time"]), seconds(window["end_time"])
            final_start = start_time + ((end_time - 1 - start_time) // headway) * headway
            for _, stop_id, departure in sequence:
                key = (stop_id, route_index[trip["route_id"]], direction_index[trip["trip_headsign"]], service_index[trip["service_id"]])
                first_candidate = (start_time, departure - base_departure)
                if key not in first_window or first_candidate[0] < first_window[key][0]:
                    first_window[key] = first_candidate
                # Conserva el patrón GTFS de la última ventana para trasladar
                # el tiempo de recorrido desde el primer paradero.
                last_candidate = (final_start, departure - base_departure)
                if key not in latest_window or last_candidate[0] > latest_window[key][0]:
                    latest_window[key] = last_candidate

    first_by_day = {}
    for key, (gtfs_origin_first, stop_offset) in first_window.items():
        route_i, direction_i, service_i = key[1], key[2], key[3]
        route_code = bus_routes[route_i]["route_short_name"]
        direction_id = direction_ids.get((route_i, direction_i, service_i), -1)
        values = [None, None, None]
        for day_index, day in enumerate(DAY_TYPES):
            rule_key = f"{norm_code(route_code)}|{direction_id}|{day}"
            origin_first = redts_starts.get(rule_key, gtfs_origin_first)
            values[day_index] = int(origin_first) + stop_offset
        first_by_day[key] = values

    last_by_day = {}
    for key, (gtfs_origin_last, stop_offset) in latest_window.items():
        route_i, direction_i, service_i = key[1], key[2], key[3]
        route_code = bus_routes[route_i]["route_short_name"]
        direction_id = direction_ids.get((route_i, direction_i, service_i), -1)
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

    # Índice de próximas salidas por paradero. Cada plantilla contiene:
    # [service_index, route_index, direction_index, inicio, fin, headway_secs, aproximada].
    arrivals_by_stop = defaultdict(list)
    stop_index_by_id = {stop["stop_id"]: i for i, stop in enumerate(stops)}
    for trip_id, trip in bus_trips.items():
        sequence = sequences.get(trip_id, [])
        if not sequence:
            continue
        base_departure = sequence[0][2]
        route_i = route_index[trip["route_id"]]
        direction_i = direction_index[trip["trip_headsign"]]
        service_i = service_index[trip["service_id"]]
        trip_windows = windows.get(trip_id, [])
        if trip_windows:
            for window in trip_windows:
                headway = int(window["headway_secs"] or 0)
                if headway <= 0:
                    continue
                start_time = seconds(window["start_time"])
                end_time = seconds(window["end_time"])
                approximate = 0 if str(window.get("exact_times", "0")) == "1" else 1
                for _, stop_id, departure in sequence:
                    stop_i = stop_index_by_id.get(stop_id)
                    if stop_i is None:
                        continue
                    offset = departure - base_departure
                    arrivals_by_stop[stop_i].append([service_i, route_i, direction_i, start_time + offset, end_time + offset, headway, approximate])
        else:
            for _, stop_id, departure in sequence:
                stop_i = stop_index_by_id.get(stop_id)
                if stop_i is not None:
                    arrivals_by_stop[stop_i].append([service_i, route_i, direction_i, departure, departure, 0, 0])

    # PO: retain all origin patterns, including those bypassing a queried stop.
    po_patterns = []
    po_stop_offsets = defaultdict(list)
    for trip_id, trip in bus_trips.items():
        sequence = sequences.get(trip_id, [])
        sense = trip.get("direction_id", "")
        if not sequence or sense not in ("0", "1"):
            continue
        base = sequence[0][2]
        spans = [[seconds(w["start_time"]), seconds(w["end_time"])] for w in windows.get(trip_id, []) if int(w["headway_secs"] or 0) > 0]
        if not spans:
            spans = [[base, base + 1]]
        pattern = len(po_patterns)
        po_patterns.append([route_index[trip["route_id"]], int(sense), service_index[trip["service_id"]], direction_index[trip["trip_headsign"]], spans])
        for _, stop_id, departure in sequence:
            if stop_id in stop_index_by_id and departure >= base:
                po_stop_offsets[stop_index_by_id[stop_id]].append([pattern, departure - base])

    stop_rows = []
    for stop_i, stop in enumerate(stops):
        stop_id = stop["stop_id"]
        if stop_id in by_stop or arrivals_by_stop.get(stop_i):
            stop_rows.append([stop_id, stop["stop_name"], stop["stop_code"], stop["stop_lat"], stop["stop_lon"], by_stop.get(stop_id, []), stop_i])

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
        "poDestinations": po_destinations,
        "poPatterns": po_patterns,
        "poStopOffsets": dict(po_stop_offsets),
        "d": directions, "v": services, "c": calendar_map, "e": dict(exception_map),
        "s": stop_rows,
        "a": [arrivals_by_stop.get(i, []) for i in range(len(stops))],
        "m": {
            "feedStart": info.get("feed_start_date", ""),
            "feedEnd": info.get("feed_end_date", ""),
            "source": info.get("feed_version", "GTFS"),
            "frequencyApproximation": True,
            "arrivalsIndexVersion": 1,
            "departureSource": "RED-TS (Anexo 1, basado en itinerarios del Anexo 8): inicio y término en el primer paradero; GTFS aporta tiempos entre paraderos"
        }
    }
    with gzip.open(destination, "wt", encoding="utf-8", compresslevel=9) as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    print("Buses:", len(bus_routes), "servicios;", len(stop_rows), "paradas;", sum(len(s[5]) for s in stop_rows), "combinaciones;", sum(len(x) for x in arrivals_by_stop.values()), "plantillas de próximas salidas")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_bus_data.py GTFS.zip bus-data.json.gz")
    main(sys.argv[1], sys.argv[2])
