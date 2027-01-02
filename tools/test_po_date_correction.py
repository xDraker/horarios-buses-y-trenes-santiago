import io
import zipfile
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch
from openpyxl import Workbook
import po_date_correction as dc


class DateCorrectionTest(unittest.TestCase):
    def setUp(self):
        self.rule=dict(dc.REPAIRS[0])
        self.days={date(2026,12,26)+timedelta(days=i) for i in range(14)}
        self.original=self.workbook()
        self.rule['memberSha']=dc.sha(self.original)

    def workbook(self, end='2026-01-08', unit=11):
        w=Workbook();s=w.active;s.title='Tabla Horaria'
        s['D2']=unit;s['D3']='2026-2027';s['D4']=datetime(2026,12,26)
        s['D5']=datetime.fromisoformat(end);s['D5'].number_format='mm-dd-yy'
        s['B10']='G99';s['C10']='25:12:34'
        w.create_sheet('Auxiliar')['A1']='sin cambios'
        b=io.BytesIO();w.save(b)
        return b.getvalue()

    def call(self, **overrides):
        args=dict(content=self.original,package_sha=self.rule['package'],source=self.rule['source'],
                  full_name=self.rule['member'],unit='11',annex=4,days=self.days,declared=self.days)
        args.update(overrides)
        with patch.object(dc,'REPAIRS',(self.rule,)):
            return dc.correct(**args)

    def test_policy_exactly_five_unique_members(self):
        self.assertEqual(len(dc.REPAIRS),5)
        self.assertEqual(len({x['memberSha'] for x in dc.REPAIRS}),5)
        self.assertEqual({(x['unit'],x['annex']) for x in dc.REPAIRS},{('11',1),('11',4),('13',1),('13',4)})

    def test_u13_does_not_accept_u11_scope(self):
        self.rule=dict(next(x for x in dc.REPAIRS if x['unit']=='13' and x['annex']==4))
        self.original=self.workbook(unit=13)
        self.rule['memberSha']=dc.sha(self.original)
        with self.assertRaises(ValueError):self.call(unit='11')
        fixed,evidence=self.call(unit='13')
        self.assertEqual(evidence['originalHeader']['D2'],'13')
        self.assertEqual(dc._headers(fixed,'Tabla Horaria')[0][-1],datetime(2027,1,8))

    def test_exact_correction_only_changes_one_value(self):
        fixed,evidence=self.call()
        self.assertEqual(evidence['original'],'2026-01-08')
        self.assertEqual(evidence['corrected'],'2027-01-08')
        self.assertEqual(evidence['memberSha256'],dc.sha(self.original))
        self.assertEqual(evidence['correctedMemberSha256'],dc.sha(fixed))
        self.assertEqual(dc._headers(self.original,'Tabla Horaria')[0][-1],datetime(2026,1,8))
        self.assertEqual(dc._headers(fixed,'Tabla Horaria')[0][-1],datetime(2027,1,8))
        with zipfile.ZipFile(io.BytesIO(self.original)) as a,zipfile.ZipFile(io.BytesIO(fixed)) as b:
            self.assertEqual(a.namelist(),b.namelist())
            changes=[x for x in a.namelist() if a.read(x)!=b.read(x)]
            self.assertEqual(changes,['xl/worksheets/sheet1.xml'])
            import re
            xml=lambda z: re.sub(rb'(<c r="D5".*?<v>)[0-9]+(</v>)',rb'\1DATE\2',z.read(changes[0]),flags=re.DOTALL)
            self.assertEqual(xml(a),xml(b))

    def test_rejects_every_discrepant_tuple(self):
        bad=[dict(package_sha='0'*64),dict(content=self.workbook(unit=10)),dict(source='https://www.dtpm.cl/descargas/especiales/otro.zip'),
             dict(unit='10'),dict(annex=8),dict(full_name='otro.xlsx'),dict(days={min(self.days)}),dict(declared={min(self.days)})]
        for change in bad:
            with self.subTest(change=change.keys()):
                with self.assertRaises(ValueError):self.call(**change)

    def test_no_exception_for_new_corrected_source_or_unrelated_workbook(self):
        new=self.workbook('2027-01-08')
        self.assertEqual(self.call(content=new,package_sha='0'*64),(new,None))
        self.assertEqual(self.call(content=b'unrelated',full_name='other.xlsx'),(b'unrelated',None))
