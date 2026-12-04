"""Compare dated EFE posters with reconstructed trips; report differences without changing data."""
import json
import sys
from pathlib import Path

def compare(data, reference):
    results = []
    for origin, destination, times in reference.get(data["date"], []):
        expected = set(times.split())
        actual = {t["stops"][0]["departure"] for t in data["trips"]
                  if t["origin"] == origin and t["destination"] == destination}
        results.append({"origin":origin,"destination":destination,
                        "missing":sorted(expected-actual),"extra":sorted(actual-expected)})
    return results

if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    reference = json.loads(Path(__file__).with_name("efe-weekend-reference.json").read_text(encoding="utf-8"))
    results = compare(data, reference)
    print(json.dumps(results, ensure_ascii=False, indent=2))
    if not results:
        print("No dated poster reference for this date")
    elif any(r["missing"] or r["extra"] for r in results):
        print("::warning::Differences with dated EFE posters; review before integration")
