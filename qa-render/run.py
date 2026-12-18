import pathlib,subprocess as sp,os,json,html,hashlib
from urllib.request import urlopen
out=pathlib.Path('qa-report')
out.mkdir(exist_ok=True)
for name in ('index.html','resultados.json','pr60.html','pr60.json','pr60-live.html','pr60-live.json','pr65.html','pr65.json','pr65-live.html','pr65-live.json'):
    with urlopen('https://horarios-santiago-qa-1216.onrender.com/'+name,timeout=12) as r:
        (out/name).write_bytes(r.read())
result={'head':'1749cceaf0a011345840ef23484f797a2aadf3d8','base':'617582a8b96561644800ba5f0c85774f5f7b3b8e','tests':[]}
env=dict(os.environ,NODE_PATH=str(pathlib.Path('.qa-node/node_modules').resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path('.qa-browsers').resolve()),TZ='America/Santiago')
def run(name,cmd,env=env):
    try:
        r=sp.run(cmd,env=env,text=True,stdout=sp.PIPE,stderr=sp.STDOUT,timeout=180)
        ok=r.returncode==0; detail=r.stdout.strip()[-3300:]
    except Exception as e:
        ok=False; detail=str(e)
    result['tests'].append({'name':name,'pass':ok,'detail':detail})
    return ok
def blob(b):
    return hashlib.sha1(('blob '+str(len(b))+'\0').encode()+b).hexdigest()
try:
    with urlopen('https://raw.githubusercontent.com/xDraker/horarios-buses-y-trenes-santiago/617582a8b96561644800ba5f0c85774f5f7b3b8e/app.js',timeout=20) as r:
        control=r.read()
    assert blob(control)=='ead1575d9e78e6229491fd3cc893649fd39cfb46'
    assert blob(pathlib.Path('app.js').read_bytes())=='e6ffbbac29c16f1ee7b2b925477a95fda01aaa22'
    baseline=pathlib.Path('qa-render/baseline.js').resolve()
    baseline.write_bytes(control)
    for t in ('app-logic','efe-panels','lazy-workbooks','source-hygiene','service-worker-cache'):
        run(t,['node','tests/'+t+'.test.js'])
    if run('Playwright',['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0']) and run('Chromium',['.qa-node/node_modules/.bin/playwright','install','chromium','--only-shell']):
        run('GTFS completo: candidato vs main',['node','tests/metro-christmas.test.js'],dict(env,CHRISTMAS_REAL_FEED='1',CHRISTMAS_BASE_APP=str(baseline)))
        run('Fixture reproducible de CI',['node','tests/metro-christmas.test.js'])
except Exception as e:
    result['tests'].append({'name':'Preparación','pass':False,'detail':str(e)})
(out/'metro-navidad.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows=''.join('<h2>'+html.escape(t['name'])+': '+('aprobada' if t['pass'] else 'fallida')+'</h2><pre style="white-space:pre-wrap">'+html.escape(t['detail'])+'</pre>' for t in result['tests'])
(out/'metro-navidad.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA Metro Navidad</title><h1>Metro Navidad 2026 · Render</h1><p>Candidato <code>'+result['head']+'</code> vs <code>'+result['base']+'</code></p>'+rows)
