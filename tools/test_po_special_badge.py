import gzip
import json
import tempfile
import unittest
from pathlib import Path

from po_special_badge import metadata, write_marker, ROOT


def package(value):
    return {"downloadedAt": value}


def payload(*packages):
    return gzip.compress(json.dumps({"schema": 1, "packages": packages}).encode(), mtime=0)


class SpecialBadgeTests(unittest.TestCase):
    def test_real_published_marker_matches_exact_dataset(self):
        marker = json.loads((ROOT / "po-special-source.json").read_text())
        self.assertEqual(marker, metadata((ROOT / "po-special-data.json.gz").read_bytes()))

    def test_latest_download_date_santiago_not_utc_or_validity(self):
        value = metadata(payload(package("2026-12-29"), package("2027-01-02T01:00:00Z")))
        self.assertEqual(value["downloadedAt"], "2027-01-01")
        self.assertEqual(value["badgeDate"], "2027-01-01")
        self.assertEqual(value["packageCount"], 2)

    def test_no_packages_no_fabricated_date(self):
        value = metadata(payload())
        self.assertIsNone(value["downloadedAt"])
        self.assertEqual(value["badgeDate"], "Sin datos")

    def test_invalid_metadata_does_not_replace_valid_marker(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            source, target = base / "source.gz", base / "marker.json"
            source.write_bytes(payload(package("2026-12-29")))
            self.assertTrue(write_marker(source, target))
            previous = target.read_bytes()
            self.assertFalse(write_marker(source, target))
            source.write_bytes(payload(package("2026-12-29T07:00:00")))
            with self.assertRaises(ValueError):
                write_marker(source, target)
            self.assertEqual(target.read_bytes(), previous)
            source.write_bytes(payload(package("2026-12-30")))
            self.assertTrue(write_marker(source, target))
            self.assertEqual(json.loads(target.read_text())["downloadedAt"], "2026-12-30")

    def test_publication_updates_both_files_only_after_validating(self):
        workflow = (ROOT / ".github/workflows/update-special-po.yml").read_text()
        publishing = workflow.split("name: Publicar solo el conjunto especial validado", 1)[1]
        self.assertIn("!inputs.dry_run", publishing)
        self.assertLess(publishing.index("python tools/po_special_badge.py"), publishing.index("git add po-special-data.json.gz po-special-source.json"))
        readme = (ROOT / "README.md").read_text()
        for filename, query in [("po-official-source.json", "%24.downloadedAt"), ("po-special-source.json", "%24.badgeDate")]:
            self.assertIn(f"{filename}&amp;query={query}", readme)


if __name__ == "__main__":
    unittest.main()
