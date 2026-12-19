"""Audit published files without calling transport providers."""
import argparse
import gzip
import json
import subprocess
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

SANTIAGO = ZoneInfo("America/Santiago")
ISSUE_TITLE = "[Datos] Vigencia de fuentes de transporte"

def audit(root, today):
    findings = []
    def record(source, level, message):
        findings.append((source, level, message))
    def check(source, fn):
        try:
            fn()
        except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError):
            record(source, "critical", "Archivo ausente, ilegible o incompleto.")
    def read(path):
        return json.loads((root / path).read_text(encoding="utf-8"))
    def gtfs():
        marker = read("gtfs-source.json")
        start, end = map(date.fromisoformat, (marker["feedStart"], marker["feedEnd"]))
        if start > end:
            raise ValueError("invalid window")
        if not start <= today <= end:
            record("GTFS", "critical", f"{marker['version']}: fuera de vigencia ({start} a {end}).")
        elif (end - today).days <= 14:
            record("GTFS", "warning", f"{marker['version']}: vence el {end} ({(end-today).days} días).")
        with gzip.open(root / "bus-data.json.gz", "rt", encoding="utf-8") as src:
            bus = json.load(src)["m"]
        rail = read("gtfs-data.json")
        for label, obj in (("RED", bus), ("Metro/Tren Nos", rail)):
            if tuple(date.fromisoformat(obj[key]) for key in ("feedStart", "feedEnd")) != (start, end):
                record(label, "critical", "Vigencia distinta del marcador GTFS publicado.")
    def efe():
        item = read("efe-trips.json")
        actual = date.fromisoformat(item["date"])
        if not isinstance(item["trips"], list) or not item["trips"] or item["tripCount"] != len(item["trips"]):
            raise ValueError("invalid EFE")
        if actual != today:
            record("EFE", "warning", f"Captura publicada: {actual}; fecha Santiago: {today}.")
    def published_age(name, path, threshold):
        if not (root / path).stat().st_size:
            raise ValueError("empty file")
        proc = subprocess.run(
            ["git", "log", "-1", "--format=%ct", "--", path], cwd=root, capture_output=True, text=True, check=True)
        if not proc.stdout.strip():
            raise ValueError("missing git history")
        changed = datetime.fromtimestamp(int(proc.stdout.strip()), SANTIAGO).date()
        if (today-changed).days > threshold:
            record(name, "info", f"Último cambio publicado: {changed}; revisar origen (no prueba que esté vencido).")
    check("GTFS", gtfs)
    check("EFE", efe)
    for name, path, threshold in (("PO", "po-data.json", 45), ("Metro Excel", "data.json", 45),
                                  ("REDTS", "redts-data.json.gz.b64", 45),
                                  ("REDTS primeras salidas", "redts-first-departures.json.gz.b64", 45)):
        check(name, lambda: published_age(name, path, threshold))
    return findings

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--today", type=date.fromisoformat, default=datetime.now(SANTIAGO).date())
    parser.add_argument("--report", type=Path)
    parser.add_argument("--output", type=Path)
    a = parser.parse_args()
    findings = audit(a.root, a.today)
    lines = [f"## Vigencia de datos publicados ({a.today}, Santiago)", ""]
    lines.extend(f"- **{source} ({level}):** {message}" for source, level, message in findings)
    if not findings:
        lines.append("Sin alertas de los controles configurados.")
    lines += ["", "El historial de archivos no confirma la vigencia oficial; este control no modifica datos."]
    report = "\n".join(lines) + "\n"
    print(report, end="")
    if a.report:
        a.report.write_text(report, encoding="utf-8")
    if a.output:
        with a.output.open("a", encoding="utf-8") as stream:
            stream.write(f"alert={str(any(level in ('warning', 'critical') for _, level, _ in findings)).lower()}\n")

if __name__ == "__main__":
    main()
