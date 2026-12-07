# Creature Chess Home-Screen App With Two-Phone Play: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve Creature Chess from the `Chess-mod` repository as a home-screen web app, and let two phones play each other through a game code.

**Architecture:** One codebase in `source/` builds two targets: the single-file Claude page (`dist/index.html`, play-the-computer only) and the app (files at the repository root, served by GitHub Pages from the `gh-pages` branch). A two-phone game is one small record (seats, each side's creatures, the move list); the position is always rebuilt by replaying it through the existing rules engine. Records travel whole, retained, over MQTT on several public relays at once, behind a `Net` object that can be swapped later.

**Tech Stack:** Plain JavaScript (no framework), existing `engine.js` rules, `mqtt` 5.x browser bundle shipped with the app, `aedes` as the local relay in tests, Node test scripts, Playwright (Python) for screen flows, `@fontsource` font files.

**Spec:** `source/docs/superpowers/specs/2026-12-07-two-phone-app-design.md`

## Global Constraints

- No rule changes. `node test/test.js` stays at 145 passed, 0 failed.
- The app makes no outside requests on load: fonts, the MQTT client and icons ship with it. The only outside connections are the relays, and only in Play a friend.
- Relay list, in order: `wss://broker.emqx.io:8084/mqtt`, `wss://test.mosquitto.org:8081/mqtt`, `wss://broker.hivemq.com:8884/mqtt`, `wss://mqtt.eclipseprojects.io:443/mqtt`. Topic prefix `creaturechess/1/`.
- Game codes: 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`.
- Everything received from a relay is untrusted: parse defensively, validate by replay, ignore if invalid, never use as markup.
- The Claude page target must keep working with no relays and no start screen (it opens on computer setup as today).
- Copy rules: sentence case, plain verbs, "your" / "their" for the two armies, "friend" for the other player.
- Commits end with the session's attribution lines. Work on `gh-pages`; `main` keeps only the README.

## Review Focus

1. A phone comes back from the background with a dead connection mid-game: it must reconnect and catch up without a tap. (Task 3 net test "relay restarts"; Task 4 two-phone test "phone B reloads mid-game".)
2. Both players change their setup at the same moment: neither pick is lost. (Task 2 `merge keeps both sides' newer setup`.)
3. A stale record of an older game is still retained on a relay when a rematch starts: the newer game wins everywhere. (Task 2 `merge prefers the higher game number`; Task 3 `late joiner gets the retained record`.)
4. Junk on the public topic (not JSON, wrong code, illegal move, enormous payload): ignored, game unaffected. (Task 2 `valid rejects…` cases; Task 3 `garbage is ignored`.)
5. A code typed as `k7m-2qx ` or pasted with the whole invite link: accepted. A wrong-length code: refused with a message that says what a code looks like. (Task 2 `cleanCode`; Task 4 two-phone test joins by typed lowercase code.)
6. Storage unavailable (private browsing): the game still plays for the session. (Task 4: storage helpers never throw; two-phone test runs one context with storage blocked.)

---

### Task 1: Project layout, two build targets, app shell, first deploy

**Files:**
- Create: `source/package.json`, `source/build-app.js`, `source/src/js/00-core.js`, `10-board.js`, `20-computer.js`, `90-main.js` (split of today's `src/app.js`, same behavior), `source/test/app.py`, `source/test/icon.js`, `README.md` (rewrite)
- Modify: `source/build.js`, `source/src/index.template.html`, `source/test/flows.py`, `source/test/play.py` (paths only)
- Delete: `source/src/app.js`
- Output (repo root): `index.html`, `manifest.webmanifest`, `sw.js`, `version.json`, `icon-180.png`, `icon-192.png`, `icon-512.png`, `fonts/*`, `.nojekyll`

**Interfaces:**
- Produces: `build.js` concatenates `src/js/*.js` in name order inside one `(function(){'use strict'; … })();`. Template markers `<!--APP-->…<!--/APP-->` and `<!--PAGE-->…<!--/PAGE-->` are kept for their own target and removed for the other. `var TARGET = 'page' | 'app'` is defined before the concatenated files.
- Produces (`00-core.js`): `store.get(key, fallback)`, `store.set(key, value)` (JSON, never throw); `me` (the color this device plays, `0` in computer mode).
- Produces (`10-board.js`): `Board.build()`, `Board.orient(flip:boolean)`, `Board.draw(state)`, `Board.paint(view)`, `Board.effects(log, moverColor)`; all "your/their" wording keyed on `me`.
- Produces: `build-app.js` writes the app files to the repo root with a new `build` number in `index.html` and `version.json`.

- [ ] Step 1: Move files, split `app.js` into the four files with no behavior change, update `build.js`; run `node build.js && node test/test.js && python3 test/flows.py && python3 test/play.py`. Expected: 145 passed; flows print `errors: none`.
- [ ] Step 2: Write `test/app.py` (failing): serves the repo root on a local port and asserts (a) loading makes no request to any other host, (b) after one load, a reload with the network off still shows the board, (c) raising `build` in `version.json` makes the open page reload onto `?v=<build>`, (d) `manifest.webmanifest` parses and names three icons that exist.
- [ ] Step 3: Write `build-app.js` (same recipe as Monkey Jones: meta tags, local `@font-face`, manifest with `display: "standalone"`, theme `#12101a`, network-first `sw.js`, version check that never interrupts a game in progress, `viewport-fit=cover` with safe-area padding) and `test/icon.js` (renders the icon from the piece art at 512, 192, 180). Run `npm run build && python3 test/app.py`. Expected: all four checks pass.
- [ ] Step 4: Commit, push `gh-pages`, enable Pages on that branch, confirm the live URL returns the page. Tell the owner the link and how to add it to the home screen.

### Task 2: The game record (pure logic)

**Files:**
- Create: `source/src/record.js`, `source/test/record.test.js`

**Interfaces:**
- Consumes: `Engine.start(hosts)`, `Engine.legalMoves(state)`, `Engine.inCheck`, `Engine.key`, `Engine.bare`, `Engine.HOST_OF`.
- Produces (global `Record`, also `module.exports`):
  - `ALPHABET`, `code(rnd?) -> string`, `cleanCode(text) -> string|null` (uppercases, drops everything outside the alphabet, also accepts a pasted invite link; `null` unless 6 characters remain)
  - `create(code, pid) -> rec` with `{v:1, code, n:1, pale:pid, dark:null, hosts:[{},{}], ready:[false,false], sv:[0,0], moves:[], end:null}`
  - `seat(rec, pid) -> 0|1|-1`, `claim(rec, pid) -> rec`
  - `setHosts(rec, seat, hosts) -> rec`, `setReady(rec, seat, on) -> rec` (each bumps `sv[seat]`; changing hosts clears that side's ready)
  - `started(rec) -> boolean` (both seats taken and both ready)
  - `replay(rec) -> {ok:false} | {ok:true, state, states, legal, over}` where `over` is `null` or `{type:'mate'|'stalemate'|'fifty'|'repeat'|'bare'|'resign', winner:0|1|null}`
  - `addMove(rec, move) -> rec|null`, `resign(rec, seat) -> rec`, `rematch(rec) -> rec` (`n+1`, seats swapped, each player keeps their own army mirrored to the other side, nobody ready)
  - `valid(rec) -> boolean`, `same(a, b) -> boolean`, `merge(mine, theirs) -> rec`

- [ ] Step 1: Write `record.test.js` (failing) with these cases: code shape; `cleanCode('k7m-2qx ')`, of an invite link, of `'ABC'` (null); create/claim/seat; a third player cannot claim; setHosts validates (wrong piece type, two of one creature, opponent's squares rejected); ready and `started`; `addMove` accepts a legal move and rejects an illegal one and any move before `started`; replay of a short game reaches checkmate with the right winner; resign; rematch swaps seats and mirrors armies; `valid` rejects not-an-object, wrong version, bad code, moves that do not replay, a move list over 600 long; `merge keeps both sides' newer setup`; `merge prefers the longer move list`; `merge is the same whichever phone runs it` (merge(a,b) same as merge(b,a) for forked lists); `merge prefers the higher game number`; `merge ignores an invalid record`; `merge settles two claims on the dark seat by smaller id`.
- [ ] Step 2: Run `node test/record.test.js`. Expected: fails (module missing).
- [ ] Step 3: Implement `record.js`.
- [ ] Step 4: Run `node test/record.test.js && node test/test.js`. Expected: all pass.
- [ ] Step 5: Commit.

### Task 3: The link between phones

**Files:**
- Create: `source/src/net.js`, `source/test/net.test.js`, `source/test/relay.js` (starts a local `aedes` relay with a WebSocket listener on a given port; used by this test and Task 4)

**Interfaces:**
- Consumes: an MQTT library object with `connect(url, options)` (the `mqtt` package in tests, `window.mqtt` in the app).
- Produces (global `Net`, also `module.exports`): `Net.create({mqtt, relays, prefix?, heartbeatMs?, awayMs?}) -> net` with
  - `net.join(code, pid, {onRecord(obj), onFriend(isHere:boolean), onStatus({up:number, total:number})})`
  - `net.send(rec)` (publishes retained, QoS 1, to every relay that is up; remembered and re-sent on every reconnect)
  - `net.leave()` (says goodbye, closes everything)
  - Presence: heartbeat every `heartbeatMs` (default 15000) on `<prefix><code>/here/<pid>`, a "gone" last-will, friend counted as here if heard within `awayMs` (default 40000).

- [ ] Step 1: Write `net.test.js` (failing), two local relays: `a record sent by one phone reaches the other`; `late joiner gets the retained record`; `works with one of two relays down`; `relay restarts: both phones reconnect and the newest record arrives`; `friend presence goes true on join and false after leave`; `garbage is ignored` (publish `not json`, a 200 KB payload, and JSON that is not a record: `onRecord` is not called for the first two and the app-side merge ignores the third); `leave stops all timers` (process exits by itself).
- [ ] Step 2: Run `node test/net.test.js`. Expected: fails (module missing).
- [ ] Step 3: Implement `net.js` and `relay.js`.
- [ ] Step 4: Run `node test/net.test.js`. Expected: all pass and the process exits.
- [ ] Step 5: Commit.

### Task 4: Play a friend screens

**Files:**
- Create: `source/src/js/30-friend.js`, `source/test/friend.py`
- Modify: `source/src/index.template.html` (start screen, friend lobby, room controls, connection light; all inside `<!--APP-->` blocks), `source/src/js/90-main.js` (start screen and routing, `#g-CODE` invite links), `source/src/js/20-computer.js` (save and restore the game on the phone), `source/build.js` and `source/build-app.js` (include `record.js`, `net.js`, the `mqtt` bundle in the app target only)

**Interfaces:**
- Consumes: `Record.*`, `Net.create`, `Board.*`, `store.*`.
- Produces: test hooks on `window.creatureChess`: `relays(list)` (override the relay list before joining), `room()` (the current record), existing `state()` and `load()`.
- Storage keys: `cc.pid`, `cc.room` (`{code, rec}`), `cc.army` (your last picks, as pale-side squares), `cc.cpu` (computer game).

- [ ] Step 1: Write `test/friend.py` (failing): local relay + local static server + two phone-sized browser contexts A and B. A taps Play a friend, Start a game; read the code; B joins by typing it in lowercase with a dash. Both pick one creature and tap Ready. A (pale) plays e2-e4; B's board shows it from the dark side (B's own pieces at the bottom) and B replies e7-e5; A sees it. B reloads the page and is back in the game. A resigns; both show the result; B taps Rematch; A now plays dark. A third context opening the code is told it is watching. One context runs with storage blocked. Console errors on any page fail the test.
- [ ] Step 2: Run `python3 test/friend.py`. Expected: fails at "Play a friend".
- [ ] Step 3: Implement the screens and wiring.
- [ ] Step 4: Run `npm run build && node test/test.js && node test/record.test.js && node test/net.test.js && python3 test/flows.py && python3 test/play.py && python3 test/app.py && python3 test/friend.py`. Expected: all pass.
- [ ] Step 5: Commit.

### Task 5: Publish and hand over

- [ ] Step 1: `npm run build`, run the whole Step 4 command of Task 4 once more on the final files, commit, push `gh-pages`.
- [ ] Step 2: Confirm the live site serves the new build number.
- [ ] Step 3: Republish the Claude page from `dist/index.html` so both copies carry the same rules.
- [ ] Step 4: Tell the owner: the link, how to start and join a game, the calls made, and that the first real-relay test is on his phones (and what to send back if the connection light stays red).
