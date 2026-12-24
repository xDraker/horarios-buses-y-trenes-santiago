"""Freeze a small, reproducible subset of V171 for H03; never edit live data."""
import collections
import gzip
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
gtfs_file = root / "gtfs-data.json"
excel_file = root / "data.json"
gtfs_sha = "65ef64ae0e7d9cd62a80a1735107d0306b6699b4a87d8b9ad9223f23ea275272"
excel_sha = "477c1a04acc8e55574c2e0aefefd75467350825f4861ef4a6ff44eb02c5dfb0c"
def load(path, expected):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise SystemExit(f"{path.name}: requires the audited fixture source, not current data")
    return json.loads(raw)

gtfs = load(gtfs_file, gtfs_sha)
excel = load(excel_file, excel_sha)
groups = collections.defaultdict(list)
keep = set()
for i, trip in enumerate(gtfs["trips"]):
    if trip[0] not in ("L1", "L2", "MTN"):
        continue
    for pos, row in enumerate(trip[4]):
        if gtfs["stops"][row[0]][1] != "LH-HE":
            continue
        if row[2] <= 8 * 3600:
            keep.add(i)
        if row[3] == 1 and any(y[4] == 1 and gtfs["stops"][y[0]][1] != "LH-HE" for y in trip[4][pos + 1:]):
            groups[(trip[0], trip[1], trip[2], trip[3], trip[7])].append((row[2], i))
    if trip[4][-1][2] >= 22 * 3600:
        keep.add(i)
for times in groups.values():
    times.sort()
    keep.update((times[0][1], times[-1][1]))
gtfs["trips"] = [trip for i, trip in enumerate(gtfs["trips"]) if i in keep]
excel["sheets"] = [excel["sheets"][0]]
payload = json.dumps({"gtfs": gtfs, "excel": excel}, ensure_ascii=False, separators=(",", ":")).encode()
out = root / "tests/fixtures/metro-last-train-v171.json.gz"
out.write_bytes(gzip.compress(payload, mtime=0))
print(f"{len(gtfs['trips'])} trips; {out.stat().st_size} bytes")
