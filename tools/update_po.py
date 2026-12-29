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


# The ten explicitly reviewed families in PR #126. This is a lineage,
# not a declaration of permanent operator transfers. Keep all physical
# unit/TS variants and the original named worksheets.
REASSIGNMENTS = {
    "U15_B03": "U8_B03", "U15_B30N": "U8_B30N",
    "U15_105": "U8_105", "U15_B20": "U8_B20", "U15_B29": "U8_B29",
    "U4_105C": "U8_105C", "U15_B04": "U9_B04", "U4_F06": "U9_F06",
    "U14_F25": "U9_F25", "U15_F25E": "U9_F25E",
}


def physical_identity(route):
    return str(route["unit"]).strip().upper().removeprefix("U")+"|"+str(route["ts"]).strip().upper()


def sheet_identity(route):
    return str(route["id"]).strip().upper()


def lineage(route, aliases=None):
    key=sheet_identity(route)
    return (aliases or {}).get(physical_identity(route),route.get("lineage") or REASSIGNMENTS.get(key,key))


def known_lineage(route,aliases=None):
    key=sheet_identity(route)
    return key in REASSIGNMENTS or key in REASSIGNMENTS.values() or physical_identity(route) in (aliases or {})


def validate_routes(data):
    routes = data["routes"]
    if not routes or len({sheet_identity(r) for r in routes}) != len(routes) or len({physical_identity(r) for r in routes}) != len(routes):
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
    by_id = {physical_identity(r): r for r in updates}
    # Keep original ordering and preserve every route absent from the workbook.
    merged = [by_id.pop(physical_identity(r), r) for r in previous]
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


def select_ordinary_routes(data, day):
    """Use dated records; permanent assignment events only come from the
    verified ordinary consolidated workflow. No expiry is extended."""
    selected={}
    for route in data.get("history",data.get("routes",[])):
        start,end=validity_range(route)
        if not start<=day<=end:continue
        key=physical_identity(route)
        if key not in selected or start>=selected[key][0]:selected[key]=(start,route)
    families={}
    for start,route in selected.values():families.setdefault(lineage(route,data.get("ordinary_lineages",{})),[]).append((start,route))
    result=[]
    assignments=data.get("ordinary_assignments",{})
    for key,rows in families.items():
        events=[e for e in assignments.get(key,[]) if e["from"]<=day]
        if events:
            assigned=max(events,key=lambda e:e["from"])["identity"]
            result.extend(r for _,r in rows if physical_identity(r)==assigned)
        elif len(rows)>1:
            # Newer dated ordinary/partial timetable takes priority only
            # within its own validity. Keep equally dated variants distinct.
            latest=max(start for start,_ in rows)
            result.extend(r for start,r in rows if start==latest)
        else:result.extend(r for _,r in rows)
    return result


def verified_ordinary_lineages(existing,incoming,special_pairs):
    """Link exact historical special pairs only upon their subsequent
    appearance in the complete ordinary consolidated PO. Neither a special
    package on its own nor an equal public code establishes permanence."""
    aliases=dict(existing.get("ordinary_lineages",{}))
    prior=[*existing.get("history",[]),*existing.get("routes",[])]
    def exact(route,ref):
        return physical_identity(route)==physical_identity(ref) and str(route["route"]).strip().upper()==str(ref["route"]).strip().upper()
    for pair in special_pairs:
        before=[r for r in prior if exact(r,pair["from"])]
        after=[r for r in incoming["routes"] if exact(r,pair["to"])]
        if not before or len(after)!=1:continue
        old,new=before[-1],after[0]
        key=lineage(old,aliases)
        target=lineage(new,aliases)
        if known_lineage(new,aliases) and target!=key:
            raise ValueError("Asignación ordinaria incompatible para "+physical_identity(new))
        aliases[physical_identity(old)]=key
        aliases[physical_identity(new)]=key
    return aliases


def confirm_ordinary_assignments(existing,incoming,observed_on,aliases):
    """Full official ordinary import only: exactly one member of a known
    family in that consolidated PO, with previous evidence of another unit/TS.
    Store effective assignments as a timeline, not an eternal fixed map.
    A later ordinary source may confirm the previous identity again."""
    events={key:[dict(e) for e in values] for key,values in existing.get("ordinary_assignments",{}).items()}
    previous=[*existing.get("history",[]),*existing.get("routes",[])]
    for key in set(REASSIGNMENTS.values())|set(aliases.values()):
        candidates=[r for r in incoming["routes"] if lineage(r,aliases)==key]
        if len(candidates)!=1:continue
        route=candidates[0];start,end=validity_range(route)
        if end<observed_on:continue
        identity=physical_identity(route)
        # The explicit lineage must also agree on the public service code.
        former=[r for r in previous if lineage(r,aliases)==key and physical_identity(r)!=identity
                and str(r["route"]).strip().upper()==str(route["route"]).strip().upper()]
        if not former and key not in events:continue
        timeline=sorted(events.get(key,[]),key=lambda e:e["from"])
        # Retract a not-yet-effective announcement only upon a verified
        # replacement, never when a special PO or incomplete source arrives.
        timeline=[e for e in timeline if e["from"]<=observed_on or e["identity"]==identity]
        if timeline and timeline[-1]["identity"]==identity:
            events[key]=timeline
            continue
        if (timeline and start<=timeline[-1]["from"]) or any(validity_range(r)[0]>start for r in former):
            # Old spreadsheet validity can predate a subsequent change.
            # Observed ordinary replacement must not rewrite past assignments.
            start=max(observed_on,start)
        event={"from":start,"identity":identity,"unit":str(route["unit"]),
               "ts":str(route["ts"]),"source":"PO ordinario oficial"}
        if timeline and timeline[-1]["from"]==start:timeline[-1]=event
        else:timeline.append(event)
        events[key]=timeline
    return {key:values for key,values in events.items() if values}


def retain_history(existing, incoming, partial, official_full=False, observed_on=None, special_pairs=()):
    current = merge_partial(existing, incoming) if partial else incoming
    aliases=existing.get("ordinary_lineages",{})
    if official_full:
        if partial or observed_on is None:raise ValueError("Reasignación definitiva requiere PO ordinario consolidado oficial")
        aliases=verified_ordinary_lineages(existing,incoming,special_pairs)
    history = {}
    for route in [*existing.get("history", []), *existing.get("routes", []), *incoming["routes"]]:
        start, end = validity_range(route)
        item={**route,"valid_from":start,"valid_to":end}
        if known_lineage(route,aliases):item["lineage"]=lineage(route,aliases)
        history[(physical_identity(route),start,end)] = item
    assignments=existing.get("ordinary_assignments",{})
    if official_full:
        if partial or observed_on is None:raise ValueError("Reasignación definitiva requiere PO ordinario consolidado oficial")
        assignments=confirm_ordinary_assignments(existing,incoming,observed_on,aliases)
    result={**current,"history":list(history.values())}
    if aliases:result["ordinary_lineages"]=aliases
    else:result.pop("ordinary_lineages",None)
    if assignments:result["ordinary_assignments"]=assignments
    else:result.pop("ordinary_assignments",None)
    return result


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
