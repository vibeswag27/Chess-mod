// The game record under two rule sets, and between two versions of the app.
// The first version's own rules and record code are taken from git (commit OLD) and run beside today's.
// Run: node test/record2.test.js
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const E = require(path.join(__dirname, '..', 'src', 'engine.js'));
const R = require(path.join(__dirname, '..', 'src', 'record.js'));
let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } }
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
const sq = n => (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8;
const A = 'alice00001', B = 'bob0000002';
const CODE = 'K7M2QX';

const OLD = '897d097';   // the version that shipped first
let R1 = null;
try {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-first-'));
  for (const f of ['engine.js', 'record.js']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', OLD + ':source/src/' + f], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'ignore'] }));
  require(path.join(dir, 'engine.js')); R1 = require(path.join(dir, 'record.js'));
} catch (e) { R1 = null; }
globalThis.Engine = E; globalThis.Record = R;   // the old files put themselves there; put today's back
console.log(R1 ? 'first-version checks: on' : 'first-version checks: SKIPPED (commit ' + OLD + ' is not in this checkout)');

function play(rec, f, t, p) {
  const m = R.replay(rec).legal.find(x => x.f === sq(f) && x.t === sq(t) && (!p || x.p === p));
  return m ? R.addMove(rec, m) : null;
}
function line(rec, moves) { for (const [f, t] of moves) { rec = play(rec, f, t); if (!rec) throw new Error('not legal: ' + f + t); } return rec; }
// A game both players have joined and readied, under the given rules and with the given armies.
function started(rules, paleHosts, darkHosts) {
  let r = R.claim(R.create(CODE, A, rules), B);
  r = R.setHosts(r, 0, paleHosts || {}); r = R.setHosts(r, 1, darkHosts || {});
  return R.setReady(R.setReady(r, 0, true), 1, true);
}
const both = (a, b) => { const x = R.merge(a, b), y = R.merge(b, a); return R.same(x, y) && JSON.stringify(x) === JSON.stringify(y) ? x : null; };
const rules = rec => (R.rules ? R.rules(rec) : undefined);
const later = o => (R.later ? R.later(o) : undefined);

// ---------- the two forms ----------
const FIRST = '{"v":1,"code":"K7M2QX","n":1,"pale":"alice00001","dark":null,"hosts":[{},{}],"ready":[false,false],"sv":[0,0],"moves":[],"end":null}';
eq(JSON.stringify(R.create(CODE, A, 1)), FIRST, 'a rules-1 record is written exactly as the first version wrote it');
eq(R.create(CODE, A), { v: 2, rules: 2, code: CODE, n: 1, pale: A, dark: null, hosts: [{}, {}], ready: [false, false], sv: [0, 0], moves: [], end: null }, 'a new record is under the newest rules, in the second form');
eq([rules(R.create(CODE, A)), rules(R.create(CODE, A, 1)), rules(JSON.parse(FIRST)), rules(R.create(CODE, A, 7))], [2, 1, 1, 2], 'rules(): what a record is played under');
const n2 = R.claim(R.create(CODE, A), B), n1 = R.claim(R.create(CODE, A, 1), B);
eq(R.setHosts(n2, 0, { 12: 'BU', 6: 'CR' }).hosts[0], { 6: 'CR', 12: 'BU' }, 'rules 2 picks: a Burster pawn and a Crawler knight');
ok(n2.v === 2 && R.same(R.setHosts(n2, 0, { 12: 'CR' }), n2) && R.same(R.setHosts(n2, 0, { 6: 'BU' }), n2), 'rules 2 refuses the old places');
ok(R.same(R.setHosts(n1, 0, { 12: 'BU' }), n1) && R.setHosts(n1, 0, { 12: 'CR', 6: 'BU' }).sv[0] === 1, 'rules 1 keeps the old places and refuses the new');
const g2 = line(started(2, { 6: 'CR' }), [['g1', 'f3'], ['e7', 'e5'], ['f3', 'e5']]);
ok(R.valid(g2) && R.replay(g2).state.rv === 2 && R.replay(g2).state.b[sq('e5')].t === 'CR', 'a rules-2 game replays under rules 2: the knight wakes');
const g1 = line(started(1, { 12: 'CR', 1: 'WV' }, { 62: 'BU' }), [['g1', 'f3'], ['e7', 'e5'], ['f3', 'e5']]);
ok(R.replay(g1).state.rv === 1 && R.replay(g1).state.b[sq('e5')].t === 'N' && R.replay(g1).state.b[12].h === 'CR', 'a rules-1 game replays under rules 1');
eq(JSON.stringify(R.merge(null, JSON.parse(JSON.stringify(g1)))), JSON.stringify(g1), 'and comes back from the phone byte for byte');
ok(!('rules' in g1) && g1.v === 1 && g2.v === 2 && g2.rules === 2, 'the form follows the rules');
eq(R.merge(null, Object.assign({ rules: 2 }, g1)), g1, 'a stray rules number on a first-form record is dropped');

// ---------- what counts as a record ----------
const asV2 = (o, n) => Object.assign(JSON.parse(JSON.stringify(o)), { v: 2, rules: n });
ok(R.valid(asV2(g2, 2)) && !R.valid(asV2(g2, 1)) && !R.valid(asV2(g2, 3)) && !R.valid(asV2(g2, undefined)) && !R.valid(asV2(g2, '2')) && !R.valid(Object.assign({}, g2, { v: 3 })), 'valid: the second form needs a rules number this version knows');
ok(!R.valid(Object.assign(JSON.parse(JSON.stringify(n2)), { hosts: [{ 12: 'CR' }, {}] })) && R.valid(Object.assign(JSON.parse(JSON.stringify(n2)), { hosts: [{ 12: 'BU' }, {}] })), 'valid: picks are checked by the record\'s own rules');
eq([later(asV2(g2, 3)), later(Object.assign({}, g2, { v: 3 })), later(g2), later(g1), later(null), later('v3'), later([3]), later({ v: 2 }), later({ v: 2.5 })], [true, true, false, false, false, false, false, false, false], 'later(): a record from a version after this one');

// ---------- playing again ----------
const over1 = R.resign(g1, 1);
eq(R.rematch(over1), { v: 2, rules: 2, code: CODE, n: 2, pale: B, dark: A, hosts: [{ 6: 'CR' }, { 52: 'BU', 57: 'WV' }], ready: [false, false], sv: [0, 0], moves: [], end: null }, 'a rematch takes the newest rules; Crawler and Burster picks trade names on the same squares');
eq(R.rematch(R.resign(g2, 0)).hosts, [{}, { 62: 'CR' }], 'a rematch of a rules-2 game keeps its picks as they are');
ok(R.valid(R.rematch(over1)) && R.rematch(over1).v === 2, 'and the rematch is a good record');

// ---------- two phones on different versions ----------
const V1NEXT = { v: 1, code: CODE, n: 2, pale: B, dark: A, hosts: [{ 6: 'BU' }, { 52: 'CR', 57: 'WV' }], ready: [false, false], sv: [0, 0], moves: [], end: null };
const lowered = both(R.rematch(over1), V1NEXT);
eq(lowered, V1NEXT, 'unstarted copies under different rules settle on the lower, whichever arrives first');
const begun = line(R.setReady(R.setReady(R.rematch(over1), 0, true), 1, true), [['e2', 'e4']]);
eq(both(begun, Object.assign({}, V1NEXT, { hosts: [{}, {}] })), begun, 'once a move is made, the game that is further along stands whatever its rules');
if (R1) {
  ok(!R1.valid(g2) && !R1.valid(R.create(CODE, A)) && JSON.stringify(R1.merge(g1, g2)) === JSON.stringify(g1) && R1.merge(null, g2) === null, 'the first version refuses a second-form record outright and keeps its own');
  ok(R1.valid(g1) && JSON.stringify(R1.merge(null, g1)) === JSON.stringify(g1), 'the first version reads a rules-1 record written by this one');
  const oldNext = R1.rematch(over1), newNext = R.rematch(over1);
  eq(oldNext, V1NEXT, 'the first version\'s own rematch is what this file takes it to be');
  eq(both(oldNext, newNext), oldNext, 'both made a rematch, one on each version: the first rules win, in either order');
  eq(R1.merge(oldNext, newNext), oldNext, 'and the first version, which cannot read the other copy, already holds that game');
  const mineNew = R.setReady(newNext, 1, true), theirsOld = R1.setHosts(oldNext, 0, { 6: 'BU', 4: 'LI' });
  const m = both(mineNew, theirsOld);
  eq(m && [m.v, 'rules' in m, m.hosts, m.ready, m.sv], [1, false, [{ 4: 'LI', 6: 'BU' }, { 52: 'CR', 57: 'WV' }], [false, true], [1, 1]], 'changes made on both phones meanwhile are both kept, written under the first rules');
  ok(m && R1.valid(m) && JSON.stringify(R1.merge(theirsOld, m)) === JSON.stringify(m), 'and the first version takes the result');

  // A phone on today's version and a phone on the first one, in a storm of late, repeated and lost copies.
  // The old phone starts the game. Whenever the new phone has played again and the old one cannot read that
  // game, the old phone still shows the finished one with its Rematch button; its player taps it in the end.
  // If even that leaves them apart (the old phone never heard how the last game ended), the old phone
  // updates, as it does when its app is next opened or brought to the front, and then they must agree.
  let updates = 0;
  const mixed = seed => {
    let x = seed;
    const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
    const pick = list => list[Math.floor(rnd() * list.length)];
    const o = { pid: A, rec: R1.create(CODE, A), M: R1 }, n = { pid: B, rec: null, M: R }, air = [];
    const send = from => air.push({ to: from === o ? n : o, rec: from.rec });
    const hand = (ph, copy) => {
      let m = ph.M.merge(ph.rec, copy);
      if (!m) return;
      if (ph.M.seat(m, ph.pid) < 0 && m.dark === null) m = ph.M.setHosts(ph.M.claim(m, ph.pid), 1, {});
      if (!ph.M.same(m, ph.rec)) { ph.rec = m; send(ph); }
    };
    const act = ph => {
      if (!ph.rec) return;
      const M = ph.M, seat = M.seat(ph.rec, ph.pid), now = M.replay(ph.rec);
      let next = ph.rec;
      if (seat < 0) return;
      const names = h => (M === R ? E.rehost(h, 1, R.rules(ph.rec)) : h);
      if (!M.started(ph.rec)) next = rnd() < 0.5 ? M.setReady(ph.rec, seat, rnd() < 0.8) : M.setHosts(ph.rec, seat, rnd() < 0.5 ? {} : names(seat ? { 52: pick(['CR', 'PA']), 60: 'LI' } : { 12: pick(['CR', 'PA']), 1: pick(['WV', 'BU']) }));
      else if (now.over) next = rnd() < 0.5 ? M.rematch(ph.rec) : ph.rec;
      else if (rnd() < 0.06) next = M.resign(ph.rec, seat);
      else if (now.state.turn === seat) next = M.addMove(ph.rec, pick(now.legal)) || ph.rec;
      if (!M.same(next, ph.rec)) { ph.rec = next; send(ph); }
    };
    send(o);
    for (let step = 0; step < 260; step++) {
      if (rnd() < 0.45) act(rnd() < 0.5 ? o : n);
      else if (air.length) {
        const i = Math.floor(rnd() * air.length), msg = air[i];
        if (rnd() < 0.85) air.splice(i, 1);
        if (rnd() < 0.9) hand(msg.to, msg.rec);
      }
      if (o.rec && !R1.valid(o.rec)) return 'the old phone holds a record its own version does not accept (step ' + step + ')';
      if (o.rec && !R.valid(o.rec)) return 'the old phone holds a record today\'s version does not accept (step ' + step + ')';
      if (n.rec && !R.valid(n.rec)) return 'the new phone holds a record that is not valid (step ' + step + ')';
    }
    for (let round = 0; round < 60; round++) {
      while (air.length) { const msg = air.shift(); hand(msg.to, msg.rec); }
      if (n.rec && JSON.stringify(o.rec) === JSON.stringify(n.rec)) return '';
      if (round === 20) {                                                                                        // the old phone updates
        // The one way to be left apart: the new phone has moved on to a later game and the old one never heard how the last one ended.
        if (!(n.rec && n.rec.n > o.rec.n && !R1.replay(o.rec).over)) return 'left apart for a reason nobody planned for: ' + JSON.stringify([o.rec.v, o.rec.n, !!R1.replay(o.rec).over, n.rec && [n.rec.v, n.rec.n]]);
        o.M = R; updates++;
      }
      else if (o.M === R1 && n.rec && n.rec.n > o.rec.n && R1.replay(o.rec).over) o.rec = R1.rematch(o.rec);     // the tap on Rematch
      send(o); if (n.rec) send(n);
    }
    return 'the phones never agreed: ' + JSON.stringify([o.rec && [o.rec.v, o.rec.n, o.rec.moves.length, o.rec.sv], n.rec && [n.rec.v, n.rec.n, n.rec.moves.length, n.rec.sv]]);
  };
  let trouble = '';
  for (let seed = 1; seed <= 300 && !trouble; seed++) { trouble = mixed(seed); if (trouble) trouble = 'seed ' + seed + ': ' + trouble; }
  ok(!trouble, 'a phone on each version, in a storm, end up with the same game' + (trouble ? ' (' + trouble + ')' : ''));
  console.log('mixed-version storms: 300, of which ' + updates + ' were only settled by the old phone updating');
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
