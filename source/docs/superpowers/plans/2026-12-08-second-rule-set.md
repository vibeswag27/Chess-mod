# The second rule set: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New games play by rules 2 (Crawler in a knight, Burster in a pawn, Broodmother leaves Burster pawns, Necromancer turns what she captures) while every game already going keeps rules 1 to its end.

**Architecture:** The position carries a rules number `rv` (missing = 1) and the engine branches on it in four places. A two-phone record under rules 1 keeps its first form byte for byte; under later rules it is written as `v: 2` with a `rules` field, which the first version refuses. The screens ask the game on the table for its rules and never assume one.

**Tech Stack:** Plain JavaScript (no framework), Node for unit tests, Python Playwright for screen tests, local MQTT relays (aedes) for two-phone tests.

**Spec:** `docs/superpowers/specs/2026-12-08-second-rule-set-design.md`

All paths are under `source/`. Run commands from `source/`.

## Global Constraints

- Rules-1 behaviour does not change: no expectation in `test/test.js` or `test/record.test.js` is edited. Only how a rules-1 game is asked for may change there (`R.create(code, pid, 1)`, `E.hostOf(1)`).
- A rules-1 record serialises exactly as the first version wrote it: `{ v: 1, code, n, pale, dark, hosts, ready, sv, moves, end }`, same key order, no extra key.
- A later record is `{ v: 2, rules, code, n, pale, dark, hosts, ready, sv, moves, end }` with `rules` a whole number from 2 to `E.RULES`.
- `E.start(hosts, rv)` with no `rv` means rules 1. Screen code and `record.js` always pass the rules of the game they are building.
- Words on screen are plain: the player never sees a rules number, "v2" or "version of the rules".
- The first version is commit `897d097` (deployed build 1796661711).
- Commit messages end with the two attribution lines the session requires.

## Review Focus

1. A later-form record reaching the first version: refused outright, never half-read. (Task 2, tests against `record.js` and `engine.js` taken from `897d097`.)
2. Things kept on the phone by the first version, with no rules number anywhere: `cc.room`, `cc.cpu`, `cc.army`, and the Claude page's snapshot. (Task 3.)
3. Two copies of an unstarted game under different rules, merged in both orders, with picks changed on each side. (Task 2.)
4. A Necromancer's capture when the victim does not simply die: Burster, sleeping Wraith with its home free, taken, or equal to the square she left, stone, a pawn when she leaves the far row. (Task 1.)
5. A Burster pawn at the edges of pawn rules: en passant, promotion by capture and by walking, taken over by a Parasite, met by a Crawler on its first or second jump, and seen through by `attacked()`. (Task 1.)

---

### Task 1: The rules engine knows rules 2

**Files:**
- Modify: `src/engine.js`
- Create: `test/rules2.test.js`
- Modify: `test/test.js` (sections 4 and 5 run under both rule sets; `E.HOST_OF` becomes `E.hostOf(st.rv)`)
- Modify: `package.json` (`test` runs `node test/rules2.test.js` after `node test/test.js`)

**Interfaces:**
- Produces:
  - `E.RULES` = `2` (the newest rule set).
  - `E.hostOf(rv)` -> creature code -> piece type. Rules 1 as today; rules 2 has `CR: 'N'`, `BU: 'P'`, the rest the same.
  - `E.rehost(hosts, from, to)` -> a new square->creature object. Between 1 and 2 the names `CR` and `BU` trade; same rules is a plain copy.
  - `E.start(hosts, rv)` -> state with `rv` 1 or 2 (anything but 2 is 1); hosts are checked against `hostOf(rv)`.
  - Every state `make()` returns carries `rv`. `E.fix(s)` sets `rv` to 1 when it is not 2.
  - `E.isBurster(p)` is `p.h === 'BU'` whatever the piece.
  - Log events: `{ e: 'egg', sq, c, h }` with `h` `'CR'` (rules 1) or `'BU'` (rules 2); new `{ e: 'thrall', sq, t, c }` when a Necromancer's capture rises (`t` the plain type).
  - `E.HOST_OF` stays exported (rules 1) until Task 3 removes its last user.
- Rules-2 behaviour in `make()`:
  - A piece with `h === 'CR'` hatches when it captures whether it is a pawn or a knight.
  - Pawn capture onto the far row is a promotion unless the pawn holds `CR` or `PA` (so a Burster pawn promotes, and loses the Burster).
  - The Broodmother's pawn holds `BU`.
  - A queen holding `NE` wakes at her first capture. An awake `NE` that captures leaves `mk(nid++, us, PLAIN[victim.t], null)` on the square she left, after deaths have settled, unless: the victim rose as a Wraith, or it is a pawn and she left from her far back row. `PLAIN = { P:'P', N:'N', B:'B', R:'R', Q:'Q', CR:'N', WR:'B', BA:'B', SP:'R', GA:'R', WV:'N', BM:'Q', NE:'Q' }`.
  - Rules 1: `NE` unchanged (raises her own dead once, awake she is spent).
- `evaluate()` under rules 2 uses `VAL` with `BM: 980, NE: 1050` and `HV` with `BU: 50, BM: 80, NE: 150`; rules 1 unchanged.

- [ ] **Step 1: Write `test/rules2.test.js`** with the helpers of `test/test.js` (`ok`, `eq`, `sq`), plus:

```js
function pos(rows, turn, rv) {            // [square, color, type, host, home]
  const b = Array(64).fill(null), k = [-1, -1]; let id = 1, nwv = 0, ncr = 0;
  for (const [n, c, t, h, home] of rows) { b[sq(n)] = E.mk(id++, c, t, h || null, home ? sq(home) : -1); if (t === 'K') k[c] = sq(n); if (t === 'WV') nwv++; if (t === 'CR') ncr++; }
  return { b, turn: turn || W, cr: 0, ep: -1, half: 0, full: 1, k, nwv, ncr, pc: false, gy: [], nid: id, rv: rv === undefined ? 2 : rv };
}
const K = [['a1', W, 'K'], ['h8', B, 'K']];
const mvOf = (s, f, t, x) => E.legalMoves(s).find(m => m.f === sq(f) && m.t === sq(t) && (!x || Object.keys(x).every(key => m[key] === x[key])));
const at = (s, n) => s.b[sq(n)];
const is = (p, c, t, h) => !!p && p.c === c && p.t === t && p.h === (h || null);
const run = (s, f, t, x) => { const log = [], m = mvOf(s, f, t, x); return m ? { m, ns: E.make(s, m, log), log } : { m: null, ns: null, log }; };
```

Tests, in this order (name -> assertion):

```js
// tables and start
eq(E.RULES, 2, 'the newest rule set is 2');
ok(E.hostOf(1).CR === 'P' && E.hostOf(1).BU === 'N' && E.hostOf(2).CR === 'N' && E.hostOf(2).BU === 'P' && E.hostOf(2).PA === 'P' && E.hostOf(2).WV === 'N', 'rules 2: Crawler in a knight, Burster in a pawn');
eq(JSON.stringify(E.rehost({ 12: 'CR', 6: 'BU', 11: 'PA' }, 1, 2)), JSON.stringify({ 6: 'CR', 11: 'PA', 12: 'BU' }), 'rehost: the Crawler and the Burster trade names');
const h0 = { 12: 'BU', 6: 'CR', 3: 'NE' };
ok(JSON.stringify(E.rehost(E.rehost(h0, 2, 1), 1, 2)) === JSON.stringify(E.rehost(h0, 2, 2)) && E.rehost(h0, 2, 2) !== h0, 'rehost: there and back is where it began; same rules is a copy');
let s = E.start({ 12: 'BU', 6: 'CR' }, 2);
ok(s.rv === 2 && s.b[12].h === 'BU' && s.b[6].h === 'CR', 'start under rules 2 takes a Burster pawn and a Crawler knight');
ok(E.start({ 12: 'CR', 6: 'BU' }, 2).b[12].h === null && E.start({ 12: 'CR', 6: 'BU' }, 2).b[6].h === null, 'and refuses the old places');
s = E.start({ 12: 'BU', 6: 'CR' });
ok(s.rv === 1 && s.b[12].h === null && s.b[6].h === null, 'start without a rules number is rules 1');
ok(E.legalMoves(E.start({}, 2))[0].ns.rv === 2 && E.legalMoves(E.start({}))[0].ns.rv === 1, 'a move keeps the rules of its game');
ok(E.fix({ b: E.start({}).b, turn: 0, cr: 15, ep: -1, half: 0, full: 1 }).rv === 1, 'a position kept without a rules number is rules 1');

// the Crawler in a knight
s = pos([...K, ['c3', W, 'N', 'CR'], ['d5', B, 'P']]);
ok(E.legalMoves(s).filter(m => m.f === sq('c3')).every(m => m.k !== E.SPRINT), 'asleep, it moves like a knight');
ok(is(at(run(s, 'c3', 'e4').ns, 'e4'), W, 'N', 'CR'), 'a quiet move does not wake it');
let r = run(s, 'c3', 'd5');
ok(is(at(r.ns, 'd5'), W, 'CR') && r.ns.ncr === 1 && r.log.some(e => e.e === 'wake' && e.t === 'CR'), 'the knight\'s first capture wakes the Crawler');

// the Burster in a pawn
r = run(pos([...K, ['e1', W, 'R'], ['e5', B, 'P', 'BU']]), 'e1', 'e5');
ok(at(r.ns, 'e5') === null && at(r.ns, 'e1') === null && r.log.some(e => e.e === 'burst'), 'capturing a Burster pawn kills the capturer too');
ok(!mvOf(pos([['e4', W, 'K'], ['a8', B, 'K'], ['e5', B, 'P', 'BU']]), 'e4', 'e5'), 'a king cannot capture it');
r = run(pos([...K, ['e2', W, 'SP'], ['e5', B, 'P', 'BU']]), 'e2', 'e5', { k: E.SHOOT });
ok(at(r.ns, 'e5') === null && is(at(r.ns, 'e2'), W, 'SP'), 'a spit kills it safely');
r = run(run(pos([...K, ['e5', W, 'P'], ['d7', B, 'P', 'BU']], B), 'd7', 'd5').ns, 'e5', 'd6', { k: E.EP });
ok(!!r.ns && at(r.ns, 'd5') === null && at(r.ns, 'd6') === null && at(r.ns, 'e5') === null, 'taken en passant, it still takes its killer with it');
ok(is(at(run(pos([...K, ['e4', W, 'P', 'BU'], ['d5', B, 'P']]), 'e4', 'd5').ns, 'd5'), W, 'P', 'BU'), 'it captures like any pawn and stays a Burster');
ok(is(at(run(pos([...K, ['e7', W, 'P', 'BU']]), 'e7', 'e8', { p: 'Q' }).ns, 'e8'), W, 'Q'), 'walking to the far row it promotes and the Burster is gone');
s = pos([...K, ['e7', W, 'P', 'BU'], ['d8', B, 'R']]);
ok(E.legalMoves(s).filter(m => m.f === sq('e7') && m.t === sq('d8')).length === 4 && E.legalMoves(s).filter(m => m.f === sq('e7') && m.t === sq('d8')).every(m => m.k === E.PROMO), 'capturing onto the far row is a promotion too');
ok(is(at(run(s, 'e7', 'd8', { p: 'N' }).ns, 'd8'), W, 'N'), 'and what it becomes holds no Burster');
r = run(pos([...K, ['e7', W, 'P', 'CR'], ['d8', B, 'R']], W, 1), 'e7', 'd8');
ok(r.m.k === E.NORMAL && is(at(r.ns, 'd8'), W, 'CR'), 'rules 1: a pawn with a Crawler still hatches there instead');
r = run(pos([...K, ['e4', W, 'P', 'PA'], ['d5', B, 'P', 'BU']]), 'e4', 'd5');
ok(is(at(r.ns, 'd5'), W, 'P', 'BU') && at(r.ns, 'e4') === null, 'a Parasite takes a Burster pawn over');
s = pos([...K, ['c3', W, 'CR'], ['d5', B, 'P', 'BU']]);
r = run(s, 'c3', 'd5', { k: E.NORMAL });
ok(at(r.ns, 'd5') === null && at(r.ns, 'c3') === null && r.ns.ncr === 0 && !E.legalMoves(s).some(m => m.k === E.SPRINT && m.m === sq('d5')), 'a Crawler that eats one on its first jump dies there');
r = run(pos([...K, ['c3', W, 'CR'], ['f6', B, 'P', 'BU']]), 'c3', 'f6', { k: E.SPRINT, m: sq('e4') });
ok(at(r.ns, 'f6') === null && at(r.ns, 'e4') === null && at(r.ns, 'c3') === null, 'and on its second jump');
ok(E.attacked(pos([['a1', W, 'K'], ['e7', B, 'K'], ['c3', W, 'CR'], ['d5', B, 'P', 'BU']], B), sq('e7'), W) === false &&
   E.attacked(pos([['a1', W, 'K'], ['e7', B, 'K'], ['c3', W, 'CR'], ['d5', B, 'P']], B), sq('e7'), W) === true, 'a Crawler does not strike through a Burster pawn');

// the Broodmother
r = run(pos([...K, ['d1', W, 'BM'], ['d5', B, 'P']]), 'd1', 'd5');
ok(is(at(r.ns, 'd1'), W, 'P', 'BU') && r.log.some(e => e.e === 'egg' && e.h === 'BU'), 'the Broodmother leaves a Burster pawn');
r = run(pos([...K, ['d1', W, 'Q', 'BM'], ['d5', B, 'P']]), 'd1', 'd5');
ok(is(at(r.ns, 'd5'), W, 'BM') && is(at(r.ns, 'd1'), W, 'P', 'BU'), 'from the capture that wakes her');
ok(at(run(pos([['a1', W, 'K'], ['h6', B, 'K'], ['d8', W, 'BM'], ['d5', B, 'P']]), 'd8', 'd5').ns, 'd8') === null, 'but nothing on the far back row');
r = run(pos([...K, ['d1', W, 'BM'], ['d5', B, 'P']], W, 1), 'd1', 'd5');
ok(is(at(r.ns, 'd1'), W, 'P', 'CR') && r.log.some(e => e.e === 'egg' && e.h === 'CR'), 'rules 1: she still leaves a sleeping Crawler');

// the Necromancer
r = run(pos([...K, ['d1', W, 'Q', 'NE'], ['d5', B, 'R']]), 'd1', 'd5');
ok(is(at(r.ns, 'd5'), W, 'NE') && is(at(r.ns, 'd1'), W, 'R') && at(r.ns, 'd1').id !== at(r.ns, 'd5').id, 'her first capture wakes her and what she took rises where she stood');
ok(r.log.some(e => e.e === 'wake' && e.t === 'NE') && r.log.some(e => e.e === 'thrall' && e.sq === sq('d1') && e.t === 'R' && e.c === W), 'and the screen is told');
ok(is(at(run(pos([...K, ['d5', W, 'NE'], ['f7', B, 'N']]), 'd5', 'f7').ns, 'd5'), W, 'N'), 'awake, every capture does it again');
for (const [t, h, want] of [['P', null, 'P'], ['CR', null, 'N'], ['WR', null, 'B'], ['BA', null, 'B'], ['SP', null, 'R'], ['GA', null, 'R'], ['WV', null, 'N'], ['BM', null, 'Q'], ['NE', null, 'Q'], ['N', 'CR', 'N'], ['P', 'PA', 'P'], ['Q', 'BM', 'Q']]) {
  r = run(pos([...K, ['d1', W, 'NE'], ['d5', B, t, h]]), 'd1', 'd5');
  ok(is(at(r.ns, 'd1'), W, want) && r.ns.nwv === 0 && r.ns.ncr === 0, 'a captured ' + t + (h ? '+' + h : '') + ' comes back as a plain ' + want);
}
ok(at(run(pos([['a1', W, 'K'], ['h6', B, 'K'], ['d8', W, 'NE'], ['d5', B, 'P']]), 'd8', 'd5').ns, 'd8') === null, 'a pawn does not rise on the far back row');
ok(at(run(pos([['h3', W, 'K'], ['h8', B, 'K'], ['d1', B, 'NE'], ['d4', W, 'P']], B), 'd1', 'd4').ns, 'd1') === null, 'for either side');
r = run(pos([...K, ['d1', W, 'NE'], ['d5', B, 'P', 'BU']]), 'd1', 'd5');
ok(at(r.ns, 'd1') === null && at(r.ns, 'd5') === null, 'a Burster kills her and nothing rises');
r = run(pos([...K, ['d1', W, 'NE'], ['d5', B, 'B', 'WR', 'f8']]), 'd1', 'd5');
ok(is(at(r.ns, 'f8'), B, 'WR') && at(r.ns, 'd1') === null, 'a sleeping Wraith slips away and nothing rises');
r = run(pos([...K, ['d1', W, 'NE'], ['d5', B, 'B', 'WR', 'f8'], ['f8', B, 'N']]), 'd1', 'd5');
ok(is(at(r.ns, 'd1'), W, 'B') && is(at(r.ns, 'f8'), B, 'N'), 'a Wraith that cannot rise is hers');
r = run(pos([['a1', W, 'K'], ['b6', B, 'K'], ['f8', W, 'NE'], ['d6', B, 'B', 'WR', 'f8']]), 'f8', 'd6');
ok(is(at(r.ns, 'f8'), B, 'WR') && is(at(r.ns, 'd6'), W, 'NE'), 'a Wraith whose home is the square she left rises there');
r = run(pos([...K, ['d1', W, 'NE'], ['d5', B, 'R', 'GA']]), 'd1', 'd5');
ok(r.m.k === E.HIT && is(at(r.ns, 'd1'), W, 'NE') && r.ns.b.filter(p => p && p.c === W).length === 2, 'stone only cracks: nothing rises');
r = run(pos([...K, ['d1', W, 'Q', 'NE'], ['d5', B, 'R']], W, 1), 'd1', 'd5');
ok(is(at(r.ns, 'd5'), W, 'Q', 'NE') && at(r.ns, 'd1') === null, 'rules 1: with none of her dead to raise she stays asleep');
ok(at(run(pos([...K, ['d1', W, 'NE'], ['d5', B, 'R']], W, 1), 'd1', 'd5').ns, 'd1') === null, 'rules 1: awake, she is spent');

// how the computer values them
eq(E.evaluate(pos([...K, ['d1', W, 'Q', 'NE']])), E.evaluate(pos([...K, ['d1', W, 'NE']])), 'rules 2: a Necromancer is worth the same asleep or awake');
eq(E.evaluate(pos([...K, ['b1', W, 'N', 'BU']], W, 1)), E.evaluate(pos([...K, ['b1', W, 'N']], W, 1)) + 110, 'rules 1: values are as they were');
```

- [ ] **Step 2: Run it, expect failures**

Run: `node test/rules2.test.js`
Expected: exits 1. The first line fails (`E.RULES` is undefined) and so do the rules-2 behaviours; the lines named "rules 1:" and the three that current code already satisfies (Burster pawn captures and stays, walking promotion, Parasite takes over) may pass.

- [ ] **Step 3: Implement in `src/engine.js`**: `RULES`, `HOST_OF2`, `hostOf`, `rehost`, `PLAIN`; `isBurster`; `start(hosts, rv)`; `fix`; the pawn-capture promotion condition (`p.h !== 'CR' && p.h !== 'PA'`); in `make()` the hatch, the egg, the Necromancer (a `turned` victim settled after the deaths loop) and `rv` on the returned state; `VAL2`/`HV2` picked in `evaluate()` by `s.rv === 2`; exports.

- [ ] **Step 4: Run it, expect a pass**

Run: `node test/rules2.test.js`
Expected: `N passed, 0 failed`.

- [ ] **Step 5: Both rule sets in the random games (`test/test.js` sections 4 and 5)**

`randomHosts(rv)` returns `E.rehost(h, 1, rv)`; the host check in `invariants` uses `E.hostOf(st.rv)`; section 4's loop runs once per rules number (rules 1 first, 300 games each, same seed sequence as today for rules 1) with `E.start(randomHosts(rv), rv)` and events counted per rules number. Needed events: rules 1 as today; rules 2 the same list with `'thrall'` in place of `'raise'`. Section 5 (the computer against itself) plays its games under rules 1 as today and then the same number under rules 2.

Run: `node test/test.js`
Expected: every earlier line still passes, plus the rules-2 lines; `0 failed`.

- [ ] **Step 6: Add `node test/rules2.test.js` to `package.json`'s `test`, commit**

```bash
git add src/engine.js test/rules2.test.js test/test.js package.json
git commit -m "Rules engine: a second rule set beside the first"
```

Task test command: `node test/test.js && node test/rules2.test.js`

---

### Task 2: The two-phone record carries its rules

**Files:**
- Modify: `src/record.js`
- Create: `test/record2.test.js`
- Modify: `test/record.test.js` (every `R.create(X, Y)` becomes `R.create(X, Y, 1)`; the storm takes a rules number and also runs 200 games under rules 2 with its picks passed through `E.rehost(picks, 1, 2)`)
- Modify: `package.json` (`test` runs `node test/record2.test.js` after `node test/record.test.js`)

**Interfaces:**
- Consumes: `E.RULES`, `E.hostOf(rv)`, `E.rehost(hosts, from, to)`, `E.start(hosts, rv)`.
- Produces:
  - `R.create(code, pid, rules)` -> a new record; `rules` 1..`E.RULES`, anything else (or none) is `E.RULES`.
  - `R.rules(rec)` -> `rec.v === 2 ? rec.rules : 1`.
  - `R.later(o)` -> true when `o` is an object whose `v` is a whole number above 2, or whose `v` is 2 with a whole `rules` above `E.RULES`. False for everything else.
  - `R.rematch(rec)` -> the next game under `E.RULES`, armies mirrored and passed through `E.rehost(…, R.rules(rec), E.RULES)`.
  - `R.setHosts`, `R.replay`, `R.valid`, `R.merge` judge a record by its own rules.
  - `R.merge` on two unstarted copies of the same game under different rules: the higher one is first rewritten under the lower rules (hosts through `E.rehost`, everything else kept), then the usual setup merge runs.

- [ ] **Step 1: Write `test/record2.test.js`** (helpers `ok`, `eq` on JSON, `sq`, `play`, `line` as in `test/record.test.js`; `started(rules, pale, dark)` builds a started game under `rules`; `both(a, b)` returns the merge when both orders agree, else null). The first version's modules are loaded from git:

```js
const OLD = '897d097';
let R1 = null;
try {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-first-'));
  for (const f of ['engine.js', 'record.js']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', OLD + ':source/src/' + f], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'ignore'] }));
  require(path.join(dir, 'engine.js')); R1 = require(path.join(dir, 'record.js'));
} catch (e) { R1 = null; }
globalThis.Engine = E; globalThis.Record = R;   // the old files put themselves there
console.log(R1 ? 'first-version checks: on' : 'first-version checks: SKIPPED (commit ' + OLD + ' is not in this checkout)');
```

Tests (name -> assertion):

```js
const FIRST = '{"v":1,"code":"K7M2QX","n":1,"pale":"alice00001","dark":null,"hosts":[{},{}],"ready":[false,false],"sv":[0,0],"moves":[],"end":null}';
eq(JSON.stringify(R.create(CODE, A, 1)), FIRST, 'a rules-1 record is written exactly as the first version wrote it');
eq(R.create(CODE, A), { v: 2, rules: 2, code: CODE, n: 1, pale: A, dark: null, hosts: [{}, {}], ready: [false, false], sv: [0, 0], moves: [], end: null }, 'a new record is under the newest rules, in the second form');
eq([R.rules(R.create(CODE, A)), R.rules(R.create(CODE, A, 1)), R.rules(JSON.parse(FIRST)), R.rules(R.create(CODE, A, 7))], [2, 1, 1, 2], 'rules(): what a record is played under');
const n2 = R.claim(R.create(CODE, A), B), n1 = R.claim(R.create(CODE, A, 1), B);
eq(R.setHosts(n2, 0, { 12: 'BU', 6: 'CR' }).hosts[0], { 6: 'CR', 12: 'BU' }, 'rules 2 picks: a Burster pawn and a Crawler knight');
ok(R.same(R.setHosts(n2, 0, { 12: 'CR' }), n2) && R.same(R.setHosts(n2, 0, { 6: 'BU' }), n2), 'rules 2 refuses the old places');
ok(R.same(R.setHosts(n1, 0, { 12: 'BU' }), n1) && R.setHosts(n1, 0, { 12: 'CR', 6: 'BU' }).sv[0] === 1, 'rules 1 keeps the old places and refuses the new');
const g2 = line(started(2, { 6: 'CR' }), [['g1', 'f3'], ['e7', 'e5'], ['f3', 'e5']]);
ok(R.valid(g2) && R.replay(g2).state.rv === 2 && R.replay(g2).state.b[sq('e5')].t === 'CR', 'a rules-2 game replays under rules 2: the knight wakes');
const g1 = line(started(1, { 12: 'CR', 1: 'WV' }, { 62: 'BU' }), [['g1', 'f3'], ['e7', 'e5'], ['f3', 'e5']]);
ok(R.replay(g1).state.rv === 1 && R.replay(g1).state.b[sq('e5')].t === 'N' && R.replay(g1).state.b[12].h === 'CR', 'a rules-1 game replays under rules 1');
eq(JSON.stringify(R.merge(null, JSON.parse(JSON.stringify(g1)))), JSON.stringify(g1), 'and comes back from the phone byte for byte');
ok(!('rules' in g1) && g1.v === 1 && g2.v === 2 && g2.rules === 2, 'the form follows the rules');
eq(R.merge(null, Object.assign({ rules: 2 }, g1)), g1, 'a stray rules number on a first-form record is dropped');

const asV2 = (o, rules) => Object.assign(JSON.parse(JSON.stringify(o)), { v: 2, rules: rules });
ok(!R.valid(asV2(g2, 1)) && !R.valid(asV2(g2, 3)) && !R.valid(Object.assign(JSON.parse(JSON.stringify(g2)), { rules: undefined })) && !R.valid(Object.assign({}, g2, { v: 3 })), 'valid: the second form needs a rules number this version knows');
ok(!R.valid(Object.assign(JSON.parse(JSON.stringify(n2)), { hosts: [{ 12: 'CR' }, {}] })), 'valid: picks are checked by the record\'s own rules');
eq([R.later(asV2(g2, 3)), R.later(Object.assign({}, g2, { v: 3 })), R.later(g2), R.later(g1), R.later(null), R.later('v3'), R.later([3]), R.later({ v: 2 }), R.later({ v: 2.5 })], [true, true, false, false, false, false, false, false, false], 'later(): a record from a version after this one');

// playing again
const over1 = R.resign(g1, 1);
eq(R.rematch(over1), { v: 2, rules: 2, code: CODE, n: 2, pale: B, dark: A, hosts: [{ 6: 'CR' }, { 52: 'BU', 57: 'WV' }], ready: [false, false], sv: [0, 0], moves: [], end: null }, 'a rematch takes the newest rules; Crawler and Burster picks trade names on the same squares');
eq(R.rematch(R.resign(g2, 0)).hosts, [{}, { 62: 'CR' }], 'a rematch of a rules-2 game keeps its picks as they are');
ok(R.valid(R.rematch(over1)), 'and the rematch is a good record');

// two phones on different versions
if (R1) {
  ok(!R1.valid(g2) && !R1.valid(R.create(CODE, A)) && R1.merge(g1, g2) && JSON.stringify(R1.merge(g1, g2)) === JSON.stringify(g1), 'the first version refuses a second-form record outright and keeps its own');
  ok(R1.valid(g1) && JSON.stringify(R1.merge(null, g1)) === JSON.stringify(g1), 'the first version reads a rules-1 record written by this one');
  const oldNext = R1.rematch(over1), newNext = R.rematch(over1);
  eq(both(oldNext, newNext), oldNext, 'both made a rematch, one on each version: the first rules win, in either order');
  eq(R1.merge(oldNext, newNext), oldNext, 'and the first version, which cannot read the other copy, already holds that game');
  const mineNew = R.setReady(newNext, 1, true), theirsOld = R1.setHosts(oldNext, 0, { 6: 'BU', 4: 'LI' });
  const m = both(mineNew, theirsOld);
  eq(m && [m.v, 'rules' in m, m.hosts, m.ready, m.sv], [1, false, [{ 4: 'LI', 6: 'BU' }, { 52: 'CR', 57: 'WV' }], [false, true], [1, 1]], 'changes made on both phones meanwhile are both kept, written under the first rules');
}
const lowered = both(R.rematch(over1), { v: 1, code: CODE, n: 2, pale: B, dark: A, hosts: [{ 6: 'BU' }, { 52: 'CR', 57: 'WV' }], ready: [false, false], sv: [0, 0], moves: [], end: null });
ok(lowered && lowered.v === 1 && JSON.stringify(lowered.hosts) === JSON.stringify([{ 6: 'BU' }, { 52: 'CR', 57: 'WV' }]), 'unstarted copies under different rules settle on the lower, whichever arrives first');
const begun = line(R.setReady(R.setReady(R.rematch(over1), 0, true), 1, true), [['e2', 'e4']]);
eq(both(begun, { v: 1, code: CODE, n: 2, pale: B, dark: A, hosts: [{}, {}], ready: [false, false], sv: [0, 0], moves: [], end: null }), begun, 'once a move is made, the game that is further along stands whatever its rules');
```

- [ ] **Step 2: Run it, expect failures**

Run: `node test/record2.test.js`
Expected: exits 1. The first line passes already (the first form is what today's code writes); the second fails (`v` is 1), and so does everything that needs rules 2, `R.rules` or `R.later`.

- [ ] **Step 3: Implement in `src/record.js`**: `make(rules, …)` in the two forms, `rulesOf`, `create(code, pid, rules)`, `cleanHosts(side, hosts, rules)`, `replay` starting from `E.start(all, rulesOf(rec))`, `rematch`, `normal` (first form, or second form with known rules), `later`, `lower(rec, rules)` and its use in `merge`; exports `rules`, `later`. Update the header comment.

- [ ] **Step 4: Run it, expect a pass**

Run: `node test/record2.test.js`
Expected: `first-version checks: on`, then `N passed, 0 failed`.

- [ ] **Step 5: Pin `test/record.test.js` to rules 1 and give the storm both rule sets**

Run: `node test/record.test.js`
Expected: every earlier line passes with no expectation changed; the storm reports games under both rule sets; `0 failed`.

- [ ] **Step 6: Add `node test/record2.test.js` to `package.json`'s `test`, commit**

```bash
git add src/record.js test/record2.test.js test/record.test.js package.json
git commit -m "Game record: later rules travel in a second form the first version refuses"
```

Task test command: `node test/test.js && node test/rules2.test.js && node test/record.test.js && node test/record2.test.js`

---

### Task 3: The screens follow the game's rules

**Files:**
- Modify: `src/js/00-core.js`, `src/js/10-board.js`, `src/js/15-play.js`, `src/js/20-computer.js`, `src/js/30-friend.app.js`, `src/js/40-home.app.js`, `src/js/90-main.js`, `src/index.template.html`, `src/engine.js` (drop the `HOST_OF` export)
- Create: `test/publish.js` (one retained message to a relay: `node test/publish.js <ws-url> <topic> <payload>`)
- Modify: `test/friend.py`, `test/app.py`, `test/flows.py`

**Interfaces:**
- Consumes: Task 1 and Task 2 interfaces.
- Produces (inside the screen code's one shared scope):
  - `options(rv)` -> piece type -> creature choices in tap order. Rules 2: `P: ['BU', 'PA']`, `N: ['WV', 'CR']`, the rest as rules 1. `cycleHost(hosts, state, q)` uses `options(state.rv)`.
  - `lore(key, pieceType, rv)` -> the words for a creature key (`'h' + code` asleep, the code awake) under those rules, with `{piece}` filled from `NAME[pieceType]`; `''` when there are none. `describe()` and both `setupTap`s use it.
  - `defaultHosts()` -> both armies with every creature on, in rules-2 names (`12: 'BU'`, `6: 'CR'`, `52: 'BU'`, `62: 'CR'`, the rest as today).
  - `tell()` says what the Broodmother left from `ev.h`, and has a line for `thrall`. `Board.effects` treats `thrall` like `raise`.
  - `refresh()` shows `#old-rules` (in the creature guide) only while the position on the table is under rules older than `E.RULES`.
  - `Cpu`: a `rules` number beside `hosts`; kept in `cc.cpu` and in the Claude page's snapshot as `rules`; a kept game or snapshot without one is rules 1. A new setup or a new game moves `hosts` to `E.RULES` through `E.rehost`. Take back stays in the game's rules.
  - `Friend`: `cc.army` is kept as `{ rules, hosts }` (a bare hosts object from the first version is rules 1); `army(rules)` hands the usual army back in the names of the asked rules; a record for which `Record.later()` is true sets a flag, calls `checkForUpdate()`, and while there is no readable game the hint reads `This game was started on a newer version of the app. Close the app and open it again to get it.`
- Words (final):
  - `hCR`: `A <b>Crawler</b> sleeps in this {piece}. It wakes the first time the {piece} captures.`
  - `hBU` rules 1: `A <b>Burster</b> lives in this {piece}. Whatever captures it dies with it, and a king cannot capture it.` Rules 2 adds: ` If the pawn reaches the far row it promotes and the Burster is gone.`
  - Rules 2 `hNE`: `A <b>Necromancer</b> sleeps in this queen. She wakes the first time the queen captures. From then on, every piece she captures rises on her side, as a plain piece, on the square she left.`
  - Rules 2 `NE`: `<b>Necromancer.</b> Moves like a queen. Every piece she captures rises on her side, as a plain piece, on the square she left.`
  - Rules 2 `BM`: `<b>Broodmother.</b> Moves like a queen. Each capture leaves a Burster pawn on the square she left.`
  - Egg line: `…Broodmother leaves a Burster pawn behind.` / `…Broodmother leaves a sleeping Crawler behind.`
  - Thrall line: `<Your |Their |The pale |The dark >Necromancer raises the <piece> she captured. It is on <your |their |the pale |the dark >side now.`
  - Creature guide: Crawler `Sleeps in a knight. Wakes the first time that knight captures.`; Burster `Lives in a pawn.` / `Whatever captures it dies with it, en passant included. A king cannot capture it. A Spitter can kill it safely from a distance. If the pawn reaches the far row it promotes, and the Burster is gone.`; Broodmother second line `Moves like a queen. Each capture leaves a Burster pawn on the square she left.`; Necromancer `Sleeps in the queen, in place of the Broodmother. Wakes the first time the queen captures.` / `Moves like a queen. Every piece she captures rises on her side, on the square she just left, as a plain piece: a captured creature comes back as the ordinary piece it grew from. A Burster still kills her, and a sleeping Wraith still slips away to its own square.`
  - `#old-rules`: `This game began before the rules changed, so it is played by the old ones: the Crawler sleeps in a pawn, the Burster lives in a knight, the Broodmother leaves sleeping Crawlers, and the Necromancer raises one of her own side’s dead, once. Your next game uses the rules below.`

- [ ] **Step 1: Screen tests first.** Edit the three files, build, run, and see the new checks fail.

`test/friend.py`:
  - The b1 tap now changes the Weaver to the Crawler: wait for and check `hosts[0]["1"] === "CR"`; the g8 comment says Crawler; after the rematch `hosts[1].get('57') == 'CR'`.
  - After joining: `check('a new game is under the new rules', A.room()['v'] == 2 and A.room()['rules'] == 2 and A.room()['hosts'][0].get('12') == 'BU' and A.room()['hosts'][0].get('6') == 'CR')`.
  - On phone C (watching the second game): tapping e2 reads `Burster`.
  - A fourth phone D, seeded before its first page load with what the first version kept: `cc.pid = 'dddddddd01'`, `cc.at = 'friend'`, `cc.relays`, `cc.army = {"12":"CR","6":"BU","3":"NE"}`, and `cc.room = { code: 'K7M2QX', rec: <first-form record: pale D, dark 'eeeeeeee02', hosts [{"3":"NE","6":"BU","12":"CR"},{"52":"CR"}], ready [true,true], sv [1,1], moves [[12,28,1,-1,null],[52,36,1,-1,null]], end null> }`. Checks: it opens in that game with `state().rv == 1`, `state().b[28].h == 'CR'`, `#old-rules` visible; tapping e4 reads `sleeps in this pawn`; it plays g1-f3 and the record is still first-form (`v == 1`, no `rules` key, 3 moves); it resigns (two taps) and taps Rematch: `room().v == 2`, `rules == 2`, `n == 2`, `hosts[1] == {"52":"BU","59":"NE","62":"CR"}`, `#old-rules` hidden; it leaves, starts a new game: `hosts[0] == {"3":"NE","6":"CR","12":"BU"}` (the kept army, renamed).
  - A fifth phone F joins code `ZZZZ22`, on whose relay `test/publish.js` has left `{"v":3,"code":"ZZZZ22"}` retained on `creaturechess/1/ZZZZ22/rec`: `#lore` contains `newer version`, `room()` is null, and the phone asked for `version.json` again after joining (count requests whose URL contains `version.json`).

`test/app.py`:
  - A phone seeded with the first version's computer game: `cc.at = 'cpu'`, `cc.cpu = { hosts: <both armies, rules-1 names>, level: 'normal', on: true, moves: [[12,28,1,-1,null],[52,36,1,-1,null]] }`. Checks: it opens in the game, `state().rv == 1`, `state().b[28].h == 'CR'`, `#old-rules` visible; after `#newgame`: `state().rv == 2`, `state().b[12].h == 'BU'`, `state().b[6].h == 'CR'`, `#old-rules` hidden, and `cc.cpu` now holds `rules: 2`.
  - Fresh open: tapping e2 on the start screen reads `Burster`, tapping g1 reads `Crawler`.

`test/flows.py` (the Claude page): two loads under rules 2 through `creatureChess.load` with `rv: 2` on the state: a Necromancer takes a rook and `#lore` contains `raises the rook she captured`, with a pale rook on the square she left; a Broodmother takes a pawn and `#lore` contains `Burster pawn`. And the page restored from a first-version snapshot (`window.claude.hot.data = { mode: 'play', hosts, level, hist: [<state without rv>] }`) has `state().rv == 1`.

Run: `npm run build && python3 test/friend.py; python3 test/app.py; python3 test/flows.py`
Expected: the new checks FAIL (hosts are refused or named the old way); earlier checks that do not depend on the armies still pass.

- [ ] **Step 2: Implement the screens** as the Interfaces block says, file by file. Remove `HOST_OF` from the engine's exports when `grep -n "HOST_OF" src/js src/record.js test` shows no user.

- [ ] **Step 3: Run everything**

Run: `npm run build && npm test`
Expected: every suite ends with `0 failed` / all `ok`; `flows.py` and `play.py` end with `errors: none`.

- [ ] **Step 4: Commit**

```bash
git add src test package.json
git commit -m "Screens: creature choices, words and kept games follow each game's rules"
```

Task test command: `npm run build && npm test`

---

### Task 4: Words for people, and shipping

**Files:**
- Modify: `../README.md` (line 3: which piece hatches the Crawler), `docs/calls-made.md` (the calls made in this change, and what was not checked)
- Built output in the repository root and `dist/index.html`

- [ ] **Step 1:** Update `../README.md` and `docs/calls-made.md`.
- [ ] **Step 2:** `npm run build && npm test`. Expected: all green, a new build number in `../version.json`.
- [ ] **Step 3:** Commit the docs and the built app.

```bash
git add -A .. && git commit -m "Build <number>: the second rule set goes out"
```

Task test command: `npm test`
