from datetime import date
import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import check_data_freshness as checker


class FreshnessTests(unittest.TestCase):
    def setUp(self):
        self.marker = {"feedStart": "2026-11-14", "feedEnd": "2026-12-31", "version": "fixture"}
        self.bus = {"m": dict(self.marker)}
        self.rail = dict(self.marker)
        self.efe = {"date": "2026-12-18", "tripCount": 1, "trips": [{}]}
        self.files = {"gtfs-source.json": self.marker, "gtfs-data.json": self.rail, "efe-trips.json": self.efe}

    def audit(self, today):
        with patch.object(Path, "read_text", lambda p, **_: json.dumps(self.files[p.name])), \
             patch.object(Path, "stat", return_value=SimpleNamespace(st_size=1)), \
             patch.object(checker.gzip, "open", return_value=io.StringIO(json.dumps(self.bus))), \
             patch.object(checker.subprocess, "run", return_value=SimpleNamespace(stdout="1796169600")):
            return checker.audit(Path("."), date.fromisoformat(today))

    def test_expiry_window_and_last_valid_day(self):
        self.assertIn(("GTFS", "warning"), [row[:2] for row in self.audit("2026-12-18")])
        self.assertIn(("GTFS", "warning"), [row[:2] for row in self.audit("2026-12-31")])
        self.assertIn(("GTFS", "critical"), [row[:2] for row in self.audit("2027-01-01")])

    def test_same_day_efe_does_not_make_expired_gtfs_current(self):
        self.efe["date"] = "2027-01-01"
        self.assertEqual([row[:2] for row in self.audit("2027-01-01") if row[1] != "info"], [("GTFS", "critical")])

    def test_compact_red_dates_match_iso_marker(self):
        self.bus["m"].update(feedStart="20261114", feedEnd="20261231")
        self.assertNotIn(("RED", "critical"), [row[:2] for row in self.audit("2026-12-18")])

    def test_inconsistent_rail_and_bus_outputs(self):
        self.rail["feedEnd"] = "2026-12-24"
        self.bus["m"]["feedEnd"] = "20261224"
        self.assertIn(("Metro/Tren Nos", "critical"), [row[:2] for row in self.audit("2026-12-18")])
        self.assertIn(("RED", "critical"), [row[:2] for row in self.audit("2026-12-18")])

    def test_incomplete_efe_is_not_success(self):
        self.efe["tripCount"] = 5
        self.assertIn(("EFE", "critical"), [row[:2] for row in self.audit("2026-12-18")])

if __name__ == "__main__":
    unittest.main()
