import gzip
import io
import shutil
import urllib.error
import zipfile
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch
from openpyxl import Workbook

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

    def event_index_request(self, extra=None):
        ny='<a href="/descargas/especiales/ny.zip">Año Nuevo, 31/12/26 al 01/01/27</a>'
        event='<a href="/descargas/especiales/POE%20Pque%20Ciudad%20Empresarial%20Anyma.zip">Anyma, Espacio Riesco, 01/01/27</a>'
        pages={sp.PAGE+'2026':ny,sp.EVENT_PAGE+'2027':event}
        pages.update(extra or {})
        def request(url):
            if url not in pages:raise urllib.error.HTTPError(url,404,'missing',{},None)
            if isinstance(pages[url],Exception):raise pages[url]
            return io.BytesIO(pages[url].encode())
        return request

    def test_both_index_slugs_across_year_boundary(self):
        for day,count in [(date(2026,12,31),2),(date(2027,1,1),2),(date(2027,2,1),0)]:
            with self.subTest(day=day),patch.object(sp.ordinary,'request',side_effect=self.event_index_request()):
                entries=sp.discover_years(day)
                self.assertEqual(len(entries),count)
                if count:
                    self.assertEqual(entries[-1][1],'Anyma, Espacio Riesco, 01/01/27')
                    self.assertEqual(entries[-1][2],{date(2027,1,1)})

    def test_historical_conflicts_outside_import_window(self):
        old='<a href="/descargas/especiales/old.zip">Evento 19/04/26</a><a href="/descargas/especiales/old.zip">Evento 20/04/26</a>'
        self.assertEqual(sp.discover(old,sp.EVENT_PAGE+'2026',date(2026,12,31)),[])
        with self.assertRaises(ValueError):sp.discover(old,sp.EVENT_PAGE+'2026',date(2026,4,19))

    def test_duplicate_and_conflict_between_indices(self):
        link='<a href="/descargas/especiales/POE%20Pque%20Ciudad%20Empresarial%20Anyma.zip">Anyma, Espacio Riesco, 01/01/27</a>'
        with patch.object(sp.ordinary,'request',side_effect=self.event_index_request({sp.PAGE+'2027':link})):
            self.assertEqual(len(sp.discover_years(date(2027,1,1))),2)
        with patch.object(sp.ordinary,'request',side_effect=self.event_index_request({sp.PAGE+'2027':link.replace('01/01/27','02/01/27')})):
            with self.assertRaisesRegex(ValueError,'alcance discrepante'):sp.discover_years(date(2027,1,1))

    def test_http_error_not_swallowed(self):
        url=sp.EVENT_PAGE+'2027'
        with patch.object(sp.ordinary,'request',side_effect=self.event_index_request({url:urllib.error.HTTPError(url,503,'unavailable',{},None)})):
            with self.assertRaises(urllib.error.HTTPError):sp.discover_years(date(2027,1,1))
        with patch.object(sp.ordinary,'request',side_effect=self.event_index_request({url:urllib.error.HTTPError(url,404,'missing',{},None)})):
            with self.assertRaisesRegex(ValueError,'No existe índice'):sp.discover_years(date(2027,2,1))

    def route_plan_zip(self, target, unknown=False, malformed=False):
        book=Workbook()
        book.active.title='116x'
        book.active['A1']='ANEXO-PO N° 2: TRAZADOS'
        book.create_sheet('Distancias').append(['Unidad','Servicio','Descripción servicio'])
        if unknown:book.create_sheet('Horarios').append(['Horas'])
        b=io.BytesIO();book.save(b)
        with zipfile.ZipFile(target,'w') as z:
            z.writestr('POE_Anyma (Trazados) Vie01Ene.xlsx',b.getvalue())
            z.writestr('Preparativos Anyma.pdf',b'%PDF-1.4')
            if malformed:z.writestr('Anexo 8 desconocido.xlsx',b'INVALID')

    def test_event_route_plan_is_not_a_schedule(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'event.zip'
            self.route_plan_zip(path)
            with self.assertRaises(sp.RoutePlanOnly):sp.collect(path,{date(2027,1,1)})
            for opts in ({'unknown':True},{'malformed':True}):
                self.route_plan_zip(path,**opts)
                with self.assertRaises(ValueError) as err:sp.collect(path,{date(2027,1,1)})
                self.assertNotIsInstance(err.exception,sp.RoutePlanOnly)

    def test_route_only_event_preserves_all_published_data(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/'event.zip';self.route_plan_zip(source)
            initial=(sp.ROOT/sp.OUTPUT).read_bytes();ordinary=(sp.ROOT/'po-data.json').read_bytes()
            (root/sp.OUTPUT).write_bytes(initial);(root/'po-data.json').write_bytes(ordinary)
            entry=('https://www.dtpm.cl/descargas/especiales/event.zip','Anyma, Espacio Riesco, 01/01/27',{date(2027,1,1)})
            def download(url,dest):
                shutil.copyfile(source,dest)
                return 'fixture',{}
            with patch.object(sp,'ROOT',root),patch.object(sp,'discover_years',return_value=[entry]),patch.object(sp.ordinary,'download',side_effect=download),patch.object(sp.ordinary,'request',side_effect=OSError('HEAD unavailable')):
                self.assertFalse(sp.run(Path('/no-engine'),root/'artifacts',today=date(2026,12,31)))
            self.assertEqual((root/sp.OUTPUT).read_bytes(),initial)
            self.assertEqual((root/'po-data.json').read_bytes(),ordinary)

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
