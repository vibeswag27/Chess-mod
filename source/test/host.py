# The app's files served the way GitHub Pages serves them: from /Chess-mod/ on a host of its own.
# Used by app.py and friend.py.   host = Host(); host.start(); host.home -> 'http://127.0.0.1:<port>/Chess-mod/'
import pathlib, json, threading, http.server

SITE = pathlib.Path(__file__).resolve().parent.parent.parent   # the repository root, which is what gets served
BASE = '/Chess-mod/'
answer = {'build': None}    # when set, version.json answers with this build number instead of the file's

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(SITE), **k)
    def log_message(self, *a): pass
    def do_GET(self):
        path = self.path.split('?')[0]
        if not path.startswith(BASE): return self.send_error(404)
        if path == BASE + 'version.json' and answer['build'] is not None:
            body = json.dumps({'build': answer['build']}).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        self.path = self.path[len(BASE) - 1:]
        super().do_GET()

class Host:
    port = 0
    def start(self):
        self.httpd = http.server.ThreadingHTTPServer(('127.0.0.1', self.port), Handler)
        self.port = self.httpd.server_address[1]
        self.home = f'http://127.0.0.1:{self.port}{BASE}'
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        return self
    def stop(self):
        self.httpd.shutdown(); self.httpd.server_close()

def built():
    return json.loads((SITE / 'version.json').read_text())['build']
