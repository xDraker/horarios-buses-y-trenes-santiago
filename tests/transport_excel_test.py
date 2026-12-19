from datetime import time
from io import BytesIO
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from openpyxl import Workbook, load_workbook
import update_excel


class ImportExcelTests(TestCase):
    def test_visible_only_preserves_times_and_excludes_hidden_sheets(self):
        book = Workbook()
        sheet = book.active
        sheet.title = "Visible"
        sheet.append(["TS", "Paradero", "Salida"])
        sheet.append(["1004", "PA9", time(5, 30, 1)])
        book.create_sheet("Oculta").append(["dato de prueba"])
        book["Oculta"].sheet_state = "hidden"
        book.create_sheet("Muy oculta").append(["dato de prueba"])
        book["Muy oculta"].sheet_state = "veryHidden"
        content = BytesIO()
        book.save(content)
        def read_fixture(_, **kwargs):
            return load_workbook(BytesIO(content.getvalue()), **kwargs)
        with patch.object(update_excel, "load_workbook", side_effect=read_fixture):
            metro = update_excel.convert(Path("metro-fixture.xlsx"), visible_only=True)
            redts = update_excel.convert(Path("redts-fixture.xlsx"))
        self.assertEqual([s["name"] for s in metro["sheets"]], ["Visible"])
        self.assertEqual([s["name"] for s in redts["sheets"]], ["Visible", "Oculta", "Muy oculta"])
        self.assertEqual([c["v"] for c in metro["sheets"][0]["rows"][1]], ["1004", "PA9", "05:30:01"])
