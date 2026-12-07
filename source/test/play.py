# Drives the built page on a phone-sized screen and saves screenshots.
# Usage: python3 test/play.py
import pathlib, json
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'dist' / 'index.html').as_uri()
out = root / 'out'
out.mkdir(exist_ok=True)
errors = []

def sq(name):
    return (ord(name[0]) - 97) + (int(name[1]) - 1) * 8

def tap(page, name):
    page.click(f'.sq[data-sq="{sq(name)}"]')

with sync_playwright() as p:
    try:
        browser = p.chromium.launch()
    except Exception:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.goto(src)
    page.wait_for_timeout(900)
    page.screenshot(path=str(out / '1-setup.png'), full_page=True)

    # setup: cycle a knight, then start
    tap(page, 'b1'); page.wait_for_timeout(150)
    lore1 = page.inner_text('#lore')
    tap(page, 'b1'); page.wait_for_timeout(150)
    tap(page, 'b1'); page.wait_for_timeout(150)   # back to Weaver? (WV -> BU -> none -> WV)
    page.click('#mirror'); page.wait_for_timeout(150)
    page.click('#start'); page.wait_for_timeout(300)
    tap(page, 'e2'); page.wait_for_timeout(200)
    page.screenshot(path=str(out / '2-select.png'))
    tap(page, 'e4'); page.wait_for_timeout(2600)
    turn_after = page.inner_text('#turn')
    page.screenshot(path=str(out / '3-reply.png'))
    worker_ok = page.evaluate('typeof Worker !== "undefined"')

    # a staged position: awake creatures on both sides, a stuck piece, a pawn about to promote
    page.evaluate('''() => {
      const E = Engine, b = Array(64).fill(null); let id = 1;
      const put = (n, c, t, h, home) => { const q = (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8; b[q] = E.mk(id++, c, t, h || null, home === undefined ? -1 : home); };
      put('e1', 0, 'K'); put('g8', 1, 'K');
      put('d4', 0, 'CR'); put('a1', 0, 'SP'); put('a3', 1, 'P'); put('c7', 0, 'P'); put('h2', 0, 'P', 'CR');
      put('f6', 1, 'WV'); put('e5', 0, 'R'); put('b8', 1, 'N', 'BU'); put('f2', 0, 'BM'); put('h7', 1, 'B', 'WR', 61); put('c3', 1, 'P'); put('g5', 0, 'WR');
      window.creatureChess.load({ b, turn: 0, cr: 0, ep: -1, half: 0, full: 20, k: [4, 62], nwv: 1, nid: id });
    }''')
    page.wait_for_timeout(400)
    tap(page, 'd4'); page.wait_for_timeout(200)
    page.screenshot(path=str(out / '4-crawler.png'))
    tap(page, 'e6'); page.wait_for_timeout(350)      # first jump to an empty square
    sprint_note = page.inner_text('#lore')
    page.screenshot(path=str(out / '5-sprint.png'))
    tap(page, 'a8'); page.wait_for_timeout(200)      # not a jump target: cancels
    cancel_note = page.inner_text('#lore')
    tap(page, 'a1'); page.wait_for_timeout(200)      # the Spitter
    page.screenshot(path=str(out / '6-spitter.png'))
    tap(page, 'a3'); page.wait_for_timeout(2800)     # spit; computer replies
    after_spit = page.evaluate('''() => { const s = window.creatureChess.state(); return { a1: s.b[0] && s.b[0].t, a3: s.b[16] && s.b[16].t, turn: s.turn }; }''')
    page.screenshot(path=str(out / '7-after-spit.png'))
    tap(page, 'e5'); page.wait_for_timeout(200)      # rook stuck in the web (if still there)
    stuck_note = page.inner_text('#lore')
    browser.close()

print(json.dumps({'lore1': lore1, 'turn_after': turn_after, 'worker': worker_ok, 'sprint_note': sprint_note,
                  'cancel_note': cancel_note, 'after_spit': after_spit, 'stuck_note': stuck_note}, indent=1))
print('errors:', errors if errors else 'none')
