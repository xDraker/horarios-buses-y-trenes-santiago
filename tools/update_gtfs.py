#!/usr/bin/env python3
"""Detecta el GTFS vigente publicado por DTPM y actualiza los datos solo si cambia."""
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile
from datetime import date, datetime
from zoneinfo import ZoneInfo
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_PAGE = "https://www.dtpm.cl/index.php/gtfs-vigente"
REQUIRED_FILES = (
    "agency.txt", "routes.txt", "trips.txt", "stop_times.txt", "stops.txt",
    "calendar.txt", "calendar_dates.txt", "frequencies.txt", "feed_info.txt",
)


class GTFSLinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "a":
            return
        href = dict(attrs).get("href", "")
        absolute = urllib.parse.urljoin(SOURCE_PAGE, href)
        parsed = urllib.parse.urlparse(absolute)
        if (parsed.hostname in ("www.dtpm.cl", "dtpm.cl")
                and parsed.path.lower().endswith(".zip")
                and "/descargas/gtfs/" in parsed.path.lower()):
            self.links.append(absolute)


def request(url):
    req = urllib.request.Request(
        url, headers={"User-Agent": "HorariosBusesTrenesGTFSUpdater/1.0"}
    )
    return urllib.request.urlopen(req, timeout=90)


def discover_feeds():
    with request(SOURCE_PAGE) as response:
        html = response.read().decode("utf-8", errors="replace")
    parser = GTFSLinkParser()
    parser.feed(html)
    # No confiar en el orden HTML: puede incluir publicaciones históricas.
    links = list(dict.fromkeys(parser.links))
    if not links:
        raise RuntimeError("No se encontró ningún ZIP GTFS en la página oficial DTPM.")
    return links



def today_santiago():
    """Fecha local de Santiago, independiente de la zona horaria del runner."""
    return datetime.now(ZoneInfo("America/Santiago")).date()


def feed_sort_key(url):
    """Devuelve (fecha de inicio, versión) cuando el nombre identifica el feed."""
    filename = Path(urllib.parse.urlparse(url).path).name
    match = re.search(r"(?<!\d)(20\d{6})(?!\d)", filename)
    if not match:
        return None
    try:
        start = date(int(match.group(1)[:4]), int(match.group(1)[4:6]), int(match.group(1)[6:8]))
    except ValueError:
        return None
    version_match = re.search(r"_v(\d+)", filename, re.IGNORECASE)
    version = int(version_match.group(1)) if version_match else 0
    return start, version


def order_feed_candidates(links, today=None):
    """Ordena por nombre como pista, pero nunca decide vigencia por la fecha del ZIP.

    La vigencia real se determina exclusivamente con feed_start_date y
    feed_end_date leídas desde feed_info.txt dentro de cada GTFS.
    """
    unique = list(dict.fromkeys(links))
    dated = [(feed_sort_key(url), url) for url in unique]
    dated.sort(
        key=lambda item: item[0] or (date.min, 0),
        reverse=True,
    )
    return [url for _, url in dated]



def feed_is_current(metadata, today):
    """La fecha de vigencia del GTFS se obtiene de feed_info.txt, no del ZIP."""
    start = date.fromisoformat(metadata["feedStart"])
    end = date.fromisoformat(metadata["feedEnd"])
    return start <= today <= end


def warn_and_keep_previous(message):
    """No elimina ni reemplaza los datasets anteriores ante una actualización fallida."""
    gtfs_path = ROOT / "gtfs-data.json"
    bus_path = ROOT / "bus-data.json.gz"
    if gtfs_path.exists() and bus_path.exists():
        try:
            current = json.loads(gtfs_path.read_text(encoding="utf-8"))
            end = current.get("feedEnd", "fecha desconocida")
        except (OSError, json.JSONDecodeError):
            end = "fecha desconocida"
        print(f"ADVERTENCIA: {message}")
        print(f"Se conservan los últimos datos GTFS válidos (vigencia informada hasta {end}).")
        if end != "fecha desconocida" and end < today_santiago().isoformat():
            print("ADVERTENCIA: el GTFS conservado está vencido; los horarios pueden no estar vigentes.")
        return True
    return False


def download(url, destination):
    digest = hashlib.sha256()
    with request(url) as response, open(destination, "wb") as output:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            digest.update(chunk)
    return digest.hexdigest()


def validate_zip(path):
    with zipfile.ZipFile(path) as archive:
        bad_member = archive.testzip()
        if bad_member:
            raise RuntimeError(f"El ZIP tiene un archivo dañado: {bad_member}")
        names = set(archive.namelist())
        missing = [name for name in REQUIRED_FILES if name not in names]
        if missing:
            raise RuntimeError("El GTFS no contiene los archivos requeridos: " + ", ".join(missing))

        def read_rows(name):
            with archive.open(name) as stream:
                return list(csv.DictReader(
                    line.decode("utf-8-sig") for line in stream
                ))

        agencies = read_rows("agency.txt")
        routes = read_rows("routes.txt")
        trips = read_rows("trips.txt")
        stops = read_rows("stops.txt")
        feed_info = read_rows("feed_info.txt")

    agency_ids = {row.get("agency_id", "") for row in agencies}
    metro_routes = [row for row in routes if row.get("agency_id") == "M" or row.get("route_id") in ("MTN", "MTR")]
    bus_routes = [row for row in routes if row.get("agency_id") in ("RM", "BAA")]
    if not metro_routes or not bus_routes:
        raise RuntimeError(
            "El GTFS no contiene las agencias/rutas esperadas para Metro, Tren Nos y RED."
        )
    if len(trips) < 100 or len(stops) < 100:
        raise RuntimeError("El GTFS parece incompleto: cantidad insuficiente de viajes o paradas.")
    info = feed_info[0] if feed_info else {}
    start, end = info.get("feed_start_date", ""), info.get("feed_end_date", "")
    try:
        start_date = date(int(start[:4]), int(start[4:6]), int(start[6:8]))
        end_date = date(int(end[:4]), int(end[4:6]), int(end[6:8]))
    except (ValueError, TypeError):
        raise RuntimeError("feed_info.txt no contiene fechas de vigencia válidas.")
    if end_date < start_date:
        raise RuntimeError("La fecha de término del GTFS es anterior a la fecha de inicio.")
    return {
        "version": info.get("feed_version") or "GTFS",
        "feedStart": f"{start[:4]}-{start[4:6]}-{start[6:8]}",
        "feedEnd": f"{end[:4]}-{end[4:6]}-{end[6:8]}",
        "agencies": sorted(agency_ids),
        "metroRoutes": len(metro_routes),
        "busRoutes": len(bus_routes),
        "trips": len(trips),
        "stops": len(stops),
    }


def validate_outputs(gtfs_path, bus_path):
    with open(gtfs_path, encoding="utf-8") as source:
        gtfs = json.load(source)
    import gzip
    with open(bus_path, "rb") as source:
        bus = json.loads(gzip.decompress(source.read()).decode("utf-8"))

    if not (gtfs.get("routes") and len(gtfs["routes"]) >= 5
            and len(gtfs.get("stops", [])) >= 100
            and len(gtfs.get("stations", [])) >= 30
            and len(gtfs.get("trips", [])) >= 100
            and gtfs.get("feedStart") and gtfs.get("feedEnd")):
        raise RuntimeError("La tabla GTFS de Metro/Tren generada no superó las validaciones de contenido.")
    located_stations = sum(
        isinstance(station.get("lat"), (int, float))
        and isinstance(station.get("lon"), (int, float))
        for station in gtfs.get("stations", [])
    )
    if located_stations < max(1, int(len(gtfs.get("stations", [])) * 0.8)):
        raise RuntimeError(
            f"El GTFS generado solo contiene coordenadas para {located_stations} "
            f"de {len(gtfs.get('stations', []))} estaciones."
        )
    if not (bus.get("r") and bus.get("s") and len(bus["s"]) >= 50
            and bus.get("m", {}).get("feedStart") and bus.get("m", {}).get("feedEnd")):
        raise RuntimeError("La tabla de buses generada no superó las validaciones de contenido.")


def main():
    marker_path = ROOT / "gtfs-source.json"
    old_marker = {}
    if marker_path.exists():
        try:
            old_marker = json.loads(marker_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            print("El marcador GTFS anterior no se puede leer; se volverá a validar el feed.")

    today = today_santiago()
    try:
        candidates = order_feed_candidates(discover_feeds(), today)
    except Exception as error:
        if warn_and_keep_previous(f"No se pudo consultar la publicación DTPM: {error}"):
            return
        raise

    if not candidates:
        if warn_and_keep_previous(f"No hay publicaciones GTFS que hayan iniciado vigencia al {today.isoformat()}."):
            return
        raise RuntimeError("No hay un GTFS candidato y tampoco existen datos anteriores utilizables.")

    with tempfile.TemporaryDirectory(prefix="gtfs-update-") as temp_dir:
        temp_dir = Path(temp_dir)
        selected = None
        for index, candidate_url in enumerate(candidates):
            candidate_path = temp_dir / f"dtpm-gtfs-{index}.zip"
            try:
                candidate_sha = download(candidate_url, candidate_path)
                candidate_metadata = validate_zip(candidate_path)
                if not feed_is_current(candidate_metadata, today):
                    print(
                        f"Se descarta GTFS fuera de vigencia "
                        f"({candidate_metadata['feedStart']} a {candidate_metadata['feedEnd']}): "
                        f"{candidate_url}"
                    )
                    continue
                selected = (candidate_url, candidate_sha, candidate_path, candidate_metadata)
                break
            except Exception as error:
                print(f"Se descarta GTFS {candidate_url}: {error}")

        if not selected:
            if warn_and_keep_previous(f"No se encontró un GTFS DTPM válido y vigente para {today.isoformat()}."):
                return
            raise RuntimeError("No se encontró un GTFS válido y no hay datos anteriores que conservar.")

        source_url, sha256, zip_path, metadata = selected
        existing_gtfs = ROOT / "gtfs-data.json"
        needs_bus_schedule = True
        needs_express_patterns = True
        needs_station_coordinates = True
        if existing_gtfs.exists():
            try:
                current_gtfs = json.loads(existing_gtfs.read_text(encoding="utf-8"))
                needs_express_patterns = current_gtfs.get("expressPatternVersion") != 2 or current_gtfs.get("railNetworkVersion") != 2
                needs_station_coordinates = current_gtfs.get("stationCoordinatesVersion") != 1
            except (OSError, json.JSONDecodeError):
                needs_express_patterns = True
            try:
                import gzip
                current_bus = ROOT / "bus-data.json.gz"
                if current_bus.exists():
                    with gzip.open(current_bus, "rt", encoding="utf-8") as source:
                        bus_index = json.load(source)
                    needs_bus_schedule = bus_index.get("m", {}).get("arrivalsIndexVersion") != 1 or any(key not in bus_index for key in ("poDestinations", "poPatterns", "poStopOffsets"))
            except (OSError, EOFError, json.JSONDecodeError):
                needs_bus_schedule = True
        if old_marker.get("sha256") == sha256 and not needs_bus_schedule and not needs_express_patterns and not needs_station_coordinates:
            print("El GTFS publicado por DTPM no cambió; se conservan los datos actuales.")
            return

        print("GTFS vigente seleccionado:", source_url)
        gtfs_out = temp_dir / "gtfs-data.json"
        bus_out = temp_dir / "bus-data.json.gz"
        subprocess.run(
            [sys.executable, str(ROOT / "tools/build_gtfs.py"), str(zip_path), str(gtfs_out)],
            cwd=ROOT, check=True,
        )
        subprocess.run(
            [sys.executable, str(ROOT / "tools/build_bus_data.py"), str(zip_path), str(bus_out)],
            cwd=ROOT, check=True,
        )
        validate_outputs(gtfs_out, bus_out)

        # No tocar los datos publicados hasta que ambos nuevos datasets sean válidos.
        os.replace(gtfs_out, ROOT / "gtfs-data.json")
        os.replace(bus_out, ROOT / "bus-data.json.gz")
        marker = {
            "source": source_url,
            "sha256": sha256,
            "filename": Path(urllib.parse.urlparse(source_url).path).name,
            **metadata,
        }
        marker_path.write_text(
            json.dumps(marker, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(
            "Actualización validada:",
            metadata["version"], metadata["feedStart"], "a", metadata["feedEnd"],
        )


if __name__ == "__main__":
    main()
