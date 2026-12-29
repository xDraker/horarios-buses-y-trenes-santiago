import re
import unittest
from pathlib import Path
from update_po import is_po_source, is_partial_source, merge_partial, convert, retain_history, validity_range
from tempfile import TemporaryDirectory
from openpyxl import Workbook


class POAnnexNamesTest(unittest.TestCase):
    def test_supported_names(self):
        for name in ("PO.xlsx", "PO Anexos 8 consolidado.xlsx",
                     "Anexos 8 consolidado.xlsx", "Anexo 8 consolidado.xlsx",
                     "ANEXOS 8 consolidado 2026-12-20.XLSX"):
            with self.subTest(name=name):
                self.assertTrue(is_po_source(Path(name)))

    def test_partial_names(self):
        for name in ("Anexo 8 parcial.xlsx", "Anexos 8 PARCIAL 104.xlsx", "PO_parcial.xlsx"):
            self.assertTrue(is_po_source(Path(name)))
            self.assertTrue(is_partial_source(Path(name)))
        for name in ("PO.xlsx", "Anexos 8 consolidado.xlsx", "Anexo 8 imparcial.xlsx"):
            self.assertFalse(is_partial_source(Path(name)))

    @staticmethod
    def route(i, departure="05:00"):
        return {"id": f"U2_{i}", "unit": "U2", "ts": str(i),
                "route": str(i), "validity": "2026-12-26",
                "groups": {d+"|"+p: [[departure, departure]]
                           for d in ("Laboral", "Sábado", "Domingo y Festivos")
                           for p in ("Diurno", "Nocturno")}}

    def test_history_preserves_previous_and_future_versions(self):
        baseline = {"routes": [{**self.route(i), "validity": "11-14-26 al 11-12-27"} for i in range(100)]}
        seasonal = {**self.route(4, "06:00"), "validity": "12-26-26 al 01-08-27"}
        result = retain_history(baseline, {"routes": [seasonal]}, True)
        versions = [r for r in result["history"] if r["id"] == seasonal["id"]]
        self.assertEqual(len(versions), 2)
        self.assertEqual(validity_range(seasonal), ("2026-12-26", "2027-01-08"))
        self.assertEqual(versions[0]["groups"], baseline["routes"][4]["groups"])
        self.assertEqual(retain_history(result, {"routes": [seasonal]}, True), result)
        with self.assertRaises(ValueError):
            validity_range({**seasonal, "validity": "unknown"})

    def test_partial_merge(self):
        baseline = {"routes": [self.route(i) for i in range(100)]}
        incoming = {"routes": [self.route(4, "06:00"), self.route(104)]}
        merged = merge_partial(baseline, incoming)
        self.assertEqual(len(merged["routes"]), 101)
        self.assertEqual(merged["routes"][4], incoming["routes"][0])
        self.assertEqual(merged["routes"][-1], incoming["routes"][1])
        self.assertEqual(merged["routes"][:4], baseline["routes"][:4])
        self.assertEqual(merged["routes"][5:100], baseline["routes"][5:])
        self.assertEqual(merge_partial(merged, incoming), merged)
        self.assertNotEqual(baseline["routes"][4], merged["routes"][4])

    def test_invalid_partial(self):
        baseline = {"routes": [self.route(i) for i in range(100)]}
        route = self.route(4)
        for incoming in ({"routes": []}, {"routes": [route, route]},
                         {"routes": [{**route, "groups": {}}]},
                         {"routes": [{**route, "groups": {k: [] for k in route["groups"]}}]}):
            with self.assertRaises(ValueError):
                merge_partial(baseline, incoming)
        with self.assertRaises(ValueError):
            merge_partial({"routes": [route]}, {"routes": [route]})

    def test_single_sheet_requires_partial_mode(self):
        with TemporaryDirectory() as root:
            path = Path(root) / "Anexo 8 parcial.xlsx"
            book = Workbook()
            ws = book.active
            ws.title = "U2_104"
            for row, value in ((1, "U2"), (2, "TS104"), (3, "104"), (5, "2026-12-26")):
                ws.cell(row, 4, value)
            for i, (day, period) in enumerate((d, p) for d in
                    ("Laboral", "Sábado", "Domingo y Festivos") for p in ("Diurno", "Nocturno")):
                ws.cell(7, 2+i*4, day)
                ws.cell(8, 2+i*4, period)
            ws.cell(9, 1, "No salida")
            ws.cell(10, 1, 1)
            ws.cell(10, 2, "05:00")
            book.save(path)
            book.close()
            self.assertEqual(len(convert(path, partial=True)["routes"]), 1)
            with self.assertRaises(ValueError):
                convert(path)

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
        for workflow in ("update-po.yml", "update-redts.yml", "update-metro.yml", "update-official-po.yml"):
            with self.subTest(workflow=workflow):
                text = (workflows / workflow).read_text(encoding="utf-8")
                block = re.search(r"(?m)^concurrency:\n((?:  [^\n]+\n)+)", text)
                self.assertIsNotNone(block)
                entries = [tuple(line.strip().split(": ", 1)) for line in block[1].splitlines()]
                self.assertEqual(len(entries), len(expected))
                self.assertEqual(dict(entries), expected)


if __name__ == "__main__":
    unittest.main()
