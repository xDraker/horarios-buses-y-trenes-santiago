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

def convert(path):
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
    if len(routes)<100 or not any(any(r["groups"].values()) for r in routes):
        raise ValueError("Incomplete PO")
    return {"routes":routes}

if __name__ == "__main__":
    data = convert(ROOT/"po.xlsx")
    (ROOT/"po-data.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
