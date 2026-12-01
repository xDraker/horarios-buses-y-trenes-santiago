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
    routes = [r for r in routes_all if r["agency_id"] in metro_agencies or r["route_id"] == "MTN"]
    route_ids = {r["route_id"] for r in routes}
    route_map = {}
    for row in routes:
        name = row["route_long_name"] if row["route_id"] == "MTN" else ("Línea " + row["route_short_name"][1:] if row["route_short_name"].startswith("L") else (row["route_short_name"] or row["route_long_name"]))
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
        stop_index[stop_id] = len(stop_defs)
        stop_defs.append([stop_id, station_key, name])
        station_meta.setdefault(station_key, {"key": station_key, "name": name, "routes": set()})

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
                        trip["direction_id"], shifted, approximate, headway if approximate else 0
                    ])
        else:
            trip_rows.append([
                trip["route_id"], trip["service_id"], trip["trip_headsign"],
                trip["direction_id"], sequence, 0, 0
            ])

    # Datos completos de salidas de RED para la pestaña Próximas Llegadas.
    # Se mantienen separados de Metro/Tren para no alterar el planificador ferroviario.
    bus_routes = [r for r in routes_all if r["agency_id"] in ("RM", "BAA")]
    bus_route_names = {r["route_id"]: (r["route_short_name"] or r["route_long_name"]) for r in bus_routes}
    bus_trip_map = {t["trip_id"]: t for t in trips_all if t["route_id"] in bus_route_names}
    bus_stop_ids = sorted({row["stop_id"] for row in stop_times_all if row["trip_id"] in bus_trip_map})
    bus_stops = {row["stop_id"]: row for row in stops_all}
    bus_stop_index = {stop_id: i for i, stop_id in enumerate(bus_stop_ids)}
    bus_stop_rows = [[stop_id, bus_stops[stop_id].get("stop_code", ""), bus_stops[stop_id]["stop_name"]]
                     for stop_id in bus_stop_ids]
    bus_sequences = defaultdict(list)
    for row in stop_times_all:
        if row["trip_id"] in bus_trip_map:
            idx = bus_stop_index[row["stop_id"]]
            bus_sequences[row["trip_id"]].append([
                int(row["stop_sequence"]), idx,
                seconds(row["arrival_time"]), seconds(row["departure_time"]),
                0 if row["pickup_type"] == "1" else 1
            ])
    for trip_id in bus_sequences:
        bus_sequences[trip_id].sort(key=lambda row: row[0])
    bus_frequency_map = defaultdict(list)
    for row in frequencies_all:
        if row["trip_id"] in bus_trip_map:
            bus_frequency_map[row["trip_id"]].append(row)

    bus_trip_rows = []
    for trip_id, trip in bus_trip_map.items():
        sequence = bus_sequences.get(trip_id, [])
        if not sequence:
            continue
        base_start = sequence[0][3]
        windows = bus_frequency_map.get(trip_id, [])
        if windows:
            for window in windows:
                start = seconds(window["start_time"])
                end = seconds(window["end_time"])
                headway = int(window["headway_secs"] or 0)
                if headway <= 0:
                    continue
                approximate = 0 if window.get("exact_times") == "1" else 1
                for departure in range(start, end, headway):
                    shift = departure - base_start
                    shifted = [[row[1], row[2] + shift, row[3] + shift, row[4]]
                               for row in sequence]
                    bus_trip_rows.append([
                        bus_route_names[trip["route_id"]], trip["service_id"],
                        trip["trip_headsign"], shifted, approximate,
                        headway if approximate else 0
                    ])
        else:
            bus_trip_rows.append([
                bus_route_names[trip["route_id"]], trip["service_id"],
                trip["trip_headsign"],
                [[row[1], row[2], row[3], row[4]] for row in sequence], 0, 0
            ])
    bus_trip_rows.sort(key=lambda row: (row[0], row[1], row[2], row[3][0][2]))

    trip_rows.sort(key=lambda row: (row[0], row[1], row[2], row[4][0][2]))
    station_rows = sorted(
        [{"key": key, "name": value["name"], "routes": sorted(value["routes"])} for key, value in station_meta.items()],
        key=lambda row: row["name"].lower()
    )
    info = feed_info[0] if feed_info else {}
    result = {
        "version": info.get("feed_version") or "GTFS",
        "feedStart": iso_date(info.get("feed_start_date", "")),
        "feedEnd": iso_date(info.get("feed_end_date", "")),
        "routes": list(route_map.values()),
        "stops": stop_defs,
        "stations": station_rows,
        "calendar": calendar,
        "exceptions": exceptions,
        "trips": trip_rows,
        "busStops": bus_stop_rows,
        "busTrips": bus_trip_rows
    }
    with open(destination, "w", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    exact = sum(1 for row in trip_rows if row[5] == 0)
    estimated = len(trip_rows) - exact
    print("GTFS convertido:", len(trip_rows), "salidas/viajes;", len(stop_defs), "paradas;", len(station_rows), "estaciones;", exact, "exactos;", estimated, "estimados por frecuencia")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_gtfs.py archivo_gtfs.zip salida.json")
    main(sys.argv[1], sys.argv[2])
