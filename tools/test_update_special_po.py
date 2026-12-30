import gzip
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

import update_special_po as sp


class SpecialPOTest(unittest.TestCase):
    def test_index_exact_ranges_and_host(self):
        html='<a href="/descargas/especiales/a.zip">Navidad, 24/12/26 al 25/12/26</a><a href="https://evil.example/a.zip">Año nuevo 01/01/27</a><a href="/descargas/especiales/b.zip">Apoyo U8 – U9, 26/12/26 al 08/01/27</a>'
        entries=sp.discover(html,sp.PAGE+'2026')
        self.assertEqual(len(entries),2)
        self.assertEqual(entries[0][2],{date(2026,12,24),date(2026,12,25)})
        self.assertEqual(len(entries[1][2]),14)
        self.assertEqual(sp.member_days('26Dic26 al 08Ene27',entries[1][2]),entries[1][2])
        with self.assertRaises(ValueError):sp.member_days('09Ene27',entries[1][2])

    def test_new_year_index_unicode_filename(self):
        html = '<a href="/descargas/especiales/DEP%20Previo%20y%20Año%20Nuevo.zip">Previo y Año Nuevo 2027, 31/12/26 al 01/01/27</a>'
        entries = sp.discover(html, sp.PAGE+'2026')
        self.assertEqual(entries, [(
            'https://www.dtpm.cl/descargas/especiales/DEP%20Previo%20y%20Año%20Nuevo.zip',
            'Previo y Año Nuevo 2027, 31/12/26 al 01/01/27',
            {date(2026,12,31),date(2027,1,1)},
        )])

    def test_prefer_date_specific_and_refuse_duplicate(self):
        d1,d2=date(2026,12,24),date(2026,12,25)
        broad=('10',4,{d1,d2},'b',b'',{})
        exact=('10',4,{d2},'e',b'',{})
        self.assertEqual(sp.select([broad,exact],d2)[('10',4)],exact)
        self.assertEqual(sp.select([broad,exact],d1)[('10',4)],broad)
        with self.assertRaises(ValueError):sp.select([exact,exact],d2)

    def test_real_support_mapping_and_quarantine(self):
        data=sp.read_payload(sp.ROOT)
        package=next(p for p in data['packages'] if 'Estival' in p['label'])
        group=package['groups'][0]
        self.assertEqual(len(group['reassignments']),15)
        self.assertEqual(group['unmappedVariants'],[{'unit':'8','ts':'807y','route':'B07'}])
        self.assertEqual(group['issues'][0]['ts'],'383Y')
        self.assertFalse(any(r['ts'].upper()=='383Y' and r['unit']=='3' for r in group['routes']))
        self.assertEqual(group['dates'][0],'2026-12-26')
        self.assertEqual(group['dates'][-1],'2027-01-08')
        sp.validate_payload(data)

    def test_error_preserves_special_and_ordinary(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);initial=gzip.compress(b'{"schema":1,"packages":[]}',mtime=0)
            (root/sp.OUTPUT).write_bytes(initial);(root/'po-data.json').write_text('{"routes":[]}')
            with patch.object(sp,'ROOT',root),patch.object(sp.ordinary,'request',side_effect=OSError('DTPM no disponible')):
                with self.assertRaises(OSError):sp.run(Path('/engine'),root/'artifact')
            self.assertEqual((root/sp.OUTPUT).read_bytes(),initial)
            self.assertEqual((root/'po-data.json').read_text(),'{"routes":[]}')

    def test_publisher_main_queue_and_no_ordinary_write(self):
        source=(sp.ROOT/'.github/workflows/update-special-po.yml').read_text()
        for line in ("group: excel-publish","queue: max","cancel-in-progress: false","git add po-special-data.json.gz"):
            self.assertIn(line,source)
        self.assertNotIn("git add po-data.json",source)
        self.assertNotIn("git push --force",source)


if __name__=='__main__':unittest.main()
