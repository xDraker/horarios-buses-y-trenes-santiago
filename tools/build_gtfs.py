#!/usr/bin/env python3
"""Convierte el GTFS DTPM en un JSON compacto para el planificador estático."""
import csv
import json
import re
import sys
import unicodedata
import zipfile
from collections import defaultdict


def read_csv(archive, name):
    with archive.open(name) as stream:
        return list(csv.DictReader((line.decode("utf-8-sig") for line in stream)))


def normalize(value):
    value = unicodedata.normalize("NFD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", value)


def display_station_name(value):
    if normalize(value) == 'estacioncentral':
        return 'Estación Central'
    return re.sub(r'^Estaci[oó]n\s+', '', value, flags=re.I)


def seconds(value):
    if not value:
        return 0
    parts = [int(part) for part in value.split(":")]
    return parts[0] * 3600 + parts[1] * 60 + (parts[2] if len(parts) > 2 else 0)


def iso_date(value):
    return value[:4] + "-" + value[4:6] + "-" + value[6:8] if value else ""


def main(source, destination):
    with zipfile.ZipFile(source) as archive:
        agencies = read_csv(archive, "agency.txt")
        routes_all = read_csv(archive, "routes.txt")
        trips_all = read_csv(archive, "trips.txt")
        stop_times_all = read_csv(archive, "stop_times.txt")
        stops_all = read_csv(archive, "stops.txt")
        calendar = read_csv(archive, "calendar.txt")
        exceptions = read_csv(archive, "calendar_dates.txt")
        frequencies_all = read_csv(archive, "frequencies.txt")
        feed_info = read_csv(archive, "feed_info.txt")

    metro_agencies = {row["agency_id"] for row in agencies if row["agency_id"] == "M"}
    routes = [r for r in routes_all if r["agency_id"] in metro_agencies or r["route_id"] in ("MTN", "MTR")]
    route_ids = {r["route_id"] for r in routes}
    route_map = {}
    for row in routes:
        name = row["route_long_name"] if row["route_id"] in ("MTN", "MTR") else ("Línea " + row["route_short_name"][1:] if row["route_short_name"].startswith("L") else (row["route_short_name"] or row["route_long_name"]))
        route_map[row["route_id"]] = {
            "id": row["route_id"],
            "name": name,
            "color": "#" + (row["route_color"] or "52677d")
        }

    trips = [t for t in trips_all if t["route_id"] in route_ids]
    trip_map = {t["trip_id"]: t for t in trips}
    stop_times = [s for s in stop_times_all if s["trip_id"] in trip_map]
    stop_times.sort(key=lambda row: (row["trip_id"], int(row["stop_sequence"])))
    stops = {s["stop_id"]: s for s in stops_all}
    frequencies = defaultdict(list)
    for row in frequencies_all:
        if row["trip_id"] in trip_map:
            frequencies[row["trip_id"]].append(row)

    stop_ids = sorted({s["stop_id"] for s in stop_times})
    metro_name_keys = {}
    for stop_id in stop_ids:
        stop = stops[stop_id]
        if stop["parent_station"]:
            name = re.sub(r"\s+Dirección\s+.*$", "", stop["stop_name"], flags=re.I).strip()
            metro_name_keys.setdefault(normalize(name), stop["parent_station"])

    stop_index = {}
    stop_defs = []
    station_meta = {}
    for stop_id in stop_ids:
        stop = stops[stop_id]
        raw_name = stop["stop_name"]
        if stop["parent_station"]:
            name = re.sub(r"\s+Dirección\s+.*$", "", raw_name, flags=re.I).strip()
            station_key = stop["parent_station"]
        else:
            name = re.sub(r"\s*\(Anden\s*\d+\)\s*$", "", raw_name, flags=re.I).strip()
            candidate = name
            if candidate.lower().startswith("estación "):
                short = candidate[len("Estación "):].strip()
                if normalize(short) in metro_name_keys:
                    candidate = short
            station_key = metro_name_keys.get(normalize(candidate), "EFE:" + normalize(name))
        name = display_station_name(name)
        stop_index[stop_id] = len(stop_defs)
        stop_defs.append([stop_id, station_key, name])
        station_meta.setdefault(station_key, {"key": station_key, "name": name, "routes": set(), "latitudes": [], "longitudes": []})
        coordinate_stop = stops.get(stop["parent_station"], stop) if stop.get("parent_station") else stop
        if not coordinate_stop.get("stop_lat") or not coordinate_stop.get("stop_lon"):
            coordinate_stop = stop
        try:
            latitude = float(coordinate_stop.get("stop_lat", ""))
            longitude = float(coordinate_stop.get("stop_lon", ""))
            if -90 <= latitude <= 90 and -180 <= longitude <= 180 and (latitude != 0 or longitude != 0):
                station_meta[station_key]["latitudes"].append(latitude)
                station_meta[station_key]["longitudes"].append(longitude)
        except (TypeError, ValueError):
            pass

    base_sequences = defaultdict(list)
    for row in stop_times:
        idx = stop_index[row["stop_id"]]
        base_sequences[row["trip_id"]].append([
            idx,
            seconds(row["arrival_time"]),
            seconds(row["departure_time"]),
            0 if row["pickup_type"] == "1" else 1,
            0 if row["drop_off_type"] == "1" else 1
        ])
        station_meta[stop_defs[idx][1]]["routes"].add(trip_map[row["trip_id"]]["route_id"])

    # Detectar patrones expresos (ruta verde/roja) dentro de una misma línea y sentido.
    # Se consideran expresos los patrones que conservan los mismos terminales pero
    # omiten estaciones intermedias respecto del patrón completo de mayor cobertura.
    patterns = defaultdict(set)
    trip_pattern = {}
    for trip_id, trip in trip_map.items():
        sequence = base_sequences.get(trip_id, [])
        if sequence:
            station_keys = tuple(stop_defs[row[0]][1] for row in sequence)
            trip_pattern[trip_id] = station_keys
            patterns[(trip["route_id"], trip["direction_id"])].add(station_keys)
    def is_ordered_subsequence(candidate, full):
        """True si candidate conserva el orden de paradas del recorrido completo."""
        position = 0
        for key in full:
            if position < len(candidate) and candidate[position] == key:
                position += 1
        return position == len(candidate)

    express_patterns = set()
    for pattern_group in patterns.values():
        full_patterns = [p for p in pattern_group if len(p) == max(map(len, pattern_group))]
        for pattern in pattern_group:
            if any(
                len(pattern) < len(full)
                and pattern[0] == full[0]
                and pattern[-1] == full[-1]
                and is_ordered_subsequence(pattern, full)
                for full in full_patterns
            ):
                express_patterns.add(pattern)

    trip_rows = []
    for trip_id, trip in trip_map.items():
        sequence = base_sequences.get(trip_id, [])
        if not sequence:
            continue
        if trip["route_id"] == "MTN":
            base_start = sequence[0][2]
            for window in frequencies.get(trip_id, []):
                start = seconds(window["start_time"])
                end = seconds(window["end_time"])
                headway = int(window["headway_secs"] or 0)
                if headway <= 0:
                    continue
                approximate = 0 if window["exact_times"] == "1" else 1
                for departure in range(start, end, headway):
                    shift = departure - base_start
                    shifted = [[row[0], row[1] + shift, row[2] + shift, row[3], row[4]] for row in sequence]
                    trip_rows.append([
                        trip["route_id"], trip["service_id"], trip["trip_headsign"],
                        trip["direction_id"], shifted, approximate, headway if approximate else 0,
                        1 if trip["route_id"].startswith("L") and trip_pattern.get(trip_id) in express_patterns else 0
                    ])
        else:
            trip_rows.append([
                trip["route_id"], trip["service_id"], trip["trip_headsign"],
                trip["direction_id"], sequence, 0, 0,
                1 if trip_pattern.get(trip_id) in express_patterns else 0
            ])

    trip_rows.sort(key=lambda row: (row[0], row[1], row[2], row[4][0][2]))
    station_rows = sorted(
        [{"key": key, "name": value["name"], "routes": sorted(value["routes"]),
         "lat": round(sum(value["latitudes"]) / len(value["latitudes"]), 6) if value["latitudes"] else None,
         "lon": round(sum(value["longitudes"]) / len(value["longitudes"]), 6) if value["longitudes"] else None}
        for key, value in station_meta.items()],
        key=lambda row: row["name"].lower()
    )
    info = feed_info[0] if feed_info else {}
    result = {
        "expressPatternVersion": 2,
        "railNetworkVersion": 2,
        "stationCoordinatesVersion": 1,
        "version": info.get("feed_version") or "GTFS",
        "feedStart": iso_date(info.get("feed_start_date", "")),
        "feedEnd": iso_date(info.get("feed_end_date", "")),
        "routes": list(route_map.values()),
        "stops": stop_defs,
        "stations": station_rows,
        "calendar": calendar,
        "exceptions": exceptions,
        "trips": trip_rows
    }
    with open(destination, "w", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    exact = sum(1 for row in trip_rows if row[5] == 0)
    estimated = len(trip_rows) - exact
    express_count = sum(1 for row in trip_rows if row[7] == 1)
    express_by_route = defaultdict(int)
    for row in trip_rows:
        if row[7] == 1:
            express_by_route[row[0]] += 1
    print("GTFS convertido:", len(trip_rows), "salidas/viajes;", len(stop_defs), "paradas;", len(station_rows), "estaciones;", exact, "exactos;", estimated, "estimados por frecuencia")
    print("Patrones expresos:", len(express_patterns), "patrones;", express_count, "viajes;", dict(sorted(express_by_route.items())))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_gtfs.py archivo_gtfs.zip salida.json")
    main(sys.argv[1], sys.argv[2])
