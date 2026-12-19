"""Aggregate versioned prediction JSONL offline; never echo raw log lines."""
import argparse
from bisect import bisect_left
from collections import Counter
import json
import math
import re
from pathlib import Path
import sys

BUCKETS = (25, 50, 100, 250, 500, 1000, 2000, 5000, 10000)
MAX_LINE = 65536
UVICORN_INFO = re.compile(r"^INFO:[ \t]+(?=\{)")


def summarize(stream):
    counts = Counter()
    statuses = Counter()
    cache = Counter()
    hist = [0] * (len(BUCKETS) + 1)
    while line := stream.readline(MAX_LINE + 1):
        if len(line) > MAX_LINE:
            counts["invalid"] += 1
            while line and not line.endswith("\n"):
                line = stream.readline(MAX_LINE + 1)
            continue
        if not line.strip():
            continue
        try:
            row = json.loads(UVICORN_INFO.sub("", line, count=1))
            if not isinstance(row, dict):
                raise ValueError()
            if row.get("event") != "red_prediction_response":
                counts["ignored"] += 1
                continue
            status = row.get("status")
            duration = row.get("duration_ms")
            if (type(status) is not int or not 100 <= status <= 599
                    or type(duration) not in (int, float)
                    or not 0 <= duration <= 3_600_000 or not math.isfinite(duration)):
                raise ValueError()
        except (ValueError, RecursionError):
            counts["invalid"] += 1
            continue
        counts["requests"] += 1
        statuses[str(status)] += 1
        cache_status = row.get("cache_status")
        if cache_status not in ("hit", "miss", "shared", "unknown"):
            cache_status = "unknown"
        cache[cache_status] += 1
        hist[bisect_left(BUCKETS, duration)] += 1

    def percentile(percent):
        target = (counts["requests"] * percent + 99) // 100
        if not target:
            return {"upper_bound_ms": None, "overflow": False}
        for idx, n in enumerate(hist):
            target -= n
            if target <= 0:
                overflow = idx == len(BUCKETS)
                return {"upper_bound_ms": None if overflow else BUCKETS[idx], "overflow": overflow}

    requests = counts["requests"]
    errors = sum(n for status, n in statuses.items() if status.startswith("5"))
    return {"requests": requests, "invalid_lines": counts["invalid"], "ignored_events": counts["ignored"],
            "status_counts": dict(statuses), "cache_counts": dict(cache),
            "server_errors": errors, "server_error_fraction": errors / requests if requests else None,
            "latency": {"p50": percentile(50), "p95": percentile(95), "p99": percentile(99)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, help="JSONL file; defaults to stdin")
    args = parser.parse_args()
    try:
        if args.file:
            with args.file.open(encoding="utf-8", errors="replace") as stream:
                report = summarize(stream)
        else:
            report = summarize(sys.stdin)
    except (OSError, UnicodeError):
        parser.exit(2, "Unable to read input logs.\n")
    print(json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    main()
