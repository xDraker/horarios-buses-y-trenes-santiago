import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bump_version


class BumpVersionTests(unittest.TestCase):
    def test_updates_query_versions_and_service_worker_cache(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "index.html").write_text(
                '<script src="app.js?v=old"></script><link href="styles.css?v=old">',
                encoding="utf-8",
            )
            (root / "aviso-legal.html").write_text(
                '<script src="theme.js?v=old"></script>', encoding="utf-8"
            )
            (root / "manifest.json").write_text(
                '{"src":"icon.png?v=old"}', encoding="utf-8"
            )
            (root / "README.md").write_text(
                '[app](index.html?v=old)', encoding="utf-8"
            )
            (root / "service-worker.js").write_text(
                "const APP_ASSET_VERSION = 'old';", encoding="utf-8"
            )
            with patch.object(bump_version, "ROOT", root), patch.object(
                sys, "argv", ["bump_version.py", "20261203-test"]
            ):
                bump_version.main()

            for filename in ("index.html", "aviso-legal.html", "manifest.json", "README.md"):
                self.assertIn("v=20261203-test", (root / filename).read_text(encoding="utf-8"))
            self.assertIn(
                "APP_ASSET_VERSION = '20261203-test'",
                (root / "service-worker.js").read_text(encoding="utf-8"),
            )

    def test_legal_page_matches_worker_version_and_publication(self):
        root = bump_version.ROOT
        worker = (root / "service-worker.js").read_text(encoding="utf-8")
        version = bump_version.SERVICE_WORKER_VERSION.search(worker).group(0).split("'")[1]
        for filename in ("index.html", "aviso-legal.html"):
            self.assertIn("theme.js?v=" + version, (root / filename).read_text(encoding="utf-8"))
        for workflow in (root / ".github/workflows").glob("*.yml"):
            lines = workflow.read_text(encoding="utf-8").splitlines()
            for i, line in enumerate(lines):
                if "python tools/bump_version.py" not in line:
                    continue
                with self.subTest(workflow=workflow.name):
                    self.assertTrue(lines[i+1].strip().startswith("git add "))
                    self.assertIn("aviso-legal.html", lines[i+1].split())

    def test_rejects_invalid_version(self):
        with patch.object(sys, "argv", ["bump_version.py", "bad version"]):
            with self.assertRaises(SystemExit):
                bump_version.main()


if __name__ == "__main__":
    unittest.main()
