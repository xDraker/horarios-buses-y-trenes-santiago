import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_gtfs


BASE = "https://www.dtpm.cl/descargas/gtfs/"


class FeedSelectionTests(unittest.TestCase):
    def test_filename_only_orders_candidates_and_does_not_filter_by_date(self):
        links = [
            BASE + "GTFS_20260901_v1.zip",
            BASE + "GTFS_20261114_v2.zip",
            BASE + "GTFS_20260101_v5.zip",
        ]
        self.assertEqual(
            update_gtfs.order_feed_candidates(links, date(2026, 12, 2)),
            [links[1], links[0], links[2]],
        )

    def test_future_filename_is_not_used_to_reject_feed_before_reading_feed_info(self):
        links = [
            BASE + "GTFS_20270101_v1.zip",
            BASE + "GTFS_20261114_v2.zip",
        ]
        self.assertEqual(
            update_gtfs.order_feed_candidates(links, date(2026, 12, 2)),
            [links[0], links[1]],
        )

    def test_higher_version_wins_for_same_start_date(self):
        links = [
            BASE + "GTFS_20261114_v1.zip",
            BASE + "GTFS_20261114_v3.zip",
            BASE + "GTFS_20261114_v2.zip",
        ]
        self.assertEqual(
            update_gtfs.order_feed_candidates(links, date(2026, 12, 2)),
            [links[1], links[2], links[0]],
        )

    def test_undated_links_are_kept_after_dated_candidates(self):
        links = [
            BASE + "GTFS_20270101_v1.zip",
            BASE + "gtfs_actual.zip",
        ]
        self.assertEqual(
            update_gtfs.order_feed_candidates(links, date(2026, 12, 2)),
            [links[0], links[1]],
        )

    def test_future_named_feed_remains_candidate_until_feed_info_is_read(self):
        links = [BASE + "GTFS_20270101_v1.zip"]
        self.assertEqual(
            update_gtfs.order_feed_candidates(links, date(2026, 12, 2)),
            links,
        )

    def test_duplicates_are_removed(self):
        link = BASE + "GTFS_20261114_v2.zip"
        self.assertEqual(
            update_gtfs.order_feed_candidates([link, link], date(2026, 12, 2)),
            [link],
        )

    def test_invalid_filename_date_is_undated(self):
        link = BASE + "GTFS_20261340_v1.zip"
        self.assertIsNone(update_gtfs.feed_sort_key(link))


class PreservePreviousFeedTests(unittest.TestCase):
    def test_warns_and_keeps_previous_datasets_when_feed_is_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "gtfs-data.json").write_text(
                json.dumps({"feedEnd": "2026-12-31"}), encoding="utf-8"
            )
            (root / "bus-data.json.gz").write_bytes(b"previous-data")
            with patch.object(update_gtfs, "ROOT", root):
                self.assertTrue(update_gtfs.warn_and_keep_previous("No se encontró feed"))
            self.assertEqual((root / "bus-data.json.gz").read_bytes(), b"previous-data")

    def test_warns_when_previous_feed_is_expired(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "gtfs-data.json").write_text(
                json.dumps({"feedEnd": "2020-01-01"}), encoding="utf-8"
            )
            (root / "bus-data.json.gz").write_bytes(b"previous-data")
            with patch.object(update_gtfs, "ROOT", root), patch.object(
                update_gtfs, "today_santiago", return_value=date(2026, 12, 2)
            ):
                self.assertTrue(update_gtfs.warn_and_keep_previous("No hay feed vigente"))


if __name__ == "__main__":
    unittest.main()
