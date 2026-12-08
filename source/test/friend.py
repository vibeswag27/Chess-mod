# Two phones play each other through relays running on this machine, with a third phone watching.
# Usage: npm run build && python3 test/friend.py
import json, pathlib, re, socket, subprocess, sys, traceback
from playwright.sync_api import sync_playwright
from host import Host

SRC = pathlib.Path(__file__).resolve().parent.parent
results = []
def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok or detail == '' else '  <- ' + str(detail)[:300]))

def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close(); return port
ports = [free_port(), free_port()]
relays = subprocess.Popen(['node', str(SRC / 'test' / 'relay.js')] + [str(p) for p in ports], stdout=subprocess.PIPE, text=True)
if 'relays ready' not in relays.stdout.readline(): sys.exit('the local relays did not start')
RELAYS = [f'ws://127.0.0.1:{p}' for p in ports]
host = Host().start()

def sq(n): return (ord(n[0]) - 97) + (int(n[1]) - 1) * 8

class Phone:
    def __init__(self, browser, name, storage=True, seed=None):
        self.name, self.errors, self.outside, self.sockets, self.asked = name, [], [], [], []
        self.ctx = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True,
                                       permissions=['clipboard-read', 'clipboard-write'])
        if not storage:   # a phone that refuses to keep anything, as with cookies blocked
            self.ctx.add_init_script('''for (const k of ['localStorage', 'sessionStorage'])
                Object.defineProperty(window, k, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });''')
        if seed:          # what an earlier version of the app left on this phone, put there once before the app first opens
            self.ctx.add_init_script('''try { if (!localStorage.getItem('cc.seeded')) { localStorage.setItem('cc.seeded', '1'); const kept = %s;
                for (const k in kept) localStorage.setItem(k, JSON.stringify(kept[k])); } } catch (e) {}''' % json.dumps(seed))
        self.ctx.on('request', lambda r: None if r.url.startswith((host.home, 'blob:', 'data:')) else self.outside.append(r.url))
        self.ctx.on('request', lambda r: self.asked.append(r.url) if 'version.json' in r.url else None)   # each look for a newer version
        self.page = self.ctx.new_page()
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('websocket', lambda ws: self.sockets.append(ws.url))
    def open(self, url=None, relays=True):
        self.page.goto(url or host.home); self.page.wait_for_selector('.sq', timeout=5000)
        if relays: self.page.evaluate('(list) => window.creatureChess.relays(list)', RELAYS)   # this machine's relays, not the public ones
    def tap(self, n): self.page.click(f'.sq[data-sq="{sq(n)}"]')
    def text(self, sel): return self.page.inner_text(sel).strip()
    def wait(self, js, ms=6000): self.page.wait_for_function(js, timeout=ms)
    def room(self): return self.page.evaluate('() => window.creatureChess.room()')
    def state(self): return self.page.evaluate('() => window.creatureChess.state()')
    def turn(self, start, ms=8000):
        self.page.wait_for_function('(t) => document.getElementById("turn").textContent.indexOf(t) === 0', arg=start, timeout=ms)
    def my_move(self, ms=8000):
        self.page.wait_for_function('() => /Your move\\.$/.test(document.getElementById("turn").textContent)', timeout=ms)
        self.page.wait_for_timeout(350)   # the piece that just moved is still settling for a moment, as it would be for a person
    def marks(self): return self.page.evaluate('() => document.querySelectorAll(".mark.go, .mark.eat, .mark.spit, .mark.hit").length')
    def dark_at_bottom(self):   # the board is drawn from the dark side
        return self.page.evaluate('''() => { const top = n => document.querySelector('.sq[data-sq="' + n + '"]').getBoundingClientRect().top; return top(60) > top(4); }''')
    def bottom_rows(self):      # the colors of the pieces standing in the two bottom rows: 'w', 'd' or 'mixed'
        return self.page.evaluate('''() => { const b = document.getElementById('board').getBoundingClientRect();
            const low = [...document.querySelectorAll('.pc:not(.gone)')].filter(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2 > b.top + b.height * 0.75; });
            const d = low.filter(e => e.classList.contains('d')).length; return low.length !== 16 ? 'count ' + low.length : (d === 16 ? 'd' : (d === 0 ? 'w' : 'mixed')); }''')
    def over(self, ms=8000):
        self.page.wait_for_function('() => { const h = document.querySelector(".over h2"); return !!h && h.offsetParent !== null; }', timeout=ms)
        return self.text('.over h2')

# A game as the first version of the app kept it: its second player is not around, and it is the pale side's move.
OLD_REC = {'v': 1, 'code': 'K7M2QX', 'n': 1, 'pale': 'dddddddd01', 'dark': 'eeeeeeee02', 'hosts': [{'3': 'NE', '6': 'BU', '12': 'CR'}, {'52': 'CR'}],
           'ready': [True, True], 'sv': [1, 1], 'moves': [[12, 28, 1, -1, None], [52, 36, 1, -1, None]], 'end': None}
# A game just started by a phone still on the first version: nobody has joined yet.
FIRST_VERSION_NEW_GAME = {'v': 1, 'code': 'YYYY33', 'n': 1, 'pale': 'pppppppp01', 'dark': None, 'hosts': [{'6': 'BU', '12': 'CR'}, {}],
                          'ready': [False, False], 'sv': [1, 0], 'moves': [], 'end': None}
HERE = '() => document.getElementById("line-text").textContent.indexOf("is here") >= 0'
JOINED = '() => { const r = window.creatureChess.room(); return !!r && !!r.dark; }'

def play(game, everyone):
    for i, (p, f, t) in enumerate(game):
        try:
            p.my_move(); p.tap(f); p.tap(t)
            for q in everyone: q.wait(f'() => window.creatureChess.room().moves.length >= {i + 1}', 8000)
        except Exception as e:
            seen = [(q.name, q.text('#turn'), q.text('#lore')[:60], len(q.room()['moves'])) for q in everyone]
            raise Exception(f'move {i + 1} ({p.name} {f}-{t}) did not go through: {seen}') from e

with sync_playwright() as pw:
    try: browser = pw.chromium.launch()
    except Exception: browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    A, B, C = Phone(browser, 'A', storage=False), Phone(browser, 'B'), Phone(browser, 'C')
    D = F = None
    try:
        # ---- the start screen, and starting a game ----
        A.open()
        check('the app opens on a start screen with both ways to play', A.page.is_visible('#go-cpu') and A.page.is_visible('#go-friend') and not A.page.is_visible('#start'))
        A.page.click('#go-friend')
        check('Play a friend offers to start a game or join one', A.page.is_visible('#new-room') and A.page.is_visible('#join-code') and not A.page.is_visible('#go-cpu'))
        A.page.click('#new-room')
        A.wait('() => /^[A-Z2-9]{6}$/.test(document.getElementById("room-code").textContent.trim())', 10000)
        code = A.text('#room-code')
        check('starting a game shows a 6-character code', bool(re.match(r'^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$', code)), code)
        A.wait('() => document.getElementById("light").classList.contains("on")', 10000)
        check('the starter is told nobody has joined yet', 'Waiting for your friend' in A.text('#line-text'), A.text('#line-text'))
        check('the starter has the pale army, at the bottom', A.room()['dark'] is None and not A.dark_at_bottom() and A.bottom_rows() == 'w', A.bottom_rows())
        A.page.click('#invite'); A.page.wait_for_timeout(400)
        link = A.page.evaluate('() => navigator.clipboard.readText()')
        check('Send invite copies a link that carries the code', link == host.home + '#g-' + code, link)
        check('and says that it did', 'copied' in A.text('#lore').lower(), A.text('#lore'))

        # ---- joining by typing the code ----
        B.open(); B.page.click('#go-friend')
        B.page.fill('#join-code', 'abc'); B.page.click('#join'); B.page.wait_for_timeout(250)
        check('a code that is too short is refused, with what a code looks like', '6' in B.text('#lore') and B.page.is_visible('#join-code') and B.room() is None, B.text('#lore'))
        B.page.fill('#join-code', code[:3].lower() + '-' + code[3:].lower() + ' '); B.page.click('#join')
        B.wait(JOINED, 10000); A.wait(JOINED, 10000)
        check('typing the code in lower case with a dash joins the game', B.room()['code'] == code and B.room() == A.room(), B.room())
        check('the joiner sees the board from the dark side, own pieces at the bottom', B.dark_at_bottom() and B.bottom_rows() == 'd', B.bottom_rows())
        A.wait(HERE); B.wait(HERE)
        check('each is told the other is here', True)
        check('the invite button goes away once the friend is in, and the code stays', not A.page.is_visible('#invite') and not B.page.is_visible('#invite') and B.text('#room-code') == code)
        check('both start with every creature on', len(A.room()['hosts'][0]) == 10 and len(A.room()['hosts'][1]) == 10, A.room()['hosts'])
        check('a new game is under the new rules: the Burster in the e-pawn, the Crawler in the g-knight', A.room().get('v') == 2 and A.room().get('rules') == 2
              and [A.room()['hosts'][0].get(k) for k in ('12', '6')] == ['BU', 'CR'] and [A.room()['hosts'][1].get(k) for k in ('52', '62')] == ['BU', 'CR'] and A.state().get('rv') == 2, A.room())
        check('both are asked to choose their creatures', A.text('#turn') == 'Choose your creatures' and B.text('#turn') == 'Choose your creatures', A.text('#turn'))
        check('with no talk of old rules', 'old rules' not in A.text('#lore') and 'old rules' not in B.text('#lore') and not A.page.is_visible('#old-rules'), [A.text('#lore'), B.text('#lore')])

        # ---- choosing creatures: each sees the other's picks as they are made ----
        A.tap('b1')   # the knight on b1 holds the Weaver; one tap changes it to the Crawler, which leaves the other knight
        B.wait('() => window.creatureChess.room().hosts[0]["1"] === "CR"')
        check('a pick shows up on the friend\'s phone', A.room()['hosts'][0].get('1') == 'CR' and '6' not in A.room()['hosts'][0], A.room()['hosts'][0])
        check('and the phone says what was put there', 'Crawler' in A.text('#lore') and 'sleeps in this knight' in A.text('#lore'), A.text('#lore'))
        was = A.room(); A.tap('e7'); A.page.wait_for_timeout(300)
        check('tapping the friend\'s pieces changes nothing, and says why', A.room() == was and 'friend' in A.text('#lore').lower(), A.text('#lore'))
        B.tap('g8')   # the dark knight on g8 holds the Crawler; one tap takes it out
        A.wait('() => !("62" in window.creatureChess.room().hosts[1])')
        check('and the other way round', '62' not in B.room()['hosts'][1])
        A.page.click('#ready')
        B.wait('() => window.creatureChess.room().ready[0] === true && document.getElementById("lore").textContent.indexOf("friend is ready") >= 0')
        check('Ready shows on the friend\'s phone', True)
        A.tap('g1'); A.page.wait_for_timeout(300)
        check('changing a pick takes back your Ready', A.room()['ready'][0] is False and A.room()['hosts'][0].get('6') == 'WV', A.room()['ready'])
        A.page.click('#ready'); B.page.click('#ready')
        A.turn('Your move.'); B.turn('Your friend')
        check('when both are ready the game starts and the pale army moves first', not A.page.is_visible('#ready') and A.page.is_visible('#resign'))

        # ---- moves cross between the phones ----
        A.tap('e2'); A.tap('e4')
        B.wait('() => { const s = window.creatureChess.state(); return !!s.b[28] && s.turn === 1; }'); B.my_move()
        check('a move shows up on the friend\'s board, still drawn from the dark side', B.dark_at_bottom())
        B.tap('d2'); B.page.wait_for_timeout(200)
        check('the friend\'s pieces can be read about but not moved', B.marks() == 0 and 'Parasite' in B.text('#lore'), B.text('#lore'))
        B.tap('e7'); B.tap('e5')
        A.wait('() => { const s = window.creatureChess.state(); return !!s.b[36] && s.turn === 0; }'); A.turn('Your move.')
        check('the reply comes back', True)
        B.page.wait_for_timeout(350); B.tap('d7'); B.page.wait_for_timeout(200)
        check('your own pieces show no moves while it is your friend\'s turn, but can be read about', B.marks() == 0 and 'Parasite' in B.text('#lore') and B.room()['moves'] == A.room()['moves'], B.text('#lore'))

        # ---- closing the app and coming back ----
        B.page.reload(); B.page.wait_for_selector('.sq', timeout=5000)
        B.wait('() => { const r = window.creatureChess.room(); return !!r && r.moves.length === 2; }', 10000); B.turn('Your friend')
        check('after a reload the phone is back in the same game, in the same seat', B.dark_at_bottom() and bool(B.state()['b'][28]) and bool(B.state()['b'][36]))
        A.wait(HERE)
        B.page.click('#menu'); B.page.wait_for_timeout(200)
        check('Menu leaves the table without ending the game', B.page.is_visible('#go-friend') and 'ack to' in B.text('#go-friend'), B.text('#go-friend') if B.page.is_visible('#go-friend') else '')
        A.wait('() => document.getElementById("line-text").textContent.indexOf("away") >= 0')
        check('the friend is told you are away', True)
        A.tap('g1'); A.tap('f3')   # played while the friend is not at the table
        A.wait('() => window.creatureChess.room().moves.length === 3')
        B.page.click('#go-friend')
        B.wait('() => { const r = window.creatureChess.room(); return !!r && r.moves.length === 3; }', 10000); B.turn('Your move.')
        check('a move made while you were away is on the board when you come back', bool(B.state()['b'][21]) and B.dark_at_bottom())

        # ---- resigning, and playing again ----
        check('there is no leaving a game that is still going', not A.page.is_visible('#leave'))
        A.page.click('#resign'); A.page.wait_for_timeout(200)
        check('Resign has to be tapped twice', 'again' in A.text('#resign').lower() and A.room()['end'] is None, A.text('#resign'))
        A.page.click('#resign')
        ends = [A.over(), B.over()]
        check('both phones show how it ended', ends == ['You resigned. Your friend wins.', 'Your friend resigned. You win.'], ends)
        check('with no leftover advice about moving under it', A.text('#lore') == '' and B.text('#lore') == '', [A.text('#lore'), B.text('#lore')])
        B.page.click('#rematch')
        A.wait('() => window.creatureChess.room().n === 2'); B.wait('() => window.creatureChess.room().n === 2')
        A.turn('Choose your creatures'); A.page.wait_for_timeout(500)   # the pieces glide back to their squares
        check('Rematch starts a second game with the seats swapped', A.room()['pale'] == was['dark'] or A.room()['dark'] == was['pale'], A.room())
        check('the one who had the pale army now sees the board from the dark side', A.dark_at_bottom() and A.bottom_rows() == 'd' and not B.dark_at_bottom() and B.bottom_rows() == 'w', [A.bottom_rows(), B.bottom_rows()])
        check('each keeps their own army on their new side', A.room()['hosts'][1].get('57') == 'CR' and A.room()['hosts'][1].get('62') == 'WV' and '6' not in A.room()['hosts'][0], A.room()['hosts'])
        check('the banner is gone and nobody is ready yet', not A.page.is_visible('.over') and A.room()['ready'] == [False, False])

        # ---- a third phone opens the invite link ----
        C.open(); C.page.goto('about:blank'); C.page.goto(link); C.page.wait_for_selector('.sq', timeout=5000)
        C.wait('() => { const r = window.creatureChess.room(); return !!r && r.n === 2; }', 10000)
        check('a third phone that opens the invite link is told it is watching', 'watching' in C.text('#line-text').lower() and not C.page.is_visible('#ready') and not C.page.is_visible('#resign'), C.text('#line-text'))
        check('and what to do if one of the seats is really its own', 'same way you joined' in C.text('#lore'), C.text('#lore'))
        C.tap('e2'); C.page.wait_for_timeout(300)
        check('and it cannot change anything', C.room() == A.room() == B.room())
        check('but it can read about the pieces, as this game plays them', 'Burster' in C.text('#lore') and 'lives in this pawn' in C.text('#lore'), C.text('#lore'))

        # ---- game 2: a king is mated away from home, and its Lich rises on every phone ----
        A.page.click('#ready'); B.page.click('#ready')
        B.turn('Your move.'); A.turn('Your friend'); C.turn('The pale army')
        play([(B, 'f2', 'f3'), (A, 'e7', 'e5'), (B, 'e1', 'f2'), (A, 'h7', 'h5'), (B, 'f2', 'g3'), (A, 'h5', 'h4'), (B, 'g3', 'g4'), (A, 'd7', 'd5')], (A, B, C))
        B.wait('() => document.getElementById("lore").textContent.indexOf("your Lich has a life left") >= 0', 5000)
        check('the mated side is told its Lich has a life left', B.text('#turn') == 'Checkmate.', B.text('#turn'))
        risen = '() => { const s = window.creatureChess.state(), r = window.creatureChess.room(); return r.moves.length === 9 && !!s.b[4] && s.b[4].h === "LX" && !s.b[30] && s.turn === 1; }'
        for p in (A, B, C): p.wait(risen, 10000)
        A.turn('Your move.')
        check('the Lich rises on all three phones and the game goes on', A.room() == B.room() == C.room() and A.room()['moves'][8] == [30, 4, 9, -1, None], A.room()['moves'][-1])
        check('the watching phone follows along in plain words', C.text('#turn').startswith('The dark army'), C.text('#turn'))
        B.page.click('#resign'); B.page.wait_for_timeout(150); B.page.click('#resign')
        ends = [B.over(), A.over(), C.over()]
        check('a watcher is told who resigned', ends == ['You resigned. Your friend wins.', 'Your friend resigned. You win.', 'The pale army resigned. The dark army wins.'], ends)
        check('a watcher is not offered a rematch', not C.page.is_visible('#rematch') and A.page.is_visible('#rematch'))

        # ---- game 3: checkmate ----
        A.page.click('#rematch')
        for p in (A, B, C): p.wait('() => window.creatureChess.room().n === 3')
        A.turn('Choose your creatures'); A.page.click('#ready'); B.page.click('#ready')
        play([(A, 'f2', 'f3'), (B, 'e7', 'e5'), (A, 'g2', 'g4'), (B, 'd8', 'h4')], (A, B, C))
        ends = [A.over(), B.over(), C.over()]
        check('checkmate ends the game on every phone', ends == ['Checkmate. Your friend wins.', 'Checkmate. You win.', 'Checkmate. The dark army wins.'], ends)
        check('the three phones hold the same record', A.room() == B.room() == C.room() and len(A.room()['moves']) == 4)

        # ---- leaving a finished game, and a second invite link opened in a phone that is already in the app ----
        A.page.click('#leave'); A.page.wait_for_timeout(300)
        check('Leave game goes back to starting or joining', A.page.is_visible('#new-room') and A.room() is None and '#g-' not in A.page.url, A.page.url)
        A.page.click('#new-room')
        A.wait('() => /^[A-Z2-9]{6}$/.test(document.getElementById("room-code").textContent.trim()) && !!window.creatureChess.room()', 10000)
        code2 = A.text('#room-code')
        check('a new game gets a new code', code2 != code and A.room()['code'] == code2 and A.room()['n'] == 1, code2)
        C.page.goto(host.home + '#g-' + code2)   # same page, only the part after # changes
        C.wait(f'() => {{ const r = window.creatureChess.room(); return !!r && r.code === "{code2}" && !!r.dark; }}', 10000)
        A.wait(JOINED, 10000)
        check('opening another invite link in the open app joins that game as its second player', C.room() == A.room() and C.dark_at_bottom() and C.page.is_visible('#ready'), C.room())
        check('the phone that was watching the old game no longer is', 'watching' not in C.text('#line-text').lower(), C.text('#line-text'))

        # ---- the usual way round: the starter sends the invite, closes the app, and the friend joins later ----
        B.page.click('#leave'); B.page.wait_for_timeout(200); B.page.click('#new-room')
        B.wait('() => /^[A-Z2-9]{6}$/.test(document.getElementById("room-code").textContent.trim()) && document.getElementById("light").classList.contains("on")', 10000)
        code3 = B.text('#room-code'); B.page.wait_for_timeout(1200)   # long enough for the record to be on the relays
        B.page.goto('about:blank')                                    # the starter's app is closed
        A.page.click('#leave'); A.page.wait_for_timeout(200)
        A.page.fill('#join-code', code3); A.page.click('#join')
        A.wait(f'() => {{ const r = window.creatureChess.room(); return !!r && r.code === "{code3}" && !!r.dark; }}', 10000)
        A.wait('() => document.getElementById("line-text").textContent.indexOf("away") >= 0', 8000)
        check('a friend can join while the starter\'s app is closed, and is told the starter is away', A.dark_at_bottom() and A.page.is_visible('#ready'))
        A.page.click('#ready')
        B.page.goto(host.home); B.page.wait_for_selector('.sq', timeout=5000)
        B.wait(f'() => {{ const r = window.creatureChess.room(); return !!r && r.code === "{code3}" && !!r.dark && r.ready[1] === true; }}', 10000)
        check('when the starter opens the app again it is back at that game, with the friend in it and ready', not B.dark_at_bottom() and 'friend is ready' in B.text('#lore'), B.text('#lore'))
        B.wait(HERE); A.wait(HERE)
        check('and each sees the other is here again', True)

        # ---- a phone that still holds what the first version of the app kept: a game in progress and its usual army ----
        D = Phone(browser, 'D', seed={'cc.pid': 'dddddddd01', 'cc.at': 'friend', 'cc.relays': RELAYS, 'cc.army': {'12': 'CR', '6': 'BU', '3': 'NE'}, 'cc.room': {'code': 'K7M2QX', 'rec': OLD_REC}})
        D.open(relays=False)
        D.wait('() => { const r = window.creatureChess.room(); return !!r && r.moves.length === 2; }', 10000); D.turn('Your move.')
        st = D.state()
        check('a game kept by the first version opens as it was left, under the old rules', D.room() == OLD_REC and st.get('rv') == 1 and [st['b'][q]['h'] for q in (28, 6, 3)] == ['CR', 'BU', 'NE'], [D.room(), st.get('rv')])
        check('the creature guide says this game is played by the old rules', D.page.is_visible('#old-rules'))
        D.tap('e4'); D.page.wait_for_timeout(200)
        check('its pieces are described the way that game plays them', 'Crawler' in D.text('#lore') and 'sleeps in this pawn' in D.text('#lore'), D.text('#lore'))
        D.tap('g1'); D.tap('f3')
        D.wait('() => window.creatureChess.room().moves.length === 3')
        check('a move in it is written the old way, so a friend still on the first version can read it', D.room().get('v') == 1 and 'rules' not in D.room() and D.room()['moves'][2] == [6, 21, 0, -1, None], D.room())
        D.page.click('#resign'); D.page.wait_for_timeout(150); D.page.click('#resign'); D.over()
        D.page.click('#rematch'); D.wait('() => window.creatureChess.room().n === 2'); D.turn('Choose your creatures'); D.page.wait_for_timeout(500)
        check('the rematch is a new game under the new rules, with the same squares special', D.room().get('v') == 2 and D.room().get('rules') == 2 and D.state().get('rv') == 2
              and D.room()['hosts'] == [{'12': 'BU'}, {'52': 'BU', '59': 'NE', '62': 'CR'}], D.room())
        check('and the note about the old rules is gone', not D.page.is_visible('#old-rules'))
        D.page.click('#leave'); D.page.wait_for_timeout(300); D.page.click('#new-room')
        D.wait('() => { const r = window.creatureChess.room(); return !!r && r.n === 1 && r.code !== "K7M2QX"; }', 10000)
        check('the army kept from before comes along, renamed for the new rules', D.room()['hosts'][0] == {'3': 'NE', '6': 'CR', '12': 'BU'} and D.room().get('rules') == 2, D.room()['hosts'])

        # ---- a game started by a version of the app newer than this one ----
        subprocess.run(['node', str(SRC / 'test' / 'publish.js'), RELAYS[0], 'creaturechess/1/ZZZZ22/rec', json.dumps({'v': 3, 'code': 'ZZZZ22'})], check=True, timeout=20)
        F = Phone(browser, 'F')
        F.open(); F.page.click('#go-friend'); F.page.wait_for_timeout(3000)   # past the look for a newer version that every opening makes
        before = len(F.asked)
        F.page.fill('#join-code', 'ZZZZ22'); F.page.click('#join')
        F.wait('() => document.getElementById("lore").textContent.indexOf("newer version") >= 0', 10000)
        check('a game from a newer version is not opened, and the phone says what to do', F.room() is None and 'open it again' in F.text('#lore'), F.text('#lore'))
        F.page.wait_for_timeout(600)
        check('and it looks for that newer version straight away', len(F.asked) > before, [before, len(F.asked)])

        # ---- a friend whose app has not updated starts a game: this phone joins it under the old rules ----
        subprocess.run(['node', str(SRC / 'test' / 'publish.js'), RELAYS[0], 'creaturechess/1/YYYY33/rec', json.dumps(FIRST_VERSION_NEW_GAME)], check=True, timeout=20)
        F.page.click('#leave'); F.page.wait_for_timeout(300)
        F.page.fill('#join-code', 'YYYY33'); F.page.click('#join')
        F.wait(JOINED, 10000); F.turn('Choose your creatures')
        r = F.room()
        check('a game started on a phone that has not updated is joined under the old rules, written the old way',
              r.get('v') == 1 and 'rules' not in r and r['hosts'][0] == {'6': 'BU', '12': 'CR'} and F.state().get('rv') == 1 and F.dark_at_bottom(), r)
        check('this phone brings its usual army, in the names that game uses',
              r['hosts'][1] == {'52': 'CR', '51': 'PA', '58': 'WR', '56': 'SP', '63': 'GA', '57': 'WV', '62': 'BU', '61': 'BA', '59': 'BM', '60': 'LI'}, r['hosts'][1])
        check('and is told why the pieces are not the new ones', 'old rules' in F.text('#lore') and 'not updated' in F.text('#lore') and 'Ready' in F.text('#lore') and F.page.is_visible('#old-rules'), F.text('#lore'))
    except Exception as e:
        here = [fr for fr in traceback.extract_tb(e.__traceback__) if fr.filename == __file__]
        check('the test ran to the end', False, f'line {here[0].lineno}: {here[0].line}  ({str(e).splitlines()[0]})')
    for p in [x for x in (A, B, C, D, F) if x]:
        check(f'phone {p.name}: no errors', not p.errors, p.errors[:3])
        check(f'phone {p.name}: talked only to this machine', not p.outside and all(u.startswith('ws://127.0.0.1:') for u in p.sockets), (p.outside + p.sockets)[:3])
        check(f'phone {p.name}: two connections each time it sat down at a game, no flurry of reconnecting', len(p.sockets) <= 12, len(p.sockets))
    check('the phones did use the relays', len(A.sockets) >= 2 and len(B.sockets) >= 2, [len(A.sockets), len(B.sockets)])
    browser.close()

host.stop(); relays.terminate()
print(f'{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
