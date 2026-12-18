import pathlib,subprocess as sp,os,json,html,tempfile
from urllib.request import urlopen
out=pathlib.Path('qa-report');out.mkdir(exist_ok=True)
for name in ('index.html','resultados.json','pr60.html','pr60.json','pr60-live.html','pr60-live.json','pr65.html','pr65.json','pr65-live.html','pr65-live.json','metro-navidad.html','metro-navidad.json','metro-navidad-live.html','metro-navidad-live.json','pr72.html','pr72.json','pr67.html','pr67.json'):
    with urlopen('https://horarios-santiago-qa-1216.onrender.com/'+name,timeout=15) as r:
        (out/name).write_bytes(r.read())
base='af42866ed0d58243ff6053db58db71d092e55f5b'
head='bcd8f15fe7ed1cd992cace02c54671c41ff2ef17'
result={'head':head,'base':base,'tests':[]}
env=dict(os.environ,NODE_PATH=str(pathlib.Path('.qa-node/node_modules').resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path('.qa-browsers').resolve()),TZ='America/Santiago')
def test(name,fn):
    try:
        detail=fn();ok=True
    except Exception as e:
        ok=False;detail=getattr(e,'stdout',None) or str(e)
    result['tests'].append({'name':name,'pass':ok,'detail':str(detail).strip()[-4000:]})
    return ok
def cmd(args,cwd=None,environment=env):
    return sp.run(args,cwd=cwd,env=environment,timeout=180,check=True,text=True,stdout=sp.PIPE,stderr=sp.STDOUT).stdout
def website():
    import hashlib
    url='https://horariosbustrenmetrostgo.runs-on.dev'
    with urlopen(url+'/',timeout=20) as r:
        assert b'app.js?v=20261218-arrival-recovery' in r.read(),'El HTML no referencia la versión nueva'
    with urlopen(url+'/app.js?v=20261218-arrival-recovery',timeout=20) as r:
        blob=r.read()
    digest=hashlib.sha1(('blob '+str(len(blob))+'\x00').encode()+blob).hexdigest()
    assert digest=='8c6f7bd31b9872466144e222e2034054706be8c7',digest
    return 'La web publicada sirve el mismo app.js validado en el candidato.'
if test('Identidad de la versión publicada',website):
    if test('Instalación Playwright',lambda:cmd(['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0'])) and test('Instalación Chromium',lambda:cmd(['.qa-node/node_modules/.bin/playwright','install','chromium','--only-shell'])):
        test('Navegador web publicada con predictor simulado',lambda:cmd(['node','qa-render/pr67-live.cjs']))
(out/'pr67-live.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows=''.join('<h2>'+html.escape(t['name'])+': '+('aprobada' if t['pass'] else 'fallida')+'</h2><pre style="white-space:pre-wrap">'+html.escape(t['detail'])+'</pre>' for t in result['tests'])
(out/'pr67-live.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA PR #67</title><h1>PR #67 · Llegadas RED en producción</h1><p>Candidato <code>'+head+'</code> vs <code>'+base+'</code></p>'+rows)
