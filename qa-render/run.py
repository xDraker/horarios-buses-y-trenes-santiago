import pathlib,subprocess as sp,os,json,html,tempfile
from urllib.request import urlopen
out=pathlib.Path('qa-report');out.mkdir(exist_ok=True)
for name in ('index.html','resultados.json','pr60.html','pr60.json','pr60-live.html','pr60-live.json','pr65.html','pr65.json','pr65-live.html','pr65-live.json','metro-navidad.html','metro-navidad.json','metro-navidad-live.html','metro-navidad-live.json'):
    with urlopen('https://horarios-santiago-qa-1216.onrender.com/'+name,timeout=15) as r:
        (out/name).write_bytes(r.read())
base='b7ba6fb3c3a4267599b87f76f35976f22b28d1e1'
head='4b78ef091b1bf8f8c7d51c152fecccbd6b9fce49'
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
        assert files==['.github/workflows/transport-contracts.yml','tests/transport-contracts.test.js','tests/transport_excel_test.py'],files
        return 'Solo difieren las pruebas y el workflow. Los archivos de aplicación y datos del usuario son idénticos.'
    if test('Identidad de aplicación y datos',prepare):
        test('Contratos sintéticos de horarios',lambda:cmd(['node','tests/transport-contracts.test.js'],candidate))
        def excel():
            v=root/'venv'
            cmd(['python3','-m','venv',str(v)])
            python=str(v/'bin/python')
            cmd([python,'-m','pip','install','openpyxl==3.1.5'])
            return cmd([python,'-m','unittest','discover','-s','tests','-p','transport_excel_test.py'],candidate,dict(env,PYTHONPATH=str(candidate/'tools')))
        test('Importación Excel sintética',excel)
        if test('Instalación Playwright',lambda:cmd(['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0'])) and test('Instalación Chromium',lambda:cmd(['.qa-node/node_modules/.bin/playwright','install','chromium','--only-shell'])):
            test('Comparación web main vs PR #72',lambda:cmd(['node','qa-render/pr72.cjs',str(control),str(candidate)]))
(out/'pr72.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows=''.join('<h2>'+html.escape(t['name'])+': '+('aprobada' if t['pass'] else 'fallida')+'</h2><pre style="white-space:pre-wrap">'+html.escape(t['detail'])+'</pre>' for t in result['tests'])
(out/'pr72.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA PR #72</title><h1>PR #72 · Regresión de horarios</h1><p>Candidato <code>'+head+'</code> vs <code>'+base+'</code></p>'+rows)
