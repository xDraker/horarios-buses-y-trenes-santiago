import pathlib,sys,urllib.parse,http.server
root=pathlib.Path(sys.argv[1])
class Replay(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, url):
        path=urllib.parse.urlsplit(url).path
        version, _, file=path.lstrip('/').partition('/')
        if version=='baseline' and file in ('','index.html','app.js'):
            return str(root/'baseline'/(file or 'index.html'))
        return super().translate_path('/'+file)
    def log_message(self,*args): pass
import os
os.chdir(root/'repo')
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Replay)
print(srv.server_port,flush=True)
srv.serve_forever()
