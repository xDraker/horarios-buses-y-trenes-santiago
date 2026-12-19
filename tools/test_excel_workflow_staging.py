"""Exercise the Excel staging steps against a disposable Git index."""
from pathlib import Path
import os
import subprocess
import tempfile
import unittest


WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"


class ExcelWorkflowStagingTests(unittest.TestCase):
    def verify_staging(self, workflow, initial, deleted, expected, changed=()):
        source = (WORKFLOWS / f"update-{workflow}.yml").read_text()
        # Execute only the isolated step under test, not the publishing job.
        step, = (
            line.strip() for line in source.splitlines()
            if "--deleted -z --" in line or "git add -u --" in line
        )
        with tempfile.TemporaryDirectory() as root:
            def git(*args):
                return subprocess.run(["git", *args], cwd=root, check=True,
                                      capture_output=True).stdout

            git("init", "-q")
            for name in initial:
                (Path(root) / name).write_text("fixture")
            git("add", ".")
            git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                "commit", "-qm", "fixture")
            for name in deleted:
                (Path(root) / name).unlink()
            for name in changed:
                (Path(root) / name).write_text("changed fixture")
            subprocess.run(["bash", "-e", "-o", "pipefail", "-c", step],
                           cwd=root, check=True, capture_output=True)
            cached = git("diff", "--cached", "--name-only", "-z")
            self.assertEqual(set(os.fsdecode(name) for name in cached.split(b"\0") if name),
                             set(expected))

    def test_no_excel_is_not_a_publication_error(self):
        for name in ("po", "metro", "redts"):
            with self.subTest(workflow=name):
                self.verify_staging(name, ["data.json"], [], [])

    def test_po_stages_only_matching_removed_workbooks(self):
        po = "PO Ñuñoa [horarios].XLSX"
        self.verify_staging("po", ["data.json", po, "Metro.xlsx", "otro PO.xlsx"],
                            ["data.json", po, "Metro.xlsx"], [po],
                            changed=["otro PO.xlsx"])

    def test_metro_and_redts_stage_consumed_workbooks_only(self):
        for name in ("metro", "redts"):
            with self.subTest(workflow=name):
                book = f"{name} Ñuñoa [origen].xlsx"
                self.verify_staging(name, ["data.json", book, "otro.xlsx"],
                                    ["data.json", book], [book], changed=["otro.xlsx"])


if __name__ == "__main__":
    unittest.main()
