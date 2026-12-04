"""Reconstruct EFE trips from exact pairwise timetable evidence."""
import json
import argparse
from pathlib import Path
from update_efe import STATIONS

def reconstruct(data):
    stations = list(STATIONS.values())
    pairs = {}
    for service in data["services"]:
        key = (service["origin"], service["destination"])
        pairs.setdefault(key,set()).update((j["departure"],j["arrival"]) for j in service["journeys"])
    unique = sum(map(len,pairs.values()))
    trips = []
    for seq in (stations, stations[::-1]):
        remaining = {k:set(v) for k,v in pairs.items() if seq.index(k[0]) < seq.index(k[1])}
        for i,a in enumerate(seq[:-1]):
            later = [b for b in seq[i+1:] if (a,b) in remaining]
            while any(remaining[a,b] for b in later):
                dep = min(t for b in later for t,u in remaining[a,b])
                stops = [(a,None,dep)]
                dests = []
                for b in later:
                    hits = {u for t,u in remaining[a,b] if t == dep}
                    if len(hits)>1:
                        raise ValueError(f"Ambiguous arrival: {a} {dep} {b}")
                    if hits:
                        dests.append((b,next(iter(hits))))
                for j,(b,arr) in enumerate(dests):
                    candidates = None
                    for c,u in dests[j+1:]:
                        opts = {t for t,v in remaining.get((b,c),set()) if v == u}
                        candidates = opts if candidates is None else candidates & opts
                    if candidates is not None and len(candidates)!=1:
                        raise ValueError(f"Ambiguous departure: {b} {arr}")
                    stops.append((b,arr,next(iter(candidates)) if candidates else None))
                for j,(b,arr,t) in enumerate(stops):
                    for c,u,_ in stops[j+1:]:
                        remaining[b,c].remove((t,u))
                trips.append({"origin":a,"destination":stops[-1][0],"stops":[{"station":b,"arrival":arr,"departure":t} for b,arr,t in stops]})
        if any(remaining.values()):
            raise ValueError("Unmatched pair records")
    # Round-trip validation: no missing or invented pair records.
    rebuilt = {}
    for trip in trips:
        for i,a in enumerate(trip["stops"]):
            for b in trip["stops"][i+1:]:
                key = (a["station"],b["station"])
                row = (a["departure"],b["arrival"])
                if row in rebuilt.setdefault(key,set()):
                    raise ValueError("Duplicate reconstructed pair")
                rebuilt[key].add(row)
    if rebuilt != pairs:
        raise ValueError("Reconstruction differs from source")
    return {"schemaVersion":1,"source":"EFE","date":data["date"],"fetchedAt":data["fetchedAt"],"method":"inferred-from-pairwise-timetables","uniquePairRecords":unique,"duplicatePairRecords":data["journeyCount"]-unique,"tripCount":len(trips),"trips":trips}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--input",default="efe-data.json")
    p.add_argument("--output",default="efe-trips.json")
    args=p.parse_args()
    data=reconstruct(json.loads(Path(args.input).read_text(encoding="utf-8")))
    Path(args.output).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"Reconstructed {data['tripCount']} trips; {data['uniquePairRecords']} unique pair records; {data['duplicatePairRecords']} duplicates")

if __name__=="__main__":
    main()
