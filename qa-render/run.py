import pathlib,subprocess as sp,os,json,html,tempfile
from urllib.request import urlopen
out=pathlib.Path('qa-report');out.mkdir(exist_ok=True)
for name in ('index.html','resultados.json','pr60.html','pr60.json','pr60-live.html','pr60-live.json','pr65.html','pr65.json','pr65-live.html','pr65-live.json','metro-navidad.html','metro-navidad.json','metro-navidad-live.html','metro-navidad-live.json','pr72.html','pr72.json','pr67.html','pr67.json','pr67-live.html','pr67-live.json','red-grouping.html','red-grouping.json','red-grouping-live.html','red-grouping-live.json','pr70.html','pr70.json','red-aliases.html','red-aliases.json'):
    with urlopen('https://horarios-santiago-qa-1216.onrender.com/'+name,timeout=15) as r:
        (out/name).write_bytes(r.read())
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
base='fd77591cc341031c1359552b99505fd545986fbd'
head='233471c5425fefba8758283a7f3ac7f2da3c08d8'
result={'head':head,'base':base,'tests':[]}
env=dict(os.environ,NODE_PATH=str(pathlib.Path('.qa-node/node_modules').resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path('.qa-browsers').resolve()),TZ='America/Santiago')
def test(name,fn):
    try:
        detail=fn();ok=True
    except Exception as e:
        ok=False;detail=getattr(e,'stdout',None) or str(e)
    result['tests'].append({'name':name,'pass':ok,'detail':str(detail).strip()[-8000:]})
    return ok
def cmd(args,cwd=None,environment=env):
    return sp.run(args,cwd=cwd,env=environment,timeout=200,check=True,text=True,stdout=sp.PIPE,stderr=sp.STDOUT).stdout
with tempfile.TemporaryDirectory() as tmp:
    root=pathlib.Path(tmp)
    control=root/'control';candidate=root/'candidate';control.mkdir();candidate.mkdir()
    def prepare():
        repo=root/'git-data';repo.mkdir();cmd(['git','init','--bare'],repo)
        for sha,dest in [(base,control),(head,candidate)]:
            cmd(['git','fetch','--no-tags','--depth=1','https://github.com/xDraker/horarios-buses-y-trenes-santiago.git',sha],repo)
            archive=root/'snapshot.tar'
            cmd(['git','archive','-o',str(archive),sha],repo)
            cmd(['tar','-xf',str(archive),'-C',str(dest)])
        files=cmd(['git','diff','--name-only',base,head],repo).splitlines()
        assert 'app.js' in files and not any(p.endswith(('.json','.xlsx','.gz','.csv')) for p in files),files
        return ', '.join(files)
    def browser(snap,is_baseline,runner=env):
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=snap))
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            runenv=dict(runner,TEST_SITE_URL='http://127.0.0.1:%d/'%server.server_port,TEST_BASELINE='1' if is_baseline else '0')
            logs=cmd(['node',str(candidate/'tests/po-nearby-browser.test.js')],environment=runenv)
            return [json.loads(line) for line in logs.splitlines() if line.startswith('{')]
        finally: server.shutdown();server.server_close()
    if test('Versiones exactas: ningún archivo de datos fue modificado',prepare):
        for name in ('frontend-accessibility','arrival-refresh','arrival-grouping','transport-contracts','source-hygiene','po-nearby'):
            test(name,lambda:cmd(['node','tests/'+name+'.test.js'],candidate))
        if test('Dependencia Playwright',lambda:cmd(['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0'])):
            runner=env
            installed=test('Instalación Chromium (Playwright)',lambda:cmd(['.qa-node/node_modules/.bin/playwright','install','chromium','--only-shell']))
            if not installed:
                def fallback():
                    cmd(['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0','@sparticuz/chromium@143.0.4'])
                    runner['TEST_BROWSER_PATH']=cmd(['node','-e','require("@sparticuz/chromium").executablePath().then(console.log)']).strip()
                    result['tests'][-1]['pass']=None
                    return 'Chromium alternativo '+runner['TEST_BROWSER_PATH']
                installed=test('Instalación Chromium alternativa',fallback)
            if installed:
                def comparison():
                    before=browser(control,True,runner);after=browser(candidate,False,runner)
                    assert len(before)==len(after)==4
                    for a,b in zip(before,after):
                        assert a['width']==b['width']
                        assert [(x['code'],x['distance']) for x in a['stops']]==[(x['code'],x['distance']) for x in b['stops']],(a,b)
                        assert all(x['overflow']<=1 and not x['nowrap'] for x in b['stops'])
                    result['browser']={'control':before,'candidate':after}
                    return '\n'.join(f"{b['width']} px: desborde máximo {max(x['overflow'] for x in a['stops'])} → {max(x['overflow'] for x in b['stops'])} px; mismos códigos y distancias. PC7 se puede seleccionar con teclado y abre sus salidas." for a,b in zip(before,after))
                test('Paraderos cercanos en PO: control vs. candidato',comparison)
                def layout():
                    runenv=dict(runner,TEST_BASELINE='0')
                    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=candidate))
                    Thread(target=server.serve_forever,daemon=True).start()
                    try:
                        runenv['TEST_SITE_URL']='http://127.0.0.1:%d/'%server.server_port
                        return cmd(['node',str(candidate/'tests/arrivals-accessibility-browser.test.js')],environment=runenv)
                    finally: server.shutdown();server.server_close()
                test('Regresión #70 y paradero PC7/103/117',layout)
(out/'po-nearby.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows=''.join('<h2>'+html.escape(t['name'])+': '+('aprobada' if t['pass'] is True else 'no disponible' if t['pass'] is None else 'fallida')+'</h2><pre style="white-space:pre-wrap">'+html.escape(t['detail'])+'</pre>' for t in result['tests'])
(out/'po-nearby.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA · Paraderos cercanos</title><h1>Paraderos cercanos en salidas programadas RED</h1><p>Candidato <code>'+head+'</code> vs <code>'+base+'</code>. Coordenadas de prueba del paradero público PC7; no se usa la ubicación de un teléfono.</p>'+rows)
