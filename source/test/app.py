# Checks the home-screen app the way the host serves it: from a sub-folder, with nothing outside to lean on.
# Usage: npm run build && python3 test/app.py
import json, struct, sys, urllib.request
from playwright.sync_api import sync_playwright
from host import Host, answer, built

results = []
def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok or detail == '' else '  <- ' + str(detail)))

def sq(n): return (ord(n[0]) - 97) + (int(n[1]) - 1) * 8
def tap(page, n): page.click(f'.sq[data-sq="{sq(n)}"]')
def board(page): return page.evaluate('() => [document.querySelectorAll(".sq").length, document.querySelectorAll(".pc:not(.gone)").length]')
def wake(page): page.evaluate('() => document.dispatchEvent(new Event("visibilitychange"))')   # what coming back to the app fires
def attempt(name, fn):
    try: fn()
    except Exception as e: check(name, False, str(e).splitlines()[0])

host = Host().start()
home = host.home

def get(rel):
    with urllib.request.urlopen(home + rel, timeout=5) as r: return r.read()

# ---- the files themselves ----
def files():
    html = get('index.html').decode()
    built = json.loads(get('version.json'))['build']
    check('index.html carries the same build number as version.json', isinstance(built, int) and str(built) in html, built)
    check('index.html names no outside web page', 'http://' not in html and 'https://' not in html)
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
    page.on('domcontentloaded', lambda: loads.append(page.url))   # real page loads only, not changes to the address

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
        check('offline: it opens on the start screen', page.is_visible('#go-cpu') and page.is_visible('#go-friend') and not page.is_visible('#start'))
        page.click('#go-cpu'); page.click('#start'); tap(page, 'e2'); tap(page, 'e4')
        page.wait_for_function('() => window.creatureChess.state().full === 2 && window.creatureChess.state().turn === 0', timeout=15000)
        check('offline: the computer answers a move', True)
    attempt('offline', offline)
    try: host.stop()
    except Exception: pass
    host.start()

    # ---- (c) a newer build on the host: the open app moves onto it by itself, once, and the game in progress comes back ----
    def update():
        now = built()
        page.goto(home); page.wait_for_selector('.sq', timeout=5000); page.wait_for_timeout(400)
        game = '() => { const s = window.creatureChess.state(); return [s.full, !!s.b[28] && s.b[28].t, document.getElementById("turn").textContent]; }'
        check('opening the app again returns to the game that was going on', page.evaluate(game) == [2, 'P', 'Your move.'], page.evaluate(game))
        loads.clear()
        answer['build'] = now + 100
        wake(page)
        page.wait_for_url(f'**/Chess-mod/?v={now + 100}', timeout=5000); page.wait_for_selector('.sq', timeout=5000); page.wait_for_timeout(400)
        check('a newer build reloads the app onto it', True)
        check('and the game is still on the board afterwards', page.evaluate(game) == [2, 'P', 'Your move.'], page.evaluate(game))
        page.wait_for_timeout(3500)   # the page's own check runs 2.5 s after it opens
        check('and it reloads only once for that build', len(loads) == 1 and board(page) == [64, 32], loads)
        tap(page, 'd2'); page.wait_for_timeout(150)
        answer['build'] = now + 200
        wake(page); page.wait_for_timeout(1500)
        check('no reload while a piece is in your hand', f'v={now + 100}' in page.url and page.evaluate('() => document.querySelectorAll(".mark.go").length') == 2, page.url)
        tap(page, 'a5'); page.wait_for_timeout(150); wake(page)
        page.wait_for_url(f'**/Chess-mod/?v={now + 200}', timeout=5000)
        check('the update lands once the piece is put down', True)
        page.wait_for_selector('.sq', timeout=5000); page.wait_for_timeout(300)
        page.click('#menu'); page.wait_for_timeout(200)
        check('Menu goes back to the start screen, where the game can be picked up again', page.is_visible('#go-cpu') and 'ontinue' in page.inner_text('#go-cpu'), page.inner_text('#go-cpu') if page.is_visible('#go-cpu') else 'no start screen')
    attempt('update', update)
    browser.close()

host.stop()
check('no errors on the page', not errors, errors[:3])
print(f'{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
