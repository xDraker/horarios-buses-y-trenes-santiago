"""Protect the workflow consolidation without calling external providers."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import textwrap
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"


def read(name):
    return (WORKFLOWS / name).read_text()


class WorkflowSanitationTests(unittest.TestCase):
    def test_efe_keeps_every_local_attempt(self):
        source = read("efe-daily.yml")
        schedule = re.findall(
            r"(?m)^    - cron: '(\d+) ([\d,]+) \* \* \*'\n"
            r"      timezone: America/Santiago$", source
        )
        self.assertEqual(len(schedule), 2)
        times = [(int(hour), int(minute)) for minute, hours in schedule
                 for hour in hours.split(",")]
        expected = {(0,30),(1,30),(2,30),(3,30),(4,0),(4,30),(5,0),
                    (5,30),(6,0),(7,0),(8,0),(10,0),(12,0),(15,0),(18,0),(21,0)}
        self.assertEqual(len(times), 16)
        self.assertEqual(set(times), expected)
        for day in (datetime(2026, 12, 29), datetime(2027, 7, 1)):
            zone = ZoneInfo("America/Santiago")
            local = [day.replace(hour=h, minute=m, tzinfo=zone) for h,m in times]
            self.assertEqual({(d.hour, d.minute) for d in local}, expected)
            self.assertEqual(len({d.timestamp() for d in local}), 16)

    def test_efe_clock_skips_only_valid_current_day_unless_manual(self):
        source = read("efe-daily.yml")
        step = re.search(
            r"(?ms)^      - name: Check Santiago schedule\n.*?^        run: \|\n"
            r"((?:          [^\n]*\n)+)", source
        )
        self.assertIsNotNone(step)
        script = textwrap.dedent(step[1])
        today = datetime.now(ZoneInfo("America/Santiago")).date()
        valid = {"date": today.isoformat(), "trips": [{"fixture": True}], "tripCount": 1}
        for event, snapshot, should_run in (
            ("schedule", valid, False),
            ("workflow_dispatch", valid, True),
            ("schedule", {**valid, "date": (today-timedelta(days=1)).isoformat()}, True),
            ("schedule", {**valid, "tripCount": 2}, True),
            ("schedule", {**valid, "trips": [], "tripCount": 0}, True),
        ):
            with self.subTest(event=event, snapshot=snapshot), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                (root / "efe-trips.json").write_text(json.dumps(snapshot))
                env = {**os.environ, "EVENT": event,
                       "GITHUB_OUTPUT": str(root / "output"),
                       "GITHUB_STEP_SUMMARY": str(root / "summary")}
                subprocess.run(["bash", "-e", "-c", script], cwd=root, env=env, check=True)
                output = (root / "output").read_text().splitlines()
                self.assertEqual("run=true" in output, should_run)
                self.assertIn("day=" + today.isoformat(), output)

    def test_gtfs_joins_main_queue_but_checkout_is_fresh(self):
        source = read("build-gtfs.yml")
        self.assertIn("github.ref == 'refs/heads/main' && 'excel-publish' || format('build-gtfs-{0}', github.ref)", source)
        self.assertIn("  cancel-in-progress: false\n  queue: max\n", source)
        self.assertIn("ref: ${{ github.ref }}", source)
        self.assertIn("git pull --rebase", source)
        self.assertNotIn("git push --force", source)

    def test_contracts_move_to_general_ci_and_probe_stays_manual(self):
        ci = read("validate.yml")
        for command in ("node tests/transport-contracts.test.js",
                        "PYTHONPATH=tools python -m unittest discover -s tests -p transport_excel_test.py",
                        "python scripts/probe_red_predictor.py --test"):
            self.assertEqual(ci.count(command), 1)
        self.assertNotIn("run: python3 scripts/probe_red_predictor.py\n", ci)
        self.assertFalse((WORKFLOWS / "transport-contracts.yml").exists())
        probe = read("red-predictor-probe.yml")
        self.assertIn("on:\n  workflow_dispatch:\n", probe)
        self.assertNotIn("pull_request:", probe)
        self.assertIn("run: python3 scripts/probe_red_predictor.py\n", probe)

    def test_manual_importers_and_isolated_po_ci_remain(self):
        for name in ("update-po.yml", "update-redts.yml", "update-metro.yml"):
            with self.subTest(workflow=name):
                source = read(name)
                self.assertIn("workflow_dispatch:", source)
                self.assertIn("push:", source)
        official_ci = read("test-official-po.yml")
        self.assertIn("permissions:\n  contents: read", official_ci)
        self.assertIn("git diff --exit-code", official_ci)
        self.assertNotIn("git push", official_ci)


if __name__ == "__main__":
    unittest.main()
