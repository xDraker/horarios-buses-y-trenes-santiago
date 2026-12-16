import html,json,os,pathlib,subprocess as sp
from urllib.request import urlopen
out=pathlib.Path('qa-report')
out.mkdir(exist_ok=True)
for name in ('index.html','resultados.json','pr60.html','pr60.json','pr60-live.html','pr60-live.json','pr65.html','pr65.json'):
    with urlopen('https://horarios-santiago-qa-1216.onrender.com/'+name,timeout=15) as r:
        (out/name).write_bytes(r.read())
env=dict(os.environ,NODE_PATH=str(pathlib.Path('.qa-node/node_modules').resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path('.qa-browsers').resolve()))
result={'platform':'Render Chromium contra sitio público','merge':'af23b197b65d8756b8feab627a5e83cd9205b8b6','tests':[]}
try:
    sp.run(['npm','install','--prefix','.qa-node','--no-save','--no-package-lock','playwright@1.57.0'],env=env,check=True,timeout=125)
    sp.run(['.qa-node/node_modules/.bin/playwright','install','chromium','--only-shell'],env=env,check=True,timeout=120)
    run=sp.run(['node','qa-render/pr65-live.cjs'],env=env,check=True,stdout=sp.PIPE,text=True,timeout=180)
    result['tests']=json.loads(run.stdout.strip().splitlines()[-1])
except Exception as e:
    result['tests']=[{'test':'Ejecución','status':'fail','detail':str(e)}]
(out/'pr65-live.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows=''.join('<li>'+html.escape(t['test']+': '+t['status']+' · '+t['detail'])+'</li>' for t in result['tests'])
(out/'pr65-live.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PR #65 en producción</title><h1>PR #65 en producción</h1><p>Merge <code>'+result['merge']+'</code></p><ul>'+rows+'</ul>')
