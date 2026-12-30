#!/usr/bin/env python3
"""Consolidado oficial -> motor RED/TS Updater -> datos existentes de Horarios.

Los PO especiales perderían su alcance por fecha si se mezclan con el consolidado:
no se aceptan enlaces de días especiales aquí. Esos paquetes requieren una
exportación independiente por fecha, no un reemplazo de toda la vigencia.
"""
import argparse
import base64
import gzip
import hashlib
import json
import re
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from html.parser import HTMLParser
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path

import update_po
import update_excel
import update_gtfs
import build_bus_data

ROOT = Path(__file__).resolve().parents[1]
PAGE = 'https://www.dtpm.cl/index.php/programas-de-operaciones'
ENGINE_SHA = 'c5faafb4ff01612da2293394b479135a40735774'
UNITS = ('2','3','4','5','8','9','10','11','12','13','14','15','16','18','19')
SOURCE_MARKER = 'po-official-source.json'
OUTPUTS = ('po-data.json','redts-data.json.gz.b64','bus-data.json.gz',SOURCE_MARKER)
MAX_ZIP = 256 * 1024 * 1024
EXCELS = ('Horarios RED-TS.xlsx','Anexos 8 consolidado.xlsx')


def official(url):
    p = urllib.parse.urlsplit(url)
    return p.scheme == 'https' and p.netloc in ('www.dtpm.cl','dtpm.cl') and not p.fragment


class OfficialRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official(newurl):
            raise ValueError('Redirección no oficial')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def request(url, method='GET'):
    if not official(url):
        raise ValueError('URL no oficial')
    # Los índices oficiales pueden mezclar escapes %20 con caracteres UTF-8
    # sin escapar (p. ej. Año). Codificar solo para el transporte HTTP,
    # conservando los escapes existentes y la URL original en los metadatos.
    parts = urllib.parse.urlsplit(url)
    wire_url = urllib.parse.urlunsplit(parts._replace(
        path=urllib.parse.quote(parts.path, safe="/%:@!$&'()*+,;="),
        query=urllib.parse.quote(parts.query, safe="/?%:@!$&'()*+,;="),
    ))
    req = urllib.request.Request(wire_url, method=method, headers={'User-Agent':'HorariosPOUpdater/1.0'})
    opener=urllib.request.build_opener(OfficialRedirect())
    for attempt,delay in enumerate((15,45,0)):
        try:return opener.open(req,timeout=120)
        except (urllib.error.URLError,TimeoutError) as exc:
            if isinstance(exc,urllib.error.HTTPError) and exc.code not in (429,502,503,504):raise
            if not delay:raise
            print(f'DTPM temporalmente indisponible; reintento {attempt+1} en {delay}s')
            time.sleep(delay)


class ConsolidatedLinks(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.href=None; self.label=[]
    def handle_starttag(self, tag, attrs):
        if tag == 'a': self.href=dict(attrs).get('href'); self.label=[]
    def handle_data(self, data):
        if self.href is not None: self.label.append(data)
    def handle_endtag(self, tag):
        if tag == 'a' and self.href is not None:
            label=' '.join(' '.join(self.label).lower().split())
            url=urllib.parse.urljoin(PAGE,self.href)
            if label in ('consolidado po vigente','po consolidado','po consolidado vigente','consolidado po') and official(url) and urllib.parse.urlsplit(url).path.lower().startswith('/descargas/') and '/especiales/' not in urllib.parse.urlsplit(url).path.lower() and urllib.parse.urlsplit(url).path.lower().endswith('.zip'):
                self.links.append(url)
            self.href=None


def discover(html):
    parser=ConsolidatedLinks(); parser.feed(html)
    urls=list(dict.fromkeys(parser.links))
    if len(urls)!=1: raise ValueError(f'PO consolidado: se esperaba un ZIP oficial, encontrados {len(urls)}')
    return urls[0]


def fingerprint(headers):
    return {'etag':headers.get('ETag'), 'lastModified':headers.get('Last-Modified'), 'length':headers.get('Content-Length')}


def unchanged(previous, url, headers):
    # Solo omitir descarga si hay un validador fuerte. La URL sola no basta.
    etag=headers.get('etag')
    return bool(etag and not etag.startswith('W/') and previous.get('source')==url and previous.get('http')==headers and previous.get('engine')==ENGINE_SHA)


def download(url, dest):
    h=hashlib.sha256(); size=0
    with request(url) as resp, dest.open('wb') as f:
        meta=fingerprint(resp.headers)
        while (chunk:=resp.read(1024*1024)):
            size+=len(chunk)
            if size>MAX_ZIP: raise ValueError('ZIP PO excede límite')
            h.update(chunk); f.write(chunk)
    with zipfile.ZipFile(dest) as z:
        if not z.infolist() or len(z.infolist())>5000 or sum(x.file_size for x in z.infolist())>4*1024**3:
            raise ValueError('ZIP PO vacío o fuera de límites')
        if z.testzip(): raise ValueError('ZIP dañado')
    return h.hexdigest(), meta


def extract_products(archive, folder):
    """No extraer rutas arbitrarias; solo los dos artefactos exactos."""
    with zipfile.ZipFile(archive) as z:
        if sorted(z.namelist()) != sorted(EXCELS) or any(x.file_size>MAX_ZIP for x in z.infolist()):
            raise ValueError('Productos RED/TS inesperados o incompletos')
        for name in EXCELS:
            (folder/name).write_bytes(z.read(name))


def validate_units(routes, today=None):
    units={str(r['unit']).lstrip('U') for r in routes}
    if units != set(UNITS): raise ValueError(f'Cobertura PO incompleta o inesperada: {sorted(units)}')
    active=set()
    today=today or update_gtfs.today_santiago().isoformat()
    for route in routes:
        start,end=update_po.validity_range(route)
        if start<=today<=end: active.add(str(route["unit"]).lstrip("U"))
        if not any(route['groups'].values()): raise ValueError(f'Itinerario vacío: {route["id"]}')

    if active != set(UNITS): raise ValueError(f"Unidades sin PO vigente para {today}: {sorted(set(UNITS)-active)}")

def convert_products(root, folder):
    baseline=json.loads((root/'po-data.json').read_text(encoding='utf-8'))
    incoming=update_po.convert(folder/EXCELS[1]);validate_units(update_po.validate_routes(incoming))
    special_pairs=[]
    special_file=root/'po-special-data.json.gz'
    if special_file.exists():
        with gzip.open(special_file,'rt',encoding='utf-8') as stream:special=json.load(stream)
        if special.get('schema')!=1:raise ValueError('Metadatos PO especial inválidos')
        for package in special['packages']:
            if not official(package['source']):raise ValueError('Fuente especial no oficial')
            for group in package['groups']:special_pairs.extend(group.get('reassignments',[]))
    new_po=update_po.retain_history(baseline,incoming,False,official_full=True,observed_on=update_gtfs.today_santiago().isoformat(),special_pairs=special_pairs)
    # El histórico PO conserva los intervalos anteriores sin modificar el ordinario por fecha.
    po_bytes=json.dumps(new_po,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
    table=update_excel.convert(folder/EXCELS[0]);redts_bytes=base64.b64encode(gzip.compress(json.dumps(table,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),mtime=0))
    staged_redts=folder/'redts-data.json.gz.b64';staged_redts.write_bytes(redts_bytes)
    starts,ends=build_bus_data.load_redts_rules(staged_redts)
    if len(starts)<500 or len(ends)!=len(starts): raise ValueError('RED-TS incompleto')
    marker=json.loads((root/'gtfs-source.json').read_text())
    archive=folder/'gtfs.zip'; out=folder/'bus-data.json.gz'
    if update_gtfs.download(marker['source'],archive)!=marker['sha256']: raise ValueError('GTFS distinto del publicado')
    if not update_gtfs.feed_is_current(update_gtfs.validate_zip(archive),update_gtfs.today_santiago()): raise ValueError('GTFS fuera de vigencia')
    build_bus_data.main(str(archive),str(out),staged_redts);update_gtfs.validate_outputs(root/'gtfs-data.json',out)
    return {'po-data.json':po_bytes,'redts-data.json.gz.b64':redts_bytes,'bus-data.json.gz':out.read_bytes()}


def run(engine, archive_output, dry_run=False, force=False):
    root=ROOT; previous_path=root/SOURCE_MARKER
    previous=json.loads(previous_path.read_text()) if previous_path.exists() else {}
    with request(PAGE) as response:
        url=discover(response.read(2*1024*1024).decode('utf-8',errors='replace'))
    try:
        with request(url,'HEAD') as response: headers=fingerprint(response.headers)
    except OSError: headers={}
    if not force and unchanged(previous,url,headers):
        print('PO oficial sin cambios (ETag)'); return False
    with tempfile.TemporaryDirectory(prefix=".po-auto-",dir=root) as temp:
        folder=Path(temp);archive=folder/'consolidado.zip'
        sha,meta=download(url,archive)
        downloaded_at=datetime.now(ZoneInfo("America/Santiago")).isoformat()
        if not force and previous.get('sha256')==sha and previous.get('engine')==ENGINE_SHA:
            print('PO oficial sin cambios (SHA-256)');return False
        products=folder/'productos.zip'
        subprocess.run([str(engine),'-source',str(archive),'-output',str(products),'-units',','.join(UNITS)],check=True)
        extract_products(products,folder)
        payloads=convert_products(root,folder)
        metadata={'source':url,'sha256':sha,'http':meta,'engine':ENGINE_SHA,'units':list(UNITS),'routes':len(json.loads(payloads['po-data.json'])['routes']),'downloadedAt':downloaded_at}
        payloads[SOURCE_MARKER]=(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n').encode()
        archive_output.parent.mkdir(parents=True,exist_ok=True);archive_output.write_bytes(products.read_bytes())
        if dry_run:
            print('Validación completa; no se cambia ningún dato del repositorio');return False
        # Todos los datos se producen y validan antes de sustituirlos.
        for path,content in payloads.items(): (folder/(path+'.new')).write_bytes(content)
        for path in OUTPUTS: (folder/(path+'.new')).replace(root/path)
        print('PO consolidado validado y archivos listos para publicar');return True


def main():
    p=argparse.ArgumentParser();p.add_argument('--engine',type=Path,required=True);p.add_argument('--archive-output',type=Path,required=True);p.add_argument('--dry-run',action='store_true');p.add_argument('--force',action='store_true');a=p.parse_args()
    run(a.engine.resolve(),a.archive_output.resolve(),a.dry_run,a.force)

if __name__=='__main__': main()
