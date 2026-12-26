"""Convert official PO itinerary sheets, excluding vehicle types and capacities."""
import json
import re
from datetime import time, datetime, timedelta
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]

def clock(v):
    if v is None or v == "" or v == "-":
        return None
    if isinstance(v, (time, datetime)):
        return v.strftime("%H:%M:%S" if v.second else "%H:%M")
    if isinstance(v, timedelta):
        n = int(v.total_seconds())
        return f"{n//3600:02}:{n//60%60:02}:{n%60:02}"
    if isinstance(v, str) and re.fullmatch(r"\d{1,2}:\d{2}(:\d{2})?", v.strip()):
        return v.strip()
    raise ValueError(f"Unexpected departure time: {v!r}")

def convert(path, partial=False):
    book = load_workbook(path, read_only=True, data_only=True)
    routes = []
    for ws in book:
        if not re.match(r"^U\d+_", ws.title) or "capacidades" in ws.title.lower():
            continue
        ws.reset_dimensions()
        rows = iter(ws.values)
        header = [next(rows) for _ in range(9)]
        if str(header[8][0]).strip().lower() != "no salida":
            raise ValueError(f"Unexpected header: {ws.title}")
        groups = {}
        for i in range(1,25,4):
            day, period = str(header[6][i]), str(header[7][i])
            if day not in ("Laboral","Sábado","Domingo y Festivos") or period not in ("Diurno","Nocturno"):
                raise ValueError(f"Unexpected group: {ws.title}: {day} {period}")
            groups[day+"|"+period] = []
        for row in rows:
            if not row or not isinstance(row[0], (int,float)):
                continue
            for i,key in zip(range(1,25,4),groups):
                a,b = (clock(row[j]) if j<len(row) else None for j in (i,i+2))
                if a is not None or b is not None:
                    groups[key].append([a,b])
        routes.append({"id":ws.title,"unit":str(header[0][3]),"ts":str(header[1][3]),"route":str(header[2][3]),"validity":str(header[4][3]),"groups":groups})
    book.close()
    if len(routes) < (1 if partial else 100) or not any(any(r["groups"].values()) for r in routes):
        raise ValueError("Incomplete PO")
    return {"routes":routes}

def is_po_source(path):
    name = path.stem.lower()
    return (path.suffix.lower() == ".xlsx" and not path.name.startswith("~$")
            and ("po" in name or "anexo 8" in name or "anexos 8" in name))


def is_partial_source(path):
    return bool(re.search(r"\bparcial\b", path.stem.replace("_", " "), re.IGNORECASE))


# Explicit service lineage, not a general merge by public route.
REASSIGNMENTS = {
    "U15_B03": "U8_B03", "U15_B30N": "U8_B30N",
    "U15_105": "U8_105", "U15_B20": "U8_B20",
    "U15_B29": "U8_B29", "U4_105C": "U8_105C",
    "U15_B04": "U9_B04", "U4_F06": "U9_F06",
    "U14_F25": "U9_F25", "U15_F25E": "U9_F25E",
}

def identity(route):
    key = route["id"].strip().upper()
    return REASSIGNMENTS.get(key, key)


def validate_routes(data):
    routes = data["routes"]
    if not routes or len({identity(r) for r in routes}) != len(routes):
        raise ValueError("Empty or duplicate PO routes")
    expected = {d+"|"+p for d in ("Laboral", "Sábado", "Domingo y Festivos")
                for p in ("Diurno", "Nocturno")}
    for route in routes:
        if set(route["groups"]) != expected:
            raise ValueError(f"Incomplete groups: {route['id']}")
        if not all(isinstance(route.get(k), str) and route[k].strip()
                   for k in ("id", "unit", "ts", "route", "validity")):
            raise ValueError("Invalid PO route identity")
    return routes


def merge_partial(existing, incoming):
    previous = validate_routes(existing)
    updates = validate_routes(incoming)
    if len(previous) < 100:
        raise ValueError("Incomplete existing PO baseline")
    if any(not any(r["groups"].values()) for r in updates):
        raise ValueError("Partial PO contains a route without departures")
    by_id = {identity(r): r for r in updates}
    # Keep original ordering and preserve every route absent from the workbook.
    merged = [by_id.pop(identity(r), r) for r in previous]
    merged.extend(by_id.values())
    result = {**existing, "routes": merged}
    validate_routes(result)
    return result


def validity_range(route):
    value = route["validity"]
    match = re.fullmatch(r"\s*(\d{2}-\d{2}-\d{2})\s+al\s+(\d{2}-\d{2}-\d{2})\s*", value)
    if not match:
        raise ValueError(f"Unrecognized PO validity: {value}")
    start, end = (datetime.strptime(v, "%m-%d-%y").date().isoformat() for v in match.groups())
    if start > end:
        raise ValueError(f"Reversed PO validity: {value}")
    return start, end


def retain_history(existing, incoming, partial):
    current = merge_partial(existing, incoming) if partial else incoming
    history = {}
    for route in [*existing.get("history", []), *existing.get("routes", []), *incoming["routes"]]:
        start, end = validity_range(route)
        history[(identity(route), start, end)] = {**route, "identity": identity(route), "valid_from": start, "valid_to": end}
    # Operator transfers are indefinite; an expired new timetable must not
    # reactivate the former operator's timetable.
    transfers = dict(existing.get("operator_transfers", {}))
    for route in incoming["routes"]:
        raw = route["id"].strip().upper()
        if raw in REASSIGNMENTS:
            key = identity(route)
            start, _ = validity_range(route)
            previous = transfers.get(key)
            if previous is None or start < previous["from"]:
                transfers[key] = {"from": start, "unit": route["unit"]}
    return {**current, "history": list(history.values()), "operator_transfers": transfers}


def main():
    sources = sorted(p for p in ROOT.iterdir()
                     if p.is_file() and is_po_source(p))
    if not sources:
        print("No PO Excel found")
        return
    if len(sources) != 1:
        raise ValueError(f"Multiple PO Excel files: {sources}")
    source = sources[0]
    partial = is_partial_source(source)
    data = convert(source, partial=partial)
    validate_routes(data)
    target = ROOT / "po-data.json"
    if partial:
        if not target.is_file():
            raise ValueError("Partial PO requires an existing consolidated baseline")
        # Baseline is loaded below; retain_history validates partial merges.
    baseline = json.loads(target.read_text(encoding="utf-8")) if target.is_file() else {"routes": []}
    data = retain_history(baseline, data, partial)
    temp = target.with_suffix(".json.tmp")
    try:
        temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"),
                                   allow_nan=False), encoding="utf-8")
        if json.loads(temp.read_text(encoding="utf-8")) != data:
            raise ValueError("PO JSON validation failed")
        temp.replace(target)
        source.unlink()
        print(f"PO {'partial' if partial else 'full'} import: {len(data['routes'])} total routes")
    finally:
        temp.unlink(missing_ok=True)

if __name__ == "__main__":
    main()
