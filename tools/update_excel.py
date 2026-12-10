import base64, gzip, json, sys, tempfile, hashlib
from pathlib import Path
from datetime import datetime, date, time, timedelta
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
import update_gtfs as gtfs
import build_bus_data as bus

ROOT = Path(__file__).resolve().parents[1]

def value(c):
    v = c.value
    if isinstance(v, time):
        return v.strftime("%H:%M:%S" if v.second else "%H:%M")
    if isinstance(v, timedelta):
        n = int(v.total_seconds())
        return f"{n//3600:02}:{n//60%60:02}:{n%60:02}"
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    return "" if v is None else v

def color(c):
    return "#" + c.rgb[-6:] if c is not None and c.type == "rgb" else None

def cell(c):
    result = {"v": value(c)}
    if c.has_style:
        s = {"bold": bool(c.font.bold), "italic": bool(c.font.italic),
             "fontSize": c.font.sz, "align": c.alignment.horizontal,
             "valign": c.alignment.vertical, "numberFormat": c.number_format}
        if c.fill.patternType == "solid":
            s["bg"] = color(c.fill.fgColor)
        s["color"] = color(c.font.color)
        result["s"] = {k:v for k,v in s.items() if v is not None}
    return result

def convert(path, visible_only=False):
    book = load_workbook(path, data_only=True)
    sheets = []
    for ws in book.worksheets:
        if visible_only and ws.sheet_state != "visible":
            continue
        if ws.max_row * ws.max_column > 500000:
            raise ValueError("Excel demasiado grande")
        rows = [[cell(c) for c in row] for row in ws.iter_rows()]
        if not any(c["v"] != "" for row in rows for c in row):
            continue
        sheets.append({"name":ws.title,"rows":rows,"maxRow":ws.max_row,
                       "maxCol":ws.max_column,
                       "widths":{k:d.width for k,d in ws.column_dimensions.items()},
                       "heights":{str(k):d.height for k,d in ws.row_dimensions.items() if d.height}})
    if not sheets:
        raise ValueError("Excel vacío")
    return {"title":path.stem,"source":path.name,"sheets":sheets}

def main(mode):
    canonical = ROOT / (mode + ".xlsx")
    pattern = "*RED-TS*.xlsx" if mode == "redts" else "*Metro*.xlsx"
    candidates = [p for p in ROOT.glob(pattern) if p != canonical]
    if not canonical.exists() and len(candidates) != 1:
        raise ValueError("Subir exactamente un Excel correspondiente")
    path = canonical if canonical.exists() else candidates[0]
    payload = convert(path, visible_only=(mode == "metro"))
    if mode == "metro":
        old = json.loads((ROOT/"data.json").read_text())
        book = load_workbook(path, read_only=True, data_only=True)
        try:
            hidden = {ws.title for ws in book.worksheets if ws.sheet_state != "visible"}
        finally:
            book.close()
        if not ({s["name"] for s in old["sheets"]} - hidden).issubset({s["name"] for s in payload["sheets"]}):
            raise ValueError("Faltan hojas de Metro esperadas")
        (ROOT/"data.json").write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8")
    elif mode == "redts":
        target = ROOT/"redts-data.json.gz.b64"
        old = target.read_bytes()
        try:
            target.write_bytes(base64.b64encode(gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode(),mtime=0)))
            starts, ends = bus.load_redts_rules()
            if len(starts) < 500 or len(ends) != len(starts):
                raise ValueError("RED-TS incompleto")
            marker = json.loads((ROOT/"gtfs-source.json").read_text())
            with tempfile.TemporaryDirectory() as tmp:
                archive = Path(tmp)/"gtfs.zip"
                out = Path(tmp)/"bus.gz"
                if gtfs.download(marker["source"], archive) != marker["sha256"]:
                    raise ValueError("GTFS distinto del publicado")
                if not gtfs.feed_is_current(gtfs.validate_zip(archive),gtfs.today_santiago()):
                    raise ValueError("GTFS publicado vencido")
                bus.main(str(archive),str(out))
                gtfs.validate_outputs(ROOT/"gtfs-data.json",out)
                (ROOT/"bus-data.json.gz").write_bytes(out.read_bytes())
        except Exception:
            target.write_bytes(old)
            raise
    else:
        raise ValueError(mode)
    if "--remove-source" in sys.argv[2:]:
        path.unlink()

if __name__ == "__main__":
    main(sys.argv[1])
