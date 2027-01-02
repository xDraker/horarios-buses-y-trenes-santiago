#!/usr/bin/env python3
"""Import dated DTPM special timetables without modifying the ordinary PO.

Only explicit dated ZIP links on DTPM's annual index are considered. Select
one timetable per unit and date; keep Annex 1 separately when supplied. The
pinned RED/TS engine does the workbook transformation, not this orchestrator.
"""
import argparse
import gzip
import hashlib
import io
import json
import re
import subprocess
import tempfile
import urllib.error
import urllib.parse
import zipfile
from datetime import date, timedelta, datetime
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo
from openpyxl import load_workbook

import update_official_po as ordinary
import update_po
import update_excel
from po_date_correction import correct

ROOT = ordinary.ROOT
OUTPUT = 'po-special-data.json.gz'
PIPELINE_VERSION = 2
PAGE = 'https://www.dtpm.cl/index.php/programas-de-operaciones/dias-especiales-programados-'
EVENT_PAGE = 'https://www.dtpm.cl/index.php/programas-de-operaciones/programas-de-operacion-especiales-'
MONTHS = dict(zip(('ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'),range(1,13)))
DATE_RE = re.compile(r'(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})(?!\d)')
MEMBER = re.compile(r'\(([^)]+)\).*?\bU\s*0*(\d{1,2})\s*-\s*Anexo\s*(\d+)\b', re.I)
TOKEN = re.compile(r'(\d{1,2})\s*(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\s*(\d{4}|\d{2})?', re.I)


def inclusive(start, end):
    if end < start or (end-start).days > 45:
        raise ValueError('Vigencia especial invertida o demasiado extensa')
    return {start+timedelta(days=n) for n in range((end-start).days+1)}


def index_days(label):
    matches=list(DATE_RE.finditer(label))
    days=set()
    i=0
    def parse(m):
        d,mo,y=map(int,m.groups())
        return date(y+2000 if y<100 else y,mo,d)
    while i<len(matches):
        start=parse(matches[i])
        if i+1<len(matches) and re.fullmatch(r'\s*(?:al|a|[-–])\s*',label[matches[i].end():matches[i+1].start()],re.I):
            days.update(inclusive(start,parse(matches[i+1])));i+=2
        else:
            days.add(start);i+=1
    return days


class Links(HTMLParser):
    def __init__(self,page):
        super().__init__();self.page=page;self.href=None;self.label=[];self.entries=[]
    def handle_starttag(self,tag,attrs):
        if tag=='a':self.href=dict(attrs).get('href');self.label=[]
    def handle_data(self,data):
        if self.href is not None:self.label.append(data)
    def handle_endtag(self,tag):
        if tag=='a' and self.href is not None:
            label=' '.join(' '.join(self.label).split())
            url=urllib.parse.urljoin(self.page,self.href)
            path=urllib.parse.urlsplit(url).path.lower()
            if label and ordinary.official(url) and path.startswith('/descargas/especiales/') and path.endswith('.zip'):
                try:days=index_days(label)
                except ValueError:days=set()
                if days:self.entries.append((url,label,days))
            self.href=None


def discover(html,page,today=None):
    parser=Links(page);parser.feed(html)
    entries={}
    for url,label,days in parser.entries:
        # Historical event indices may reuse URLs; only validate the active import window.
        if today and (max(days)<today-timedelta(days=7) or min(days)>today+timedelta(days=31)):continue
        if url in entries and entries[url]!=(label,days):
            raise ValueError('ZIP especial con dos alcances discrepantes: '+url)
        entries[url]=(label,days)
    return [(url,label,days) for url,(label,days) in entries.items()]


def discover_years(today):
    """Read both official index formats; only a 404 means an absent index."""
    entries=[]
    years=(today.year-1,today.year,today.year+1) if today.month==1 else (today.year,today.year+1)
    for year in years:
        found=False
        for prefix in (PAGE,EVENT_PAGE):
            page=prefix+str(year)
            try:
                with ordinary.request(page) as response:
                    entries.extend(discover(response.read(2*1024*1024).decode('utf-8',errors='replace'),page,today))
                found=True
            except urllib.error.HTTPError as exc:
                if exc.code!=404:raise
        if not found and year==today.year and not (today.month==1 and entries):
            raise ValueError(f'No existe índice oficial de PO especiales para {year}')
    unique={}
    for url,label,days in entries:
        if url in unique and unique[url]!=(url,label,days):raise ValueError('Índices oficiales con alcance discrepante: '+url)
        unique[url]=(url,label,days)
    return list(unique.values())


class RoutePlanOnly(ValueError):
    """A documented route plan (Annex 2) is not a departure timetable."""


def route_plan_workbook(content):
    book=load_workbook(io.BytesIO(content),read_only=True,data_only=True)
    try:
        routes=0
        for sheet in book:
            first=next(sheet.iter_rows(min_row=1,max_row=1,max_col=6,values_only=True),())
            header=str(first[0] or '').strip() if first else ''
            if re.fullmatch(r'ANEXO[-– ]*PO\s+N[°º.]?\s*2\s*:\s*TRAZADOS',header,re.I):
                routes+=1
            elif not (sheet.title.casefold()=='distancias' and
                      tuple(str(v or '').strip().casefold() for v in first[:3])==('unidad','servicio','descripción servicio')):
                return False
        return routes>0
    finally:book.close()


def member_days(spec, declared):
    matches=list(TOKEN.finditer(spec))
    if not matches:raise ValueError('Anexo sin fecha explícita: '+spec)
    def parse(m):
        d,mo,y=m.groups();d=int(d);mo=MONTHS[mo.lower()]
        candidates=[x for x in declared if x.day==d and x.month==mo and (not y or x.year==int(y)+(2000 if len(y)==2 else 0))]
        if len(candidates)!=1:raise ValueError('Fecha de anexo fuera del índice o ambigua: '+spec)
        return candidates[0]
    out=set();i=0
    while i<len(matches):
        start=parse(matches[i])
        if i+1<len(matches) and re.fullmatch(r'\s*(?:al|a|[-–])\s*',spec[matches[i].end():matches[i+1].start()],re.I):
            out.update(inclusive(start,parse(matches[i+1])));i+=2
        else:out.add(start);i+=1
    if not out<=declared:raise ValueError('Rango de anexo no cubierto por índice: '+spec)
    return out


def workbook_metadata(content, annex):
    book=load_workbook(io.BytesIO(content),read_only=True,data_only=True)
    try:
        named={name.casefold():name for name in book.sheetnames}
        target={1:'horarios',4:'tabla horaria',8:'salidas'}.get(annex)
        if target and target not in named:
            # Anexo 4 de paradas de U2–U5 no es una tabla de itinerarios.
            raise ValueError('No existe hoja '+target)
        sheet=book[named[target]] if target else book[book.sheetnames[0]]
        sheet.reset_dimensions()
        headers={}
        for row in sheet.iter_rows(min_row=1,max_row=7,values_only=True):
            if row and isinstance(row[0],str):
                key=row[0].strip().upper()
                if key in ('FECHA INICIO','FECHA TÉRMINO','FECHA TERMINO'):
                    val=next((v for v in row[1:] if v is not None),'')
                    headers[key]=str(val.date() if isinstance(val,datetime) else val)
        return headers
    finally:book.close()


def collect(archive,declared,source_url=None):
    """Select by exact indexed date; more specific dated workbook wins.
    Ignore unrelated annex forms and never infer an unlisted date.
    """
    with archive.open('rb') as package:
        package_sha=hashlib.file_digest(package,'sha256').hexdigest()
    records=[]
    route_plans=[]
    unrecognized=[]
    budget=[512*1024*1024]
    def walk(z,depth=0,prefix=''):
        if depth>3:raise ValueError('Demasiados ZIP anidados')
        for item in z.infolist():
            if item.is_dir():continue
            name=Path(item.filename.replace('\\','/')).name
            if name.startswith('~$'):continue
            if item.file_size>budget[0]:raise ValueError('ZIP expandido excede límite')
            budget[0]-=item.file_size
            if name.lower().endswith('.zip'):
                with zipfile.ZipFile(io.BytesIO(z.read(item))) as nested:walk(nested,depth+1,prefix+name+'/')
                continue
            if not name.lower().endswith('.xlsx'):
                if name.lower().endswith(('.xls','.xlsm','.xlsb')):unrecognized.append(prefix+name)
                continue
            m=MEMBER.search(name)
            if not m:
                if re.search(r'Anexo\s*(1|3|4|8)\b',name,re.I):raise ValueError('Anexo de horario sin fecha o unidad: '+name)
                # A POE can carry a verified Annex 2 route plan, not times.
                if 'trazados' in name.casefold() and route_plan_workbook(z.read(item)):
                    route_plans.append(prefix+name)
                else:unrecognized.append(prefix+name)
                continue
            spec,unit,annex=m.groups();unit=str(int(unit));annex=int(annex)
            if annex==2:
                if route_plan_workbook(z.read(item)):route_plans.append(prefix+name)
                else:unrecognized.append(prefix+name)
                continue
            if annex not in (1,3,4,8):continue
            if annex in (4,8) and annex!=(8 if 2<=int(unit)<=5 else 4):continue
            days=member_days(spec,declared)
            content=z.read(item)
            meta=workbook_metadata(content,annex)
            corrected,trace=correct(content,package_sha,source_url,prefix+name,unit,annex,days,declared)
            records.append((unit,annex,days,prefix+name,corrected,meta,trace))
    with zipfile.ZipFile(archive) as z:walk(z)
    if not records:
        if route_plans and not unrecognized:
            raise RoutePlanOnly('POE de trazados sin Anexos 1/4/8 de horario: '+', '.join(route_plans))
        raise ValueError('ZIP especial sin anexos fechados compatibles')
    return records


def select(records,day):
    selected={}
    for entry in records:
        unit,annex,days,name,*_=entry
        if day not in days:continue
        key=(unit,annex)
        old=selected.get(key)
        if old and len(old[2])==len(days):
            raise ValueError('Anexos duplicados para misma unidad/fecha: '+name)
        if not old or len(days)<len(old[2]):selected[key]=entry
    return selected


def engine_zip(engine,folder,selected,product):
    required=1 if product=='annex1' else None
    units={u for u,a in selected if (a==required if required else a in (4,8))}
    if not units:return None,[]
    src=folder/(product+'-input.zip');out=folder/(product+'-output.zip')
    with zipfile.ZipFile(src,'w',zipfile.ZIP_DEFLATED) as z:
        for (u,a),entry in selected.items():
            name,b=entry[3:5]
            if u in units and (a==1 if required else a in (1,3,4,8)):
                z.writestr(Path(name).name,b)
    issues=folder/(product+'-issues.json')
    subprocess.run([str(engine),'-source',str(src),'-output',str(out),'-units',','.join(sorted(units,key=int)),'-products',product,'-special','-issues',str(issues)],check=True)
    expected=ordinary.EXCELS[0 if required else 1]
    with zipfile.ZipFile(out) as z:
        if z.namelist()!=[expected]:raise ValueError('Producto especial inesperado')
        path=folder/expected;path.write_bytes(z.read(expected))
    return path,json.loads(issues.read_text())


def compact_annex1(path):
    if not path:return []
    sheet=update_excel.convert(path)['sheets'][0]
    rows=sheet['rows']
    # The pinned exporter generates this exact seven-column header.
    if [str(c['v']) for c in rows[1]][:7]!=['Unidad de Servicio','Código Usuario Servicio','Sentido','Tipo Día','Tramo Horario','Hora Inicio Servicio','Hora Término Servicio']:
        raise ValueError('Encabezado especial Anexo 1 inesperado')
    return [[c.get('v') for c in row[:7]] for row in rows[2:] if len(row)>=7 and str(row[1].get('v') or '').strip()]


def process_archive(archive, declared, engine, products,source_url=None):
    records=collect(archive,declared,source_url)
    groups={}
    # Avoid reprocessing the identical range workbook for every date.
    for day in sorted(declared):
        chosen=select(records,day)
        if not any(a in (4,8) for _,a in chosen):raise ValueError('Día sin tabla horaria: '+day.isoformat())
        key=tuple(sorted(e[3] for e in chosen.values()))
        groups.setdefault(key,[]).append(day)
    result=[]
    for dates in groups.values():
        chosen=select(records,dates[0])
        folder=products/dates[0].isoformat();folder.mkdir(parents=True)
        paths=[engine_zip(engine,folder,chosen,p) for p in ('annex8','annex1')]
        routes=update_po.validate_routes(update_po.convert(paths[0][0],partial=True))
        for r in routes:
            if not any(r['groups'].values()):raise ValueError('Servicio especial sin salidas: '+r['id'])
        annex1=compact_annex1(paths[1][0])
        issues=paths[0][1]+paths[1][1]
        evidence=[{'unit':u,'annex':a,'file':e[3],'workbookDates':e[5],**({'dateCorrection':e[6]} if e[6] else {})} for (u,a),e in sorted(chosen.items()) if a!=3]
        # Keep only converted products for audit artifacts, not temporary source ZIPs.
        for file in folder.glob('*-input.zip'):file.unlink()
        result.append({'dates':[d.isoformat() for d in dates],'routes':routes,'annex1':annex1,'evidence':evidence,'issues':issues})
    return result


def read_payload(root):
    path=root/OUTPUT
    if not path.exists():return {'schema':1,'packages':[]}
    with gzip.open(path,'rt',encoding='utf-8') as src:data=json.load(src)
    if data.get('schema')!=1 or not isinstance(data.get('packages'),list):raise ValueError('PO especial previo inválido')
    return data


def route_key(r):
    return (str(r['unit']).lstrip('U'),str(r['ts']).strip().upper())


def operational_shape(r):
    return frozenset((key,i) for key,rows in r['groups'].items() for i in (0,1)
                     if any(row[i] for row in rows))


def temporary_reassignments(label, group, ordinary_data):
    """Only DTPM-documented support of named units can displace another TS.
    Match unique same-code pairs, using the itinerary direction/day/period
    signature to distinguish multiple variants. Never guess from TS position.
    """
    match=re.search(r'Apoyo\s+U(\d+)\s*(?:[-–]|y|e)\s*U(\d+)',label,re.I)
    if not match:return [],[]
    old_units=set(match.groups())
    first=min(group['dates'])
    selected={route_key(r):(None,r) for r in update_po.select_ordinary_routes(ordinary_data,first)}
    olds=[r for _,r in selected.values() if str(r['unit']).lstrip('U') in old_units]
    news=[r for r in group['routes'] if str(r['unit']).lstrip('U') not in old_units]
    newkeys={route_key(r) for r in group['routes']}
    pairs=[];ambiguous=[]
    def ident(r):
        return {'unit':str(r['unit']).lstrip('U'),'ts':str(r['ts']),'route':r['route']}
    for code in sorted({str(x['route']).strip().upper() for x in news}):
        left=[r for r in olds if r['route'].strip().upper()==code and route_key(r) not in newkeys]
        right=[r for r in news if r['route'].strip().upper()==code and route_key(r) not in selected]
        if not left or not right:continue
        if len(left)==len(right)==1 and operational_shape(left[0])&operational_shape(right[0]):
            candidates=[(left[0],right[0])]
        else:
            candidates=[(o,n) for o in left for n in right if operational_shape(o)==operational_shape(n)]
            candidates=[(o,n) for o,n in candidates
                        if sum(route_key(x)==route_key(o) for x,_ in candidates)==1
                        and sum(route_key(y)==route_key(n) for _,y in candidates)==1]
        for old,new in candidates:pairs.append({'from':ident(old),'to':ident(new),'evidence':'Código usuario coincidente; unidad de apoyo publicada y patrón operativo compatible'})
        unresolved=[ident(o) for o in left if all(route_key(o)!=route_key(a) for a,_ in candidates)]
        if unresolved:ambiguous.extend(unresolved)
    return pairs,ambiguous


def validate_payload(data):
    seen={}
    for package in data['packages']:
        for group in package['groups']:
            for day in group['dates']:
                date.fromisoformat(day)
                for route in group['routes']:
                    for key,rows in route['groups'].items():
                        for sense in (0,1):
                            if not any(row[sense] for row in rows):continue
                            identity=(day,str(route['unit']),str(route['ts']).upper(),key,sense)
                            scope=len(group['dates'])
                            if scope in seen.get(identity,set()):raise ValueError('Dos PO especiales de igual alcance superpuestos para '+str(identity))
                            seen.setdefault(identity,set()).add(scope)
    return data


def run(engine,artifact,today=None,dry_run=False,force=False):
    today=today or datetime.now(ZoneInfo('America/Santiago')).date()
    data=read_payload(ROOT);previous={p['source']:p for p in data['packages']}
    entries=discover_years(today)
    next_packages=dict(previous)
    ordinary_data=json.loads((ROOT/'po-data.json').read_text())
    artifact.mkdir(parents=True,exist_ok=True)
    for url,label,days in entries:
        if max(days)<today-timedelta(days=7) or min(days)>today+timedelta(days=31):continue
        prior=previous.get(url,{})
        try:
            with ordinary.request(url,'HEAD') as response:headers=ordinary.fingerprint(response.headers)
        except OSError:headers={}
        if not force and prior.get('pipeline')==PIPELINE_VERSION and ordinary.unchanged(prior,url,headers) and prior.get('dates')==sorted(d.isoformat() for d in days):continue
        with tempfile.TemporaryDirectory(prefix='po-special-') as temp:
            archive=Path(temp)/'special.zip'
            sha,meta=ordinary.download(url,archive)
            if not force and prior.get('sha256')==sha and prior.get('dates')==sorted(d.isoformat() for d in days) and prior.get('engine')==ordinary.ENGINE_SHA and prior.get('pipeline')==PIPELINE_VERSION:
                next_packages[url]={**prior,'http':meta,'downloadedAt':datetime.now(ZoneInfo('America/Santiago')).isoformat()}
                continue
            downloaded=datetime.now(ZoneInfo('America/Santiago')).isoformat()
            folder=artifact/sha[:12]
            try:
                groups=process_archive(archive,days,engine,folder,url)
            except RoutePlanOnly as exc:
                if prior.get('groups'):raise ValueError('El ZIP ya publicado perdió sus horarios: '+url) from exc
                print(label, str(exc), '— no se modifican horarios')
                continue
            for group in groups:
                group['reassignments'],group['unmappedVariants']=temporary_reassignments(label,group,ordinary_data)
            next_packages[url]={'source':url,'label':label,'dates':sorted(d.isoformat() for d in days),'sha256':sha,'http':meta,
                                'engine':ordinary.ENGINE_SHA,'pipeline':PIPELINE_VERSION,'downloadedAt':downloaded,'groups':groups}
            for old_url,old in previous.items():
                if old_url!=url and old_url not in {x[0] for x in entries} and old.get('label')==label and old.get('dates')==next_packages[url]['dates']:
                    next_packages.pop(old_url,None)
            print(label, len(groups), 'grupos fechados validados')
    result=validate_payload({'schema':1,'packages':list(next_packages.values())})
    if result==data:return False
    if dry_run:return False
    out=ROOT/OUTPUT;tmp=out.with_suffix('.tmp')
    try:
        tmp.write_bytes(gzip.compress(json.dumps(result,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),mtime=0))
        tmp.replace(out)
    finally:tmp.unlink(missing_ok=True)
    return True


def main():
    p=argparse.ArgumentParser();p.add_argument('--engine',required=True,type=Path);p.add_argument('--artifact',required=True,type=Path);p.add_argument('--dry-run',action='store_true');p.add_argument('--force',action='store_true');p.add_argument('--test-archive',type=Path);p.add_argument('--dates');p.add_argument('--source-url')
    a=p.parse_args()
    if a.test_archive:
        if not a.dates:raise ValueError('Se requieren fechas explícitas para el fixture')
        groups=process_archive(a.test_archive,{date.fromisoformat(x) for x in a.dates.split(',')},a.engine.resolve(),a.artifact.resolve(),a.source_url)
        validate_payload({'schema':1,'packages':[{'source':'fixture','groups':groups}]})
        (a.artifact/'fixture.json').write_text(json.dumps(groups,ensure_ascii=False,separators=(',',':')))
    else:run(a.engine.resolve(),a.artifact.resolve(),dry_run=a.dry_run,force=a.force)


if __name__=='__main__':main()
