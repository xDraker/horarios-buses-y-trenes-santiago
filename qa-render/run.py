import json
import pathlib
import os
import subprocess as sp
import html
from urllib.request import urlopen

out=pathlib.Path("qa-report"); out.mkdir(exist_ok=True)
for name in ("index.html","resultados.json","pr60.html","pr60.json"):
    try:
        with urlopen("https://horarios-santiago-qa-1216.onrender.com/"+name,timeout=10) as r:
            (out/name).write_bytes(r.read())
    except OSError:
        pass
base="https://horariosbustrenmetrostgo.runs-on.dev"
commit="4ba477b09fe393e9fb96f6bc16fe7d777b40bb15"
results=[]
def command(name,args,t):
    e=dict(os.environ,NODE_PATH=str(pathlib.Path(".qa-node/node_modules").resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path(".qa-browsers").resolve()))
    try:
        p=sp.run(args,env=e,text=True,stdout=sp.PIPE,stderr=sp.STDOUT,timeout=t)
        status="pass" if p.returncode==0 else "fail"
        tail=p.stdout.strip().splitlines()[-1:] if p.stdout.strip() else []
        result=" ".join(tail).replace(os.getcwd()+"/","")
    except Exception as exc:
        result=str(exc).replace(os.getcwd()+"/","");status="fail"
    results.append({"name":name,"status":status,"detail":result})
    return status=="pass"
try:
    with urlopen(base+"/service-worker.js",timeout=22) as r:
        actual=r.read()
    expected=pathlib.Path("service-worker.js").read_bytes()
    assert actual==expected, "El service worker en Pages no coincide con el candidato aprobado"
    results.append({"name":"Huella worker publicado","status":"pass","detail":"Coincide con el worker verificado del PR 60."})
except Exception as exc:
    results.append({"name":"Huella worker publicado","status":"fail","detail":str(exc)})
if command("Preparación Playwright",["npm","install","--prefix",".qa-node","--no-save","--no-package-lock","playwright@1.57.0"],110) and command("Preparación Chromium",[".qa-node/node_modules/.bin/playwright","install","chromium","--only-shell"],120):
    command("Chrome contra el sitio publicado",["node","qa-render/pr60-live.cjs"],100)
state={"platform":"Render build", "target":base,"commit":commit,"tests":results}
(out/"pr60-live.json").write_text(json.dumps(state,ensure_ascii=False,indent=2))
lines="".join("<li>"+html.escape(x["name"])+": "+html.escape(x["status"])+"</li>" for x in results)
(out/"pr60-live.html").write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA PR 60 publicado</title><h1>Verificación en producción del PR #60</h1><p>GitHub Pages · '+commit+'</p><ul>'+lines+'</ul><a href="pr60-live.json">Detalle</a></html>')
