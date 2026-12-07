# Checks the home-screen app the way the host serves it: from a sub-folder, with nothing outside to lean on.
# Usage: npm run build && python3 test/app.py
import pathlib, json, struct, sys, threading, http.server, urllib.request
from playwright.sync_api import sync_playwright

SITE = pathlib.Path(__file__).resolve().parent.parent.parent   # the repository root, which is what gets served
BASE = '/Chess-mod/'                                            # GitHub Pages serves a project from /<repository>/
answer = {'build': None}    # when set, version.json answers with this build number instead of the file's
results = []

def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok or detail == '' else '  <- ' + str(detail)))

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
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
    def stop(self):
        self.httpd.shutdown(); self.httpd.server_close()

def sq(n): return (ord(n[0]) - 97) + (int(n[1]) - 1) * 8
def tap(page, n): page.click(f'.sq[data-sq="{sq(n)}"]')
def board(page): return page.evaluate('() => [document.querySelectorAll(".sq").length, document.querySelectorAll(".pc:not(.gone)").length]')
def wake(page): page.evaluate('() => document.dispatchEvent(new Event("visibilitychange"))')   # what coming back to the app fires
def attempt(name, fn):
    try: fn()
    except Exception as e: check(name, False, str(e).splitlines()[0])

host = Host(); host.start()
origin = f'http://127.0.0.1:{host.port}'
home = origin + BASE

def get(rel):
    with urllib.request.urlopen(home + rel, timeout=5) as r: return r.read()

# ---- the files themselves ----
def files():
    html = get('index.html').decode()
    built = json.loads(get('version.json'))['build']
    check('index.html carries the same build number as version.json', isinstance(built, int) and str(built) in html, built)
    check('index.html names no outside host', 'googleapis' not in html and 'gstatic' not in html and 'cdnjs' not in html)
    man = json.loads(get('manifest.webmanifest'))
    check('manifest: opens standalone from its own folder', man.get('display') == 'standalone' and man.get('start_url') == './' and man.get('scope') == './', man)
    check('manifest: named, dark theme', man.get('name') == 'Creature Chess' and man.get('theme_color') == '#12101a' and man.get('background_color') == '#12101a', man)
    sizes = {}
    for icon in man.get('icons', []):
        png = get(icon['src'])
        w, h = struct.unpack('>II', png[16:24]) if png[:8] == b'\x89PNG\r\n\x1a\n' else (0, 0)
        sizes[icon.get('sizes')] = (w == h and f'{w}x{h}' == icon.get('sizes') and icon.get('type') == 'image/png')
    check('manifest: three icons (180, 192, 512), each a real PNG of that size', sizes == {'180x180': True, '192x192': True, '512x512': True}, sizes)
    check('page links the home-screen icon and the manifest', 'rel="apple-touch-icon" href="icon-180.png"' in html and 'rel="manifest" href="manifest.webmanifest"' in html)
    check('page asks to run as an app on iPhone', 'name="apple-mobile-web-app-capable" content="yes"' in html and 'viewport-fit=cover' in html)
attempt('the app files are there', files)

errors, requests, loads = [], [], []
with sync_playwright() as p:
    try: browser = p.chromium.launch()
    except Exception: browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True)
    ctx.on('request', lambda r: requests.append(r.url))
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('framenavigated', lambda f: loads.append(f.url) if f == page.main_frame else None)

    # ---- (a) first load: everything comes from the app's own folder ----
    def first_load():
        page.goto(home); page.wait_for_selector('.sq', timeout=5000)
        page.evaluate('() => Promise.all([document.fonts.load(\'700 1em "Grenze Gotisch"\'), document.fonts.load(\'400 1em "Alegreya Sans"\')])')
        page.wait_for_timeout(800)
        outside = [u for u in requests if not (u.startswith(home) or u.startswith('blob:') or u.startswith('data:'))]
        check('first load asks nothing of any other host', not outside, outside[:3])
        check('the board is on the screen', board(page) == [64, 32], board(page))
        fonts = page.evaluate('() => [document.fonts.check(\'700 1em "Grenze Gotisch"\'), document.fonts.check(\'400 1em "Alegreya Sans"\'), [...document.fonts].filter(f => f.status === "loaded").length]')
        check('both typefaces load from the app\'s own files', fonts[0] and fonts[1] and fonts[2] >= 2, fonts)
    attempt('first load', first_load)

    # ---- (b) with the host gone, the app still opens and plays ----
    def offline():
        page.wait_for_function('() => !!navigator.serviceWorker.controller', timeout=5000)
        page.wait_for_function('() => caches.match("index.html").then(r => !!r)', timeout=5000)
        host.stop()
        page.reload(); page.wait_for_selector('.sq', timeout=5000); page.wait_for_timeout(500)
        check('offline: the app opens with its board', board(page) == [64, 32], board(page))
        check('offline: the typefaces are still there', page.evaluate('() => document.fonts.load(\'700 1em "Grenze Gotisch"\').then(l => l.length > 0)'))
        page.click('#start'); tap(page, 'e2'); tap(page, 'e4')
        page.wait_for_function('() => window.creatureChess.state().full === 2 && window.creatureChess.state().turn === 0', timeout=15000)
        check('offline: the computer answers a move', True)
    attempt('offline', offline)
    try: host.stop()
    except Exception: pass
    host.start()

    # ---- (c) a newer build on the host: the open app reloads onto it, once, and never in the middle of a game ----
    def update():
        built = json.loads((SITE / 'version.json').read_text())['build']
        page.goto(home); page.wait_for_selector('.sq', timeout=5000)
        loads.clear()
        answer['build'] = built + 100
        wake(page)
        page.wait_for_url(f'**/Chess-mod/?v={built + 100}', timeout=5000); page.wait_for_selector('.sq', timeout=5000)
        check('a newer build reloads the app onto it', True)
        page.wait_for_timeout(3500)   # the page's own check runs 2.5 s after it opens
        check('and reloads only once for that build', len(loads) == 1 and board(page) == [64, 32], loads)
        page.click('#start'); tap(page, 'e2'); tap(page, 'e4')
        page.wait_for_function('() => window.creatureChess.state().full === 2 && window.creatureChess.state().turn === 0', timeout=15000)
        answer['build'] = built + 200
        wake(page); page.wait_for_timeout(1500)
        check('a game in progress is not interrupted', f'v={built + 100}' in page.url and page.evaluate('() => window.creatureChess.state().full') == 2, page.url)
        page.click('#newgame'); wake(page)
        page.wait_for_url(f'**/Chess-mod/?v={built + 200}', timeout=5000)
        check('the update lands once the game is put away', True)
    attempt('update', update)
    browser.close()

host.stop()
check('no errors on the page', not errors, errors[:3])
print(f'{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
