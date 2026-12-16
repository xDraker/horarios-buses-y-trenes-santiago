import json
import pathlib
import os
import subprocess as sp
import html
from urllib.request import urlopen
out=pathlib.Path("qa-report")
out.mkdir(exist_ok=True)
for name in ("index.html","resultados.json","pr60.html","pr60.json","pr60-live.html","pr60-live.json"):
    try:
        with urlopen("https://horarios-santiago-qa-1216.onrender.com/"+name,timeout=10) as r:
            (out/name).write_bytes(r.read())
    except OSError:
        pass
result={"platform":"Render build","pr":65,"base":"4ba477b09fe393e9fb96f6bc16fe7d777b40bb15","head":"043f94f80077b356e88b50c7ad8232ca344886e7","tests":[]}
env=dict(os.environ,NODE_PATH=str(pathlib.Path(".qa-node/node_modules").resolve()),PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path(".qa-browsers").resolve()))
def run(name,cmd,secs=95):
    try:
        r=sp.run(cmd,env=env,text=True,stdout=sp.PIPE,stderr=sp.STDOUT,timeout=secs)
        if name=="Chromium" and r.returncode==0:
            b=json.loads(r.stdout.strip().splitlines()[-1]);result["tests"].extend(b["tests"]);result["rawBytesDeferred"]=b["rawBytesDeferred"]
            return True
        ok=r.returncode==0
        detail=(r.stdout.strip().splitlines() or [""])[-1].replace(os.getcwd()+"/","")
    except Exception as x:
        ok=False;detail=str(x).replace(os.getcwd()+"/","")
    result["tests"].append({"test":name,"status":"pass" if ok else "fail","detail":detail})
    return ok
for label,cmd in [("Sintaxis",["node","--check","app.js"]),("Horarios",["node","tests/app-logic.test.js"]),("Regresión EFE",["node","tests/efe-panels.test.js"]),("Unitarias libros",["node","tests/lazy-workbooks.test.js"]),("PWA",["node","tests/service-worker-cache.test.js"])]:
    run(label,cmd)
if run("Playwright",["npm","install","--prefix",".qa-node","--no-save","--no-package-lock","playwright@1.57.0"],110) and run("Chromium setup",[".qa-node/node_modules/.bin/playwright","install","chromium","--only-shell"],120):
    run("Chromium",["node","qa-render/pr65.cjs"],105)
(out/"pr65.json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows="".join("<li>"+html.escape(t["test"])+": "+html.escape(t["status"])+"</li>" for t in result["tests"])
(out/"pr65.html").write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA PR 65</title><h1>PR #65 · carga diferida de libros</h1><p>Render aislado sobre main · sin merge.</p><ul>'+rows+'</ul><p><a href="pr65.json">Detalle de pruebas</a></p></html>')
