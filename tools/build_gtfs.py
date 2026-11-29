#!/usr/bin/env python3
"""Convierte un GTFS DTPM en un JSON compacto para el planificador estático."""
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


def main(source, destination):
    with zipfile.ZipFile(source) as archive:
        agencies = read_csv(archive, "agency.txt")
        routes_all = read_csv(archive, "routes.txt")
        trips_all = read_csv(archive, "trips.txt")
        stop_times_all = read_csv(archive, "stop_times.txt")
        stops_all = read_csv(archive, "stops.txt")
        calendar = read_csv(archive, "calendar.txt")
        exceptions = read_csv(archive, "calendar_dates.txt")
        feed_info = read_csv(archive, "feed_info.txt")

    metro_agencies = {row["agency_id"] for row in agencies if "Metro" in row["agency_name"]}
    routes = [r for r in routes_all if r["agency_id"] in metro_agencies or r["route_id"] == "MTN"]
    route_ids = {r["route_id"] for r in routes}
    route_map = {}
    for row in routes:
        route_map[row["route_id"]] = {
            "id": row["route_id"],
            "name": row["route_long_name"] if row["route_id"] == "MTN" else (row["route_short_name"] or row["route_long_name"]),
            "color": "#" + (row["route_color"] or "52677d")
        }

    trips = [t for t in trips_all if t["route_id"] in route_ids]
    trip_map = {t["trip_id"]: t for t in trips}
    stop_times = [s for s in stop_times_all if s["trip_id"] in trip_map]
    stop_times.sort(key=lambda row: (row["trip_id"], int(row["stop_sequence"])))
    stops = {s["stop_id"]: s for s in stops_all}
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

    trip_rows = []
    current_trip = None
    current_sequence = []
    for row in stop_times:
        if current_trip is not None and row["trip_id"] != current_trip:
            trip = trip_map[current_trip]
            trip_rows.append([trip["route_id"], trip["service_id"], trip["trip_headsign"], trip["direction_id"], current_sequence])
            current_sequence = []
        current_trip = row["trip_id"]
        idx = stop_index[row["stop_id"]]
        current_sequence.append([
            idx,
            seconds(row["arrival_time"]),
            seconds(row["departure_time"]),
            0 if row["pickup_type"] == "1" else 1,
            0 if row["drop_off_type"] == "1" else 1
        ])
        station_meta[stop_defs[idx][1]]["routes"].add(trip_map[row["trip_id"]]["route_id"])
    if current_trip is not None:
        trip = trip_map[current_trip]
        trip_rows.append([trip["route_id"], trip["service_id"], trip["trip_headsign"], trip["direction_id"], current_sequence])

    station_rows = sorted(
        [{"key": key, "name": value["name"], "routes": sorted(value["routes"])} for key, value in station_meta.items()],
        key=lambda row: row["name"].lower()
    )
    info = feed_info[0] if feed_info else {}
    result = {
        "version": info.get("feed_version") or "GTFS",
        "feedStart": (info.get("feed_start_date", "")[:4] + "-" + info.get("feed_start_date", "")[4:6] + "-" + info.get("feed_start_date", "")[6:8]) if info.get("feed_start_date") else "",
        "feedEnd": (info.get("feed_end_date", "")[:4] + "-" + info.get("feed_end_date", "")[4:6] + "-" + info.get("feed_end_date", "")[6:8]) if info.get("feed_end_date") else "",
        "routes": list(route_map.values()),
        "stops": stop_defs,
        "stations": station_rows,
        "calendar": calendar,
        "exceptions": exceptions,
        "trips": trip_rows
    }
    with open(destination, "w", encoding="utf-8") as output:
        json.dump(result, output, ensure_ascii=False, separators=(",", ":"))
    print("GTFS convertido:", len(trip_rows), "viajes;", len(stop_defs), "paradas;", len(station_rows), "estaciones")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: build_gtfs.py archivo_gtfs.zip salida.json")
    main(sys.argv[1], sys.argv[2])
