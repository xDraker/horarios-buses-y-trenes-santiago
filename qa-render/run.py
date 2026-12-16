import html
import json
import os
import pathlib
import re
import shutil
import subprocess as sp
import sys
import tarfile
import tempfile
from urllib.parse import unquote, urlsplit

MATRIX = json.loads(pathlib.Path(__file__).with_name("matrix.json").read_text())
ROOT = pathlib.Path.cwd()
OUT = ROOT / "qa-report"
OUT.mkdir(exist_ok=True)
PUBLISH = os.getenv("RENDER") == "true"
PHASE = "Render build" if PUBLISH else "local"
GIT = ["git", "-c", "advice.detachedHead=false"]
MAIN_NUM = 0
BROWSER = os.getenv("QA_BROWSER", "1") == "1"
BROWSER_PRS = {0, 60, 65, 67, 69, 70, 73, 74}
DOCS = {
  61: [".github/pull_request_template.md", "docs/proteccion-repositorio.md"],
  62: ["docs/backend-render-health.md"],
  63: ["docs/seguridad-dependencias.md"],
  64: ["docs/data-freshness.md"],
  66: ["README.md", "docs/mantenimiento.md"],
  68: ["docs/observabilidad-predictor.md"],
  71: ["docs/release-v1.0.0.md"],
  73: ["docs/timetable-performance.md"],
  74: ["docs/contador-visitas.md"],
}
ROOT_SHA = next(p["base"] for p in MATRIX if p["n"] == 59)
RENDER_BROWSER = os.getenv("PLAYWRIGHT_BROWSERS_PATH", str(ROOT / ".qa-browsers"))
FIRST = {"App frontend sin navegador", "Regresiones JS"}
results = []

def check(cmd, cwd=ROOT, env=None, seconds=90):
    return sp.run(cmd, cwd=cwd, env=env, text=True, stdout=sp.PIPE,
                  stderr=sp.STDOUT, timeout=seconds, check=False)

def add(row, name, fn):
    try:
        note = fn()
        row["tests"].append({"name": name, "status": "pass", "summary": note or ""})
    except Exception as exc:
        row["tests"].append({"name": name, "status": "fail", "summary": re.sub(r"/tmp/qa-render-[^/ ]+/pr[0-9]+/", "", str(exc))[-1000:]})
    print(row["n"], row["sha"][:8], name, row["tests"][-1]["status"], flush=True)

def cmdtest(cmd, cwd, env=None, seconds=90):
    done = check(cmd, cwd, env, seconds)
    if done.returncode:
        raise RuntimeError(done.stdout[-1000:] or f"exit {done.returncode}")
    summary = re.search(r"Ran (\d+) tests?", done.stdout)
    return (summary.group(1) + " tests") if summary else ""

def report():
    (OUT / "resultados.json").write_text(json.dumps(
        {"environment": PHASE, "scope": "Exact candidate commits; controlled tests, no merge or production change", "results": results},
        indent=2, ensure_ascii=False))
    rows = []
    for r in results:
        detail = ", ".join(t["name"] + ": " + t["status"] for t in r["tests"])
        rows.append("<tr><td>" + str(r["n"] or "Base") + "</td><td><code>" +
                    html.escape(r["sha"][:12]) + "</code></td><td>" + html.escape(detail) + "</td></tr>")
    (OUT / "index.html").write_text('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA Horarios Santiago</title><style>body{font:16px system-ui;margin:2rem}td,th{border-bottom:1px solid #ccd;padding:.45rem;text-align:left}</style><h1>QA aislado de Horarios Santiago</h1><p>' +
        html.escape(PHASE) + ' · No es producción · <a href="resultados.json">Resultados detallados</a></p><table><thead><tr><th>GitHub PR</th><th>Commit</th><th>Pruebas</th></tr></thead><tbody>' +
        "".join(rows) + "</tbody></table></html>")

def extract(sha, cwd):
    temp = cwd / "tree.tar"
    with temp.open("wb") as target:
        sp.run([*GIT, "archive", sha], cwd=ROOT, stdout=target, check=True, timeout=90)
    with tarfile.open(temp) as arch:
        arch.extractall(cwd, filter="data")
    temp.unlink()

def node_tests(cwd, row):
    paths = sorted(p for p in (cwd / "tests").glob("*.test.js") if "browser" not in p.name)
    if not paths:
        raise RuntimeError("No Node fixtures found")
    for path in paths:
        add(row, "JS " + path.name, lambda: cmdtest(["node", str(path)], cwd))

def local_docs(cwd, paths):
    count = 0
    for rel in paths:
        location = cwd / rel
        value = location.read_text()
        if not value.strip():
            raise RuntimeError("Empty file: " + rel)
        for target in re.findall(r"(?<!!)\[[^\]\n]+\]\(([^()\s]+)\)", value):
            url = urlsplit(target)
            if url.scheme or not url.path or url.netloc:
                continue
            if not (location.parent / unquote(url.path)).exists():
                raise RuntimeError("Invalid local link " + rel + " → " + target)
            count += 1
    return str(count) + " local links"

def browser_run(cwd, mode):
    local_test = cwd / "tests" / "qa-browser-smoke.cjs"
    source = (cwd / "tests" / "browser-smoke.test.js").read_text()
    needle = "const page = await browser.newPage();"
    assert needle in source
    source = source.replace(needle, needle + '''
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    if (url.hostname === 'red-transporte-backend.onrender.com') return route.fulfill({
      status: 503, contentType: 'application/json', body: '{"detail":"QA controlled provider"}',
      headers: {'Access-Control-Allow-Origin': '*'}
    });
    return route.abort();
  });''',1)
    local_test.write_text(source)
    env = dict(os.environ, NODE_PATH=str(ROOT / ".qa-node/node_modules"), PLAYWRIGHT_BROWSERS_PATH=RENDER_BROWSER)
    server = sp.Popen([sys.executable, "-m", "http.server", "4173", "--bind", "127.0.0.1"], cwd=cwd,
                      stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    try:
        import time
        from urllib.request import urlopen
        for _ in range(20):
            try:
                with urlopen("http://127.0.0.1:4173/", timeout=2):
                    break
            except OSError:
                time.sleep(.15)
        if mode == "offline":
            cmdtest(["node", str(ROOT / "qa-render/offline.cjs")], cwd, env, 45)
            return "Offline navigation"
        cmdtest(["node", str(local_test)], cwd, env, 80)
        return "Browser regression"
    finally:
        server.terminate()
        server.wait(timeout=5)

def run(pr, parent, old, new, browser_ready):
    n, sha = pr["n"], pr["sha"]
    row = {**pr, "tests": []}
    results.append(row)
    target = parent / f"pr{n}"
    target.mkdir()
    try:
        extract(sha, target)
        if n in {57, 58, 62}:
            add(row, "FastAPI ASGI controlado", lambda: cmdtest([old, "-m", "unittest", "discover", "-s", "backend/tests", "-q"], target))
            add(row, "Arranque Uvicorn y /health", lambda: backend_health(target, old))
        else:
            if n in {0, 59, 60, 65, 67, 69, 70, 72, 73, 74}:
                node_tests(target, row)
            if n in {59, 63}:
                executable = new if n == 63 else old
                add(row, "Contrato HTTP y CORS", lambda: cmdtest([executable, "-m", "unittest", "discover", "-s", "backend/tests", "-q"], target))
            if n in {59, 64, 68}:
                add(row, "Regresiones Python", lambda: cmdtest([old, "-m", "unittest", "discover", "-s", "tools", "-p", "test_*.py", "-q"], target))
            if n == 59:
                add(row, "HTML / CSS / PWA", lambda: cmdtest([old, "-m", "unittest", "discover", "-s", "tools", "-p", "project_assets_test.py", "-q"], target))
            if n == 72:
                add(row, "Importación Excel", lambda: cmdtest([old, "-m", "unittest", "discover", "-s", "tests", "-p", "*_test.py", "-q"], target, dict(os.environ,PYTHONPATH=str(target/"tools"))))
            if n == 63:
                add(row,"Dependencias instaladas",lambda: cmdtest([new,"-m","pip","check"],target))
            if n in BROWSER_PRS:
                if browser_ready:
                    add(row,"Chromium",lambda: browser_run(target,"smoke"))
                    if n in {0, 60, 74}:
                        add(row,"PWA offline",lambda: browser_run(target,"offline"))
                else:
                    row["tests"].append({"name":"Chromium","status":"not_run","summary":"Browser installation unavailable in this build"})
        if n in DOCS:
            add(row,"Documentación",lambda: local_docs(target,DOCS[n]))
        if not row["tests"]:
            raise RuntimeError("No tests configured")
    except Exception as exc:
        row["tests"].append({"name":"Preparación","status":"fail","summary":str(exc)[-1000:]})
    finally:
        shutil.rmtree(target, ignore_errors=True)
        report()

def backend_health(cwd, executable):
    from urllib.request import urlopen
    from urllib.error import URLError
    import time
    server = sp.Popen([executable,"-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","4169"],
                      cwd=cwd, stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    try:
        for _ in range(20):
            try:
                with urlopen("http://127.0.0.1:4169/health",timeout=2) as result:
                    if result.status != 200 or json.load(result).get("status") != "ok":
                        raise RuntimeError("Invalid health response")
                    return "HTTP 200"
            except URLError:
                if server.poll() is not None:
                    raise RuntimeError("Uvicorn exited")
                time.sleep(.25)
        raise RuntimeError("Health did not become ready")
    finally:
        server.terminate()
        server.wait(timeout=5)

def install(env, deps):
    sp.run([sys.executable,"-m","venv",str(env)], check=True, timeout=50)
    exe = str(env / "bin/python")
    sp.run([exe,"-m","pip","install","--disable-pip-version-check","-q",*deps], check=True, timeout=90)
    return exe

def main():
    batch = [{"n": 0, "sha": ROOT_SHA, "base": ROOT_SHA, "name": "Frontend base"}, *MATRIX]
    refs = ["+refs/heads/main:refs/qa/main", *[f'+refs/pull/{p["n"]}/head:refs/qa/p{p["n"]}' for p in MATRIX]]
    sp.run([*GIT, "fetch", "--no-tags", "--depth=2", "https://github.com/xDraker/horarios-buses-y-trenes-santiago.git", *refs],
           cwd=ROOT, check=True, timeout=130)
    for p in batch:
        ref = "refs/qa/main" if not p["n"] else f'refs/qa/p{p["n"]}'
        got = sp.check_output([*GIT,"rev-parse",ref], cwd=ROOT,text=True).strip()
        if got != p["sha"]:
            raise RuntimeError(f'PR {p["n"]} advanced to {got[:8]}; restart with a new pinned matrix')
    browser_ok = False
    if BROWSER:
        try:
            env = dict(os.environ,PLAYWRIGHT_BROWSERS_PATH=RENDER_BROWSER)
            for c in (["npm","install","--prefix",".qa-node","--no-save","--no-package-lock","playwright@1.57.0"],
                      [str(ROOT/".qa-node/node_modules/.bin/playwright"),"install","chromium","--only-shell"]):
                cmdtest(c,ROOT,env,110)
            browser_ok = True
        except Exception as e:
            print("Browser unavailable: " + str(e)[-480:], flush=True)
    with tempfile.TemporaryDirectory(prefix="qa-render-") as tmp:
        parent = pathlib.Path(tmp)
        deps = ["uvicorn==0.34.2","httpx==0.28.1","requests==2.32.5","beautifulsoup4==4.13.5","openpyxl==3.1.5","tinycss2==1.4.0"]
        old = install(parent / "old", [*deps,"fastapi==0.115.12"])
        new = install(parent / "new", [*deps,"fastapi==0.141.1","starlette==1.6.0"])
        for p in batch:
            run(p, parent, old, new, browser_ok)
    report()

if __name__ == "__main__":
    main()
