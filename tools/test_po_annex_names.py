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


if __name__ == "__main__":
    unittest.main()
