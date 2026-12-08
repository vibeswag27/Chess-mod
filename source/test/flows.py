# Checks the screen flows that the first run did not reach: promotion, checkmate, play again, take back.
import pathlib, json, sys
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'dist' / 'index.html').as_uri()
errors, res = [], {}
def sq(n): return (ord(n[0]) - 97) + (int(n[1]) - 1) * 8
def tap(page, n): page.click(f'.sq[data-sq="{sq(n)}"]')
LOAD = '''(rows) => { const E = Engine, b = Array(64).fill(null); let id = 1, k = [0, 0], nwv = 0;
  for (const [n, c, t, h] of rows) { const q = (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8; b[q] = E.mk(id++, c, t, h || null, -1); if (t === 'K') k[c] = q; if (t === 'WV') nwv++; }
  window.creatureChess.load({ b, turn: 0, cr: 0, ep: -1, half: 0, full: 30, k, nwv, nid: id }); }'''
with sync_playwright() as p:
    try: browser = p.chromium.launch()
    except Exception: browser = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    page = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True).new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_TUNNEL' not in m.text else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(src); page.wait_for_timeout(600)
    page.locator('.frame').screenshot(path=str(root / 'out' / '8-setup-board.png'))
    # promotion
    page.evaluate(LOAD, [['e1', 0, 'K'], ['h5', 1, 'K'], ['c7', 0, 'P'], ['a2', 1, 'P']])
    page.wait_for_timeout(300); tap(page, 'c7'); tap(page, 'c8'); page.wait_for_timeout(200)
    res['promo_shown'] = page.is_visible('.promo')
    page.click('.pick[aria-label="Promote to rook"]'); page.wait_for_timeout(2500)
    res['promoted_to'] = page.evaluate('() => { const s = window.creatureChess.state(); return s.b[58] && s.b[58].t; }')
    res['turn_after_promo'] = page.inner_text('#turn')
    # take back
    page.click('#undo'); page.wait_for_timeout(300)
    res['after_take_back'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[50] && s.b[50].t, s.b[58], s.turn]; }')
    # the Crawler eats on both jumps
    page.evaluate(LOAD, [['e1', 0, 'K'], ['a8', 1, 'K'], ['d4', 0, 'CR'], ['e6', 1, 'P'], ['g7', 1, 'P']])
    page.wait_for_timeout(300); tap(page, 'd4'); tap(page, 'e6'); page.wait_for_timeout(350)
    res['second_jump_mark_on_g7'] = page.evaluate('() => document.querySelectorAll(".mark")[(7 - 6) * 8 + 6].className')
    page.locator('.frame').screenshot(path=str(root / 'out' / '9-double.png'))
    tap(page, 'g7'); page.wait_for_timeout(400)
    res['after_double'] = page.evaluate('() => { const s = window.creatureChess.state(); return { dark_left: s.b.filter(p => p && p.c === 1).map(p => p.t), crawler_on_g7: !!(s.b[54] && s.b[54].t === "CR") }; }')
    page.wait_for_function('() => window.creatureChess.state().turn === 0', timeout=15000)
    # a rook strikes a stone Gargoyle twice; a Parasite turns a queen; a pawn becomes a Crawler
    page.evaluate(LOAD, [['e1', 0, 'K'], ['h8', 1, 'K'], ['a1', 0, 'R'], ['a7', 1, 'R', 'GA'], ['e4', 0, 'P', 'PA'], ['d5', 1, 'Q'], ['g7', 0, 'P']])
    page.wait_for_timeout(300); tap(page, 'a1'); page.wait_for_timeout(150)
    res['stone_mark'] = page.evaluate('() => document.querySelectorAll(".mark")[(7 - 6) * 8 + 0].className')
    tap(page, 'a7'); page.wait_for_timeout(400)
    res['after_strike'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[0] && s.b[0].t, s.b[48] && s.b[48].t]; }')
    res['strike_note'] = page.inner_text('#lore')
    page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
    page.wait_for_timeout(400)
    page.evaluate(LOAD, [['e1', 0, 'K'], ['h8', 1, 'K'], ['e4', 0, 'P', 'PA'], ['d5', 1, 'Q'], ['g7', 0, 'P']])
    page.wait_for_timeout(300); tap(page, 'e4'); tap(page, 'd5'); page.wait_for_timeout(400)
    res['after_parasite'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[28], s.b[35] && (s.b[35].t + s.b[35].c)]; }')
    page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
    page.wait_for_timeout(400)
    page.evaluate(LOAD, [['e1', 0, 'K'], ['a5', 1, 'K'], ['g7', 0, 'P']])
    page.wait_for_timeout(300); tap(page, 'g7'); tap(page, 'g8'); page.wait_for_timeout(250)
    res['promo_choices'] = page.evaluate('() => Array.from(document.querySelectorAll(".pick")).map(b => b.getAttribute("aria-label"))')
    page.locator('.frame').screenshot(path=str(root / 'out' / '10-promo.png'))
    page.click('.pick[aria-label="Promote to Crawler"]'); page.wait_for_timeout(400)
    res['promoted_crawler'] = page.evaluate('() => { const s = window.creatureChess.state(); return s.b[62] && s.b[62].t; }')
    page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
    page.wait_for_timeout(400)
    # a Banshee's scream and a Necromancer's raising
    page.evaluate(LOAD, [['h3', 0, 'K'], ['h8', 1, 'K'], ['d4', 0, 'BA'], ['b3', 1, 'P'], ['a7', 1, 'P']])
    page.wait_for_timeout(300); tap(page, 'd4'); tap(page, 'b2'); page.wait_for_timeout(400)
    res['after_scream'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[9] && s.b[9].t, s.b[17], s.b[25] && s.b[25].t]; }')
    res['scream_note'] = page.inner_text('#lore')
    page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
    page.wait_for_timeout(400)
    page.evaluate('''() => { const E = Engine, b = Array(64).fill(null);
      b[4] = E.mk(1, 0, 'K', null, 4); b[63] = E.mk(2, 1, 'K', null, 60); b[27] = E.mk(3, 0, 'Q', 'NE', 3); b[51] = E.mk(4, 1, 'P', null, 51); b[48] = E.mk(5, 1, 'P', null, 48);
      window.creatureChess.load({ b, turn: 0, cr: 0, ep: -1, half: 0, full: 30, k: [4, 63], nwv: 0, ncr: 0, pc: true, gy: [0, 9], nid: 6 }); }''')
    page.wait_for_timeout(300); tap(page, 'd4'); tap(page, 'd7'); page.wait_for_timeout(400)
    res['after_raise'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[51] && s.b[51].t, s.b[0] && (s.b[0].t + s.b[0].c), s.gy]; }')
    res['raise_note'] = page.inner_text('#lore')
    page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
    page.wait_for_timeout(400)
    # mating a sleeping Lich: it rises, the game goes on, and take back returns to before the mate
    page.evaluate(LOAD, [['a1', 0, 'K'], ['h8', 1, 'K', 'LI'], ['g8', 1, 'R'], ['g7', 1, 'P'], ['h7', 1, 'P'], ['e5', 0, 'N'], ['b2', 0, 'P']])
    page.wait_for_timeout(300); tap(page, 'e5'); tap(page, 'f7'); page.wait_for_timeout(700)
    res['lich_pause'] = [page.inner_text('#turn'), page.inner_text('#lore'), page.is_visible('.over')]
    page.wait_for_function('() => { const s = window.creatureChess.state(); return s.turn === 0 && !!s.b[60]; }', timeout=15000)
    page.wait_for_timeout(500)
    res['after_lich'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[60] && (s.b[60].t + s.b[60].h), s.b[63], s.turn]; }')
    res['lich_note'] = page.inner_text('#lore')
    page.locator('.frame').screenshot(path=str(root / 'out' / '11-lich.png'))
    page.click('#undo'); page.wait_for_timeout(300)
    res['lich_take_back'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.b[36] && s.b[36].t, s.b[63] && (s.b[63].t + s.b[63].h), s.turn]; }')
    # checkmate and play again
    page.evaluate(LOAD, [['g1', 0, 'K'], ['g8', 1, 'K'], ['f7', 1, 'P'], ['g7', 1, 'P'], ['h7', 1, 'P'], ['d1', 0, 'R']])
    page.wait_for_timeout(300); tap(page, 'd1'); tap(page, 'd8'); page.wait_for_timeout(900)
    res['over_text'] = page.inner_text('.over h2') if page.is_visible('.over') else None
    page.click('#again'); page.wait_for_timeout(300)
    res['after_again'] = [page.inner_text('#turn'), page.is_visible('.over'), page.evaluate('() => window.creatureChess.state().b.filter(Boolean).length')]
    # a short game against each level: the computer must answer every time
    for lvl in ['easy', 'hard']:
        page.click('#newgame'); page.wait_for_timeout(200)
        page.click(f'[data-level="{lvl}"]'); page.click('#start'); page.wait_for_timeout(200)
        for a, b in [('e2', 'e4'), ('g1', 'f3'), ('f1', 'c4')]:
            tap(page, a); tap(page, b)
            page.wait_for_function('() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0', timeout=15000)
            page.wait_for_timeout(350)
        res[lvl + '_plies'] = page.evaluate('() => (window.creatureChess.state().full - 1) * 2')

    # ---- the second rule set: positions that carry rv 2 ----
    quiet = '() => window.creatureChess.state().turn === 0 && document.getElementById("turn").textContent.indexOf("thinking") < 0'
    LOAD2 = LOAD.replace('nid: id })', 'nid: id, rv: 2 })')
    page.evaluate(LOAD, [['a1', 0, 'K'], ['h8', 1, 'K'], ['d1', 0, 'Q', 'NE'], ['d5', 1, 'R'], ['a7', 1, 'P']]); page.wait_for_timeout(300)
    res['guide_note_old_rules'] = page.is_visible('#old-rules')
    page.evaluate(LOAD2, [['a1', 0, 'K'], ['h8', 1, 'K'], ['d1', 0, 'Q', 'NE'], ['d5', 1, 'R'], ['a7', 1, 'P']]); page.wait_for_timeout(300)
    res['guide_note_new_rules'] = page.is_visible('#old-rules')
    tap(page, 'd1'); page.wait_for_timeout(150); res['r2_sleeping_necromancer'] = page.inner_text('#lore')
    tap(page, 'd5'); page.wait_for_timeout(400)
    res['r2_necromancer'] = page.evaluate('() => { const s = window.creatureChess.state(); return [s.rv, s.b[35] && s.b[35].t, s.b[3] && (s.b[3].t + s.b[3].c + (s.b[3].h || ""))]; }')
    res['r2_necromancer_note'] = page.inner_text('#lore')
    page.wait_for_function(quiet, timeout=15000); page.wait_for_timeout(400)
    page.evaluate(LOAD2, [['a1', 0, 'K'], ['h8', 1, 'K'], ['d1', 0, 'BM'], ['d5', 1, 'P'], ['a7', 1, 'P']]); page.wait_for_timeout(300)
    tap(page, 'd1'); page.wait_for_timeout(150); res['r2_broodmother'] = page.inner_text('#lore')
    tap(page, 'd5'); page.wait_for_timeout(400)
    res['r2_brood'] = page.evaluate('() => { const s = window.creatureChess.state(); return s.b[3] && (s.b[3].t + s.b[3].c + (s.b[3].h || "")); }')
    res['r2_brood_note'] = page.inner_text('#lore')
    page.wait_for_function(quiet, timeout=15000); page.wait_for_timeout(400)
    tap(page, 'd1'); page.wait_for_timeout(150); res['r2_burster_pawn'] = page.inner_text('#lore')

    # ---- the page reopened with what the first version of it had saved: a game in progress, no rules number anywhere ----
    snap = page.evaluate('''() => { const E = Engine, hosts = { 12: 'CR', 6: 'BU', 3: 'NE', 52: 'CR' };
      let s0 = E.start(hosts, 1), s1 = E.legalMoves(s0).find(m => m.f === 12 && m.t === 28).ns, s2 = E.legalMoves(s1).find(m => m.f === 52 && m.t === 36).ns;
      const bare = s => { const c = JSON.parse(JSON.stringify(s)); delete c.rv; return c; };
      return { mode: 'play', hosts, level: 'normal', hist: [bare(s0), bare(s1), bare(s2)] }; }''')
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True)
    ctx2.add_init_script('window.claude = { hot: { data: %s } };' % json.dumps(snap))
    p2 = ctx2.new_page()
    p2.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_TUNNEL' not in m.text else None)
    p2.on('pageerror', lambda e: errors.append(str(e)))
    p2.goto(src); p2.wait_for_timeout(700)
    res['first_version_snapshot'] = p2.evaluate('() => { const s = window.creatureChess.state(), h = q => s.b[q] && s.b[q].h; return [s.rv, h(28), h(6), s.turn, document.getElementById("turn").textContent]; }') + [p2.is_visible('#old-rules')]
    p2.click('#newgame'); p2.wait_for_timeout(300)
    res['first_version_snapshot_next_game'] = p2.evaluate('() => { const s = window.creatureChess.state(), h = q => s.b[q] && s.b[q].h; return [s.rv, h(12), h(6), h(3), h(52)]; }') + [p2.is_visible('#old-rules')]
    browser.close()
print(json.dumps(res, indent=1)); print('errors:', errors if errors else 'none')
# What the second rule set must show. (The earlier entries are read by eye and compared with the last run.)
must = {
    'guide_note_old_rules': True, 'guide_note_new_rules': False,
    'r2_necromancer': [2, 'NE', 'R0'], 'r2_brood': 'P0BU',
    'first_version_snapshot': [1, 'CR', 'BU', 0, 'Your move.', True],
    'first_version_snapshot_next_game': [2, 'BU', 'CR', 'NE', 'BU', False],
}
said = {
    'r2_sleeping_necromancer': ['Necromancer', 'every piece she captures rises on her side'],
    'r2_necromancer_note': ['Necromancer wakes', 'raises the rook she captured', 'on your side now'],
    'r2_broodmother': ['Burster pawn'], 'r2_brood_note': ['leaves a Burster pawn behind'], 'r2_burster_pawn': ['Burster', 'lives in this pawn'],
}
wrong = [k for k in must if res.get(k) != must[k]] + [k for k in said if not all(w in (res.get(k) or '') for w in said[k])]
for k in wrong: print('FAIL ', k, '->', res.get(k))
sys.exit(1 if wrong or errors else 0)
