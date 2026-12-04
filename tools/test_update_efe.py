import unittest
from itertools import combinations
from update_efe import STATIONS, parse

class PilotTests(unittest.TestCase):
    def test_coverage(self):
        pairs = list(combinations(STATIONS, 2))
        self.assertEqual(len(pairs), 45)
        self.assertEqual(len({(x,y) for a,b in pairs for x,y in [(a,b),(b,a)]}),90)

    def test_parse(self):
        table = '<table class="tablaTren tabla-salidas"><thead><tr><th>Salida</th><th>Llegada</th></tr></thead><tbody><tr class="salidasanteriores d-none"><td>06:10</td><td>06:37</td><td>27 min</td><td>1900</td></tr></tbody></table>'
        rows = parse(table*2,'1','7','2026-12-04')
        self.assertEqual(rows[0]['journeys'][0]['departure'],'06:10')
        self.assertEqual(rows[1]['origin'],'Buin')
        for label in ["1 h 7 min", "1 hr 7 min", "1 hora 7 minutos", "01:07", "67 min"]:
            long_table = table.replace("06:37","07:17").replace("27 min",label)
            self.assertEqual(parse(long_table*2,'1','12','2026-12-04')[0]['journeys'][0]['durationMinutes'],67)
        with self.assertRaises(ValueError):
            parse(table,'1','7','2026-12-04')
        with self.assertRaises(ValueError):
            parse((table.replace('27 min','28 min'))*2,'1','7','2026-12-04')

if __name__ == '__main__':
    unittest.main()
