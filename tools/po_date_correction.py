"""Five reviewed DTPM XLSX date corrections; original package remains immutable."""
import hashlib
import io
import posixpath
import re
import urllib.parse
import zipfile
from datetime import date, datetime, timedelta
from xml.etree import ElementTree as ET
from openpyxl import load_workbook
from openpyxl.utils.datetime import to_excel

REPAIRS = (
    dict(source='https://www.dtpm.cl/descargas/especiales/DEP-Apoyo-Estival-26Dic26-al-08Ene27.zip',
         package='b053b901598d0afddc45f8d1ea2dca6707e42fc9f2122c637bcd39f64c1406e5',
         member='PO 2026-2027(26Dic26 al 08Ene27) U11 - Anexo 4.xlsx',
         memberSha='fb5a3e88a7f97e63b6e55fdb73821aa92df837174bf5a7a83eb3831c906aaa7d',
         unit='11', annex=4, sheet='Tabla Horaria', start='2026-12-26', original='2026-01-08', corrected='2027-01-08'),
    dict(source='https://www.dtpm.cl/descargas/especiales/DEP%20Previo%20y%20Año%20Nuevo.zip',
         package='c288140f176ba1fc2332053d3d4dcc705d3e2f05f1a69e0663fd967a62d691bb',
         member='PO 2026-2027(31Dic26 al 01Ene27) U11 - Anexo 1.xlsx',
         memberSha='89c27bdc1e83409fd5427c21645e7c2b4ae9ae6538276b4ef5ab6a2068d2274a',
         unit='11', annex=1, sheet='Horarios', start='2026-12-31', original='2026-01-01', corrected='2027-01-01'),
    dict(source='https://www.dtpm.cl/descargas/especiales/DEP-Apoyo-Estival-26Dic26-al-08Ene27.zip',
         package='b053b901598d0afddc45f8d1ea2dca6707e42fc9f2122c637bcd39f64c1406e5',
         member='PO 2026-2027(26Dic26 al 08Ene27) U11 - Anexo 1.xlsx',
         memberSha='c7c8474a69a396dde9ebd7aa3b35b2c0e5dfb309c1b08f4a097638673e6efac5',
         unit='11', annex=1, sheet='Horarios', start='2026-12-26', original='2026-01-08', corrected='2027-01-08'),
    dict(source='https://www.dtpm.cl/descargas/especiales/DEP-Apoyo-Estival-26Dic26-al-08Ene27.zip',
         package='b053b901598d0afddc45f8d1ea2dca6707e42fc9f2122c637bcd39f64c1406e5',
         member='PO 2026-2027(26Dic26 al 08Ene27) U13 - Anexo 1.xlsx',
         memberSha='321a40dfc502e24ab270cf9ab6906e34fa54882b6d682bcecc39ee46f184c4ce',
         unit='13', annex=1, sheet='Horarios', start='2026-12-26', original='2026-01-08', corrected='2027-01-08'),
    dict(source='https://www.dtpm.cl/descargas/especiales/DEP-Apoyo-Estival-26Dic26-al-08Ene27.zip',
         package='b053b901598d0afddc45f8d1ea2dca6707e42fc9f2122c637bcd39f64c1406e5',
         member='PO 2026-2027(26Dic26 al 08ene27) U13 - Anexo 4.xlsx',
         memberSha='a3db84f0bc1426cffa05e800a67b9093a3d60a44fe799f4412d4e88757b58b8f',
         unit='13', annex=4, sheet='Tabla Horaria', start='2026-12-26', original='2026-01-08', corrected='2027-01-08'),
)
MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def _headers(content, sheet):
    book = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
    try:
        ws = book[sheet]
        return tuple(ws[c].value for c in ('D2','D3','D4','D5')), book.epoch
    finally:
        book.close()


def _cell_date(x):
    return x.date().isoformat() if isinstance(x, datetime) else None


def _replace_xml_date(content, sheet_name, epoch, old, new):
    """Change only the numeric value of D5; preserve every other XML member byte-for-byte."""
    buf = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src:
        names = src.namelist()
        if len(names) != len(set(names)):
            raise ValueError('Libro con miembros duplicados')
        workbook = ET.fromstring(src.read('xl/workbook.xml'))
        sheets = [e for e in workbook.findall(f'.//{{{MAIN}}}sheet') if e.get('name') == sheet_name]
        if len(sheets) != 1:
            raise ValueError('Hoja de corrección no inequívoca')
        rel_id = sheets[0].get(f'{{{OFFICE}}}id')
        rels = ET.fromstring(src.read('xl/_rels/workbook.xml.rels'))
        paths = [r.get('Target') for r in rels.findall(f'{{{PACKAGE}}}Relationship') if r.get('Id') == rel_id and r.get('TargetMode') != 'External']
        if len(paths) != 1 or not paths[0]:
            raise ValueError('Relación XLSX de hoja no inequívoca')
        target = paths[0].lstrip('/') if paths[0].startswith('/') else posixpath.normpath(posixpath.join('xl',paths[0]))
        if not target.startswith('xl/worksheets/') or target not in names:
            raise ValueError('Ruta XML de hoja inesperada')
        xml = src.read(target)
        cells = list(re.finditer(rb'<c\b[^>]*\br="D5"[^>]*>.*?</c>',xml,re.DOTALL))
        if len(cells) != 1:
            raise ValueError('Celda D5 XML no inequívoca')
        cell = cells[0]
        old_serial = str(int(to_excel(datetime.fromisoformat(old),epoch))).encode()
        new_serial = str(int(to_excel(datetime.fromisoformat(new),epoch))).encode()
        before = cell.group()
        values = list(re.finditer(rb'<v>([0-9]+)(?:\.0+)?</v>',before))
        if len(values) != 1 or values[0].group(1) != old_serial or b'<f' in before:
            raise ValueError('Valor XML original de D5 inesperado')
        value = values[0]
        fixed = before[:value.start(1)]+new_serial+before[value.end(1):]
        revised = xml[:cell.start()]+fixed+xml[cell.end():]
        with zipfile.ZipFile(buf,'w') as dst:
            for info in src.infolist():
                dst.writestr(info,revised if info.filename == target else src.read(info))
    return buf.getvalue()


def correct(content, package_sha, source, full_name, unit, annex, days, declared):
    """No repair for an unrelated workbook or for a corrected replacement from DTPM."""
    member = posixpath.basename(full_name)
    digest = sha(content)
    matches = [r for r in REPAIRS if member == r['member'] or digest == r['memberSha']]
    if not matches:
        return content, None
    if len(matches) != 1:
        raise ValueError('Corrección documental ambigua')
    rule = matches[0]
    original, epoch = _headers(content,rule['sheet'])
    start, end = (_cell_date(original[2]),_cell_date(original[3]))
    # A newly published, already-correct workbook is not an exception and is
    # left entirely to the normal motor validation.
    if digest != rule['memberSha'] and package_sha != rule['package'] and start == rule['start'] and end == rule['corrected']:
        return content, None
    scope = {date.fromisoformat(rule['start'])+timedelta(days=i)
             for i in range((date.fromisoformat(rule['corrected'])-date.fromisoformat(rule['start'])).days+1)}
    if (package_sha != rule['package'] or digest != rule['memberSha'] or member != rule['member']
        or urllib.parse.unquote(source or '') != urllib.parse.unquote(rule['source'])
        or unit != rule['unit'] or annex != rule['annex'] or days != scope or declared != scope
        or str(original[0]).strip() != rule['unit'] or original[1] != '2026-2027' or start != rule['start'] or end != rule['original']):
        raise ValueError('Corrección documental rechazada: paquete, miembro, alcance o D3/D4/D5 no coinciden')
    corrected = _replace_xml_date(content,rule['sheet'],epoch,rule['original'],rule['corrected'])
    after,_ = _headers(corrected,rule['sheet'])
    if after[:3] != original[:3] or _cell_date(after[3]) != rule['corrected']:
        raise ValueError('La fecha documental corregida no se verificó')
    evidence = {'source':rule['source'],'packageSha256':package_sha,'memberSha256':digest,
                'correctedMemberSha256':sha(corrected),'sheet':rule['sheet'],'cell':'D5',
                'original':rule['original'],'corrected':rule['corrected'],
                'originalHeader':{'D2':str(original[0]),'D3':original[1],'D4':start,'D5':end},
                'indexedDates':sorted(x.isoformat() for x in scope),
                'criterion':'Índice oficial DTPM y fecha de nombre del miembro; D3/D4/D5 y hashes verificados'}
    print(f"Corrección U{unit} auditada {member}: D5 {rule['original']} → {rule['corrected']} (original intacto)")
    return corrected,evidence
