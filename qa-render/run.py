import html
import json
import os
import pathlib
import subprocess as sp
from urllib.request import urlopen

out = pathlib.Path("qa-report")
out.mkdir(exist_ok=True)
for name in ("index.html", "resultados.json"):
    try:
        with urlopen("https://horarios-santiago-qa-1216.onrender.com/" + name, timeout=10) as stream:
            (out / name).write_bytes(stream.read())
    except OSError:
        pass
if not (out / "index.html").exists():
    (out / "index.html").write_text('<!doctype html><html lang="es"><meta name="robots" content="noindex"><title>QA Horarios Santiago</title><a href="pr60.html">Resultado PR #60</a></html>')
result = {"platform": "Render build", "base": "b342ccc8fed37bfc42658c17aef2fdd567dcb0c0", "pr": 60,
          "head": "9ac97f8d4a5fb447dc21a1915b0b318042e8a127", "tests": []}
env = dict(os.environ, NODE_PATH=str(pathlib.Path(".qa-node/node_modules").resolve()),
           PLAYWRIGHT_BROWSERS_PATH=str(pathlib.Path(".qa-browsers").resolve()))
def run(name, cmd, seconds=90):
    try:
        r = sp.run(cmd, env=env, text=True, stdout=sp.PIPE, stderr=sp.STDOUT, timeout=seconds, check=False)
        raw = r.stdout[-2400:].replace(os.getcwd()+"/", "")
        ok = r.returncode == 0
    except Exception as e:
        ok, raw = False, str(e)
    result["tests"].append({"test": name, "status": "pass" if ok else "fail", "result": raw})
    print(name, "PASS" if ok else "FAIL", flush=True)
    return ok

for label, cmd in [
    ("Sintaxis service worker", ["node", "--check", "service-worker.js"]),
    ("Lógica de horarios", ["node", "tests/app-logic.test.js"]),
    ("Regresión EFE heredada", ["node", "tests/efe-panels.test.js"]),
    ("Caché PWA (VM)", ["node", "tests/service-worker-cache.test.js"]),
    ("Higiene de fuentes", ["node", "tests/source-hygiene.test.js"]),
]:
    run(label, cmd)
ready = run("Instalación Playwright", ["npm","install","--prefix",".qa-node","--no-save","--no-package-lock","playwright@1.57.0"], 100)
if ready and run("Instalación Chromium", [".qa-node/node_modules/.bin/playwright","install","chromium","--only-shell"],120):
    run("Migración del service worker, PWA offline y HTTP 503/404 en Chromium", ["node","qa-render/pr60.cjs"],75)
else:
    result["tests"].append({"test":"Chromium PWA","status":"not_run","result":"Navegador no disponible"})
(out / "pr60.json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
rows = "".join("<li>" + html.escape(t["test"]) + ": " + html.escape(t["status"]) + "</li>" for t in result["tests"])
(out / "pr60.html").write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA PR 60</title><h1>PR #60 sobre main actual</h1><p>Render aislado · sin merge ni tráfico a RED.</p><ul>'+rows+'</ul><p><a href="pr60.json">Detalle de pruebas</a></p></html>')
