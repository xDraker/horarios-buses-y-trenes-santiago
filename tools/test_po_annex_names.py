import re
import unittest
from pathlib import Path
from update_po import is_po_source


class POAnnexNamesTest(unittest.TestCase):
    def test_supported_names(self):
        for name in ("PO.xlsx", "PO Anexos 8 consolidado.xlsx",
                     "Anexos 8 consolidado.xlsx", "Anexo 8 consolidado.xlsx",
                     "ANEXOS 8 consolidado 2026-12-20.XLSX"):
            with self.subTest(name=name):
                self.assertTrue(is_po_source(Path(name)))

    def test_other_sources(self):
        for name in ("Horarios RED-TS actualizado 2026-12-20.xlsx",
                     "Metro.xlsx", "~$Anexos 8 consolidado.xlsx",
                     "Anexos 8 consolidado.csv", "Anexo 1.xlsx"):
            with self.subTest(name=name):
                self.assertFalse(is_po_source(Path(name)))

    def test_publishers_share_serial_queue_without_replacing_pending_runs(self):
        workflows = Path(__file__).resolve().parents[1] / ".github" / "workflows"
        expected = {
            "group": "excel-publish",
            "cancel-in-progress": "false",
            "queue": "max",
        }
        for workflow in ("update-po.yml", "update-redts.yml", "update-metro.yml"):
            with self.subTest(workflow=workflow):
                text = (workflows / workflow).read_text(encoding="utf-8")
                block = re.search(r"(?m)^concurrency:\n((?:  [^\n]+\n)+)", text)
                self.assertIsNotNone(block)
                entries = [tuple(line.strip().split(": ", 1)) for line in block[1].splitlines()]
                self.assertEqual(len(entries), len(expected))
                self.assertEqual(dict(entries), expected)


if __name__ == "__main__":
    unittest.main()
