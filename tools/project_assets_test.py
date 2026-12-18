import json
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from unittest import TestCase
from urllib.parse import urlsplit

import tinycss2


ROOT = Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        self.title |= tag == "title"


class StaticAssetsTests(TestCase):
    def test_html_title_and_unique_ids(self):
        for file in ROOT.glob("*.html"):
            with self.subTest(file=file.name):
                page = Page()
                page.feed(file.read_text(encoding="utf-8"))
                self.assertTrue(page.title)
                self.assertEqual(len(set(page.ids)), len(page.ids))

    def test_css_top_level_syntax(self):
        for file in ROOT.glob("*.css"):
            with self.subTest(file=file.name):
                css = tinycss2.parse_stylesheet(file.read_text(encoding="utf-8"))
                self.assertEqual([rule.message for rule in css if rule.type == "error"], [])

    def test_json_manifest_and_gtfs(self):
        for file in ROOT.glob("*.json"):
            with self.subTest(file=file.name):
                json.loads(file.read_text(encoding="utf-8"))
        manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["start_url"], "./")
        for icon in manifest["icons"]:
            self.assertTrue((ROOT / urlsplit(icon["src"]).path).is_file())
        marker = json.loads((ROOT / "gtfs-source.json").read_text(encoding="utf-8"))
        self.assertLessEqual(date.fromisoformat(marker["feedStart"]), date.fromisoformat(marker["feedEnd"]))
        self.assertRegex(marker["sha256"], r"^[0-9a-f]{64}$")
        self.assertGreater(marker["busRoutes"], 0)
        self.assertGreater(marker["metroRoutes"], 0)
