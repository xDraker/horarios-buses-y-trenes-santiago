import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import update_official_po as po


class OfficialPOTest(unittest.TestCase):
    def test_discovery_only_consolidated(self):
        html='''<a href="/descargas/especiales/DEP-Navidad.zip">Navidad</a><a href="/descargas/poss26/PO.zip"><b>Consolidado PO vigente</b></a>'''
        self.assertEqual(po.discover(html),'https://www.dtpm.cl/descargas/poss26/PO.zip')
        for bad in ('<a href="https://evil.example/PO.zip">Consolidado PO vigente</a>', '<a href="/descargas/especiales/PO.zip">Consolidado PO vigente</a>', '<a href="/descargas/1.zip">Consolidado PO vigente</a><a href="/descargas/2.zip">Consolidado PO vigente</a>'):
            with self.assertRaises(ValueError): po.discover(bad)

    def test_request_encodes_unicode_without_double_encoding(self):
        raw = 'https://www.dtpm.cl/descargas/especiales/DEP%20Previo%20y%20Año%20Nuevo.zip'
        encoded = 'https://www.dtpm.cl/descargas/especiales/DEP%20Previo%20y%20A%C3%B1o%20Nuevo.zip'
        with patch.object(po.urllib.request, 'build_opener') as build:
            opener = build.return_value
            def open_request(req, timeout):
                req.selector.encode('ascii')
                self.assertEqual(req.full_url, encoded)
                self.assertIn(req.get_method(), ('HEAD', 'GET'))
                return io.BytesIO()
            opener.open.side_effect = open_request
            for method in ('HEAD', 'GET'):
                for url in (raw, encoded):
                    with po.request(url, method): pass
            self.assertEqual(opener.open.call_count, 4)
            for url in ('https://evil.example/Año.zip', raw+'#ref'):
                with self.assertRaises(ValueError): po.request(url)
            self.assertEqual(opener.open.call_count, 4)

    def test_skip_requires_strong_etag_and_exact_engine(self):
        url='https://www.dtpm.cl/descargas/po.zip'; tag={'etag':'"x"','lastModified':'date','length':'5'}
        old={'source':url,'http':tag,'engine':po.ENGINE_SHA}
        self.assertTrue(po.unchanged(old,url,tag))
        self.assertFalse(po.unchanged(old,url,{}))
        self.assertFalse(po.unchanged(old,url,{**tag,'etag':'"new"'}))
        self.assertFalse(po.unchanged({**old,'engine':'old'},url,tag))
        self.assertFalse(po.unchanged(old,url,{**tag,'etag':'W/"x"'}))

    def test_extract_only_two_expected_workbooks(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp); archive=folder/'file.zip'
            with zipfile.ZipFile(archive,'w') as z:
                for name in po.EXCELS: z.writestr(name,b'fixture')
            po.extract_products(archive,folder)
            self.assertEqual([ (folder/n).read_bytes() for n in po.EXCELS ], [b'fixture',b'fixture'])
            with zipfile.ZipFile(archive,'a') as z: z.writestr('../danger',b'bad')
            with self.assertRaises(ValueError): po.extract_products(archive,folder)
            self.assertFalse((folder.parent/'danger').exists())

    def test_coverage_and_validity(self):
        routes=[{'unit':u,'id':f'U{u}_x','validity':'12-01-26 al 01-31-27','groups':{'Laboral|Diurno':[['06:00',None]]}} for u in po.UNITS]
        po.validate_units(routes,'2026-12-29')
        with self.assertRaises(ValueError): po.validate_units(routes[:-1],'2026-12-29')
        with self.assertRaises(ValueError): po.validate_units(routes,'2027-02-01')
        with self.assertRaises(ValueError): po.validate_units([*routes[:-1],{**routes[-1],'groups':{}}],'2026-12-29')

    def test_failed_validation_and_dry_run_preserve_previous_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); out=root/'artifacts'/'PO.zip'
            originals={n:b'old' for n in po.OUTPUTS if n!=po.SOURCE_MARKER}
            for name,data in originals.items(): (root/name).write_bytes(data)
            class Response(io.BytesIO):
                headers={'ETag':'"fixture"'}
            def request(url, method='GET'):
                return Response(b'<a href="/descargas/po.zip">Consolidado PO vigente</a>')
            def engine(argv,check):
                with zipfile.ZipFile(argv[argv.index('-output')+1],'w') as z:
                    for name in po.EXCELS: z.writestr(name,b'fixture')
            validated={'po-data.json':json.dumps({'routes':[1]}).encode(),'redts-data.json.gz.b64':b'red','bus-data.json.gz':b'bus'}
            with patch.object(po,'ROOT',root), patch.object(po,'request',side_effect=request), patch.object(po,'download',return_value=('fixture',{})), patch.object(po.subprocess,'run',side_effect=engine):
                with patch.object(po,'convert_products',side_effect=ValueError('bad data')):
                    with self.assertRaises(ValueError): po.run(Path('/engine'),out)
                self.assertEqual({n:(root/n).read_bytes() for n in originals},originals)
                with patch.object(po,'convert_products',return_value=validated):
                    self.assertFalse(po.run(Path('/engine'),out,dry_run=True))
                    self.assertTrue(out.exists());self.assertFalse((root/po.SOURCE_MARKER).exists())
                    self.assertEqual({n:(root/n).read_bytes() for n in originals},originals)
                    self.assertTrue(po.run(Path('/engine'),out))
                    self.assertEqual({n:(root/n).read_bytes() for n in validated},validated)

    def test_pinned_workflow_and_publish_guard(self):
        workflow=(po.ROOT/'.github/workflows/update-official-po.yml').read_text()
        self.assertIn('ref: '+po.ENGINE_SHA,workflow)
        self.assertIn('group: excel-publish',workflow)
        self.assertIn("github.ref == 'refs/heads/main'",workflow)
        self.assertIn('!inputs.dry_run',workflow)
        self.assertNotIn('git push --force',workflow)

if __name__=='__main__': unittest.main()
