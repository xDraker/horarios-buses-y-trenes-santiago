#!/usr/bin/env python3
"""Actualiza en un solo paso las versiones de caché de la aplicación.

Uso:
  python tools/bump_version.py
  python tools/bump_version.py 20261203-1200
"""
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
VERSION_QUERY = re.compile(r"([?&]v=)[A-Za-z0-9._-]+")
SERVICE_WORKER_VERSION = re.compile(r"(const APP_ASSET_VERSION = ')[^']*(')")


def main():
    version = (
        sys.argv[1]
        if len(sys.argv) > 1
        else datetime.now(ZoneInfo("America/Santiago")).strftime("%Y%m%d-%H%M")
    )
    if not re.fullmatch(r"[A-Za-z0-9._-]+", version):
        raise SystemExit("La versión solo puede contener letras, números, punto, guion y guion bajo.")

    for filename in ("index.html", "aviso-legal.html", "manifest.json", "README.md"):
        path = ROOT / filename
        original = path.read_text(encoding="utf-8")
        updated, count = VERSION_QUERY.subn(r"\g<1>" + version, original)
        if count:
            path.write_text(updated, encoding="utf-8")
        print(f"{filename}: {count} referencia(s) actualizada(s)")

    sw_path = ROOT / "service-worker.js"
    sw_original = sw_path.read_text(encoding="utf-8")
    sw_updated, count = SERVICE_WORKER_VERSION.subn(
        lambda match: match.group(1) + version + match.group(2),
        sw_original,
    )
    if count != 1:
        raise SystemExit("No se encontró exactamente una constante APP_ASSET_VERSION.")
    sw_path.write_text(sw_updated, encoding="utf-8")
    print(f"service-worker.js: APP_ASSET_VERSION = {version}")


if __name__ == "__main__":
    main()
