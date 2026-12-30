#!/usr/bin/env python3
"""Generate lightweight, verifiable README metadata from the published PO."""
import argparse
import gzip
import hashlib
import json
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def download_date(value):
    if not isinstance(value, str):
        raise ValueError("Fecha de descarga especial no informada")
    if len(value) == 10:
        return date.fromisoformat(value)
    timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if timestamp.tzinfo is None:
        raise ValueError("La fecha de descarga requiere zona horaria")
    return timestamp.astimezone(ZoneInfo("America/Santiago")).date()


def metadata(compressed):
    payload = json.loads(gzip.decompress(compressed))
    if payload.get("schema") != 1 or not isinstance(payload.get("packages"), list):
        raise ValueError("Dataset PO especial inválido")
    packages = payload["packages"]
    latest = max((download_date(p.get("downloadedAt")) for p in packages), default=None)
    day = latest.isoformat() if latest is not None else None
    return {
        "schema": 1,
        "downloadedAt": day,
        "badgeDate": day or "Sin datos",
        "packageCount": len(packages),
        "dataSha256": hashlib.sha256(compressed).hexdigest(),
    }


def write_marker(source, target):
    result = json.dumps(metadata(source.read_bytes()), ensure_ascii=False, indent=2) + "\n"
    if target.exists() and target.read_text(encoding="utf-8") == result:
        return False
    tmp = target.with_suffix(".tmp")
    try:
        tmp.write_text(result, encoding="utf-8")
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=ROOT / "po-special-data.json.gz")
    parser.add_argument("--output", type=Path, default=ROOT / "po-special-source.json")
    args = parser.parse_args()
    write_marker(args.data, args.output)


if __name__ == "__main__":
    main()
