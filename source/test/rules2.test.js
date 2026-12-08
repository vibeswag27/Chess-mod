// Rules checks for the second rule set: the Crawler in a knight, the Burster in a pawn, the Broodmother's
// Burster pawns and the Necromancer that turns what she captures. Lines named "rules 1:" guard the first set.
// Run: node test/rules2.test.js
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'src', 'engine.js'));
const W = 0, B = 1;
let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } }
function eq(a, b, name) { ok(a === b, name + ' (got ' + a + ', want ' + b + ')'); }
const sq = n => (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8;

// Build a position from [square, color, type, host, home] rows. Rules 2 unless told otherwise.
function pos(rows, turn, rv) {
  const b = Array(64).fill(null), k = [-1, -1];
  let id = 1, nwv = 0, ncr = 0;
  for (const [n, c, t, h, home] of rows) {
    b[sq(n)] = E.mk(id++, c, t, h || null, home ? sq(home) : -1);
    if (t === 'K') k[c] = sq(n);
    if (t === 'WV') nwv++;
    if (t === 'CR') ncr++;
  }
  return { b, turn: turn || W, cr: 0, ep: -1, half: 0, full: 1, k, nwv, ncr, pc: false, gy: [], nid: id, rv: rv === undefined ? 2 : rv };
}
const K = [['a1', W, 'K'], ['h8', B, 'K']];   // the kings, out of the way
const mvOf = (s, f, t, x) => E.legalMoves(s).find(m => m.f === sq(f) && m.t === sq(t) && (!x || Object.keys(x).every(key => m[key] === x[key])));
const at = (s, n) => s.b[sq(n)];
const is = (p, c, t, h) => !!p && p.c === c && p.t === t && p.h === (h || null);
// Play the move and collect what the screen would be told. A move that is not legal gives a board of nothing, so every check on it fails.
const NONE = { b: Array(64).fill(undefined), nwv: -1, ncr: -1 };
const run = (s, f, t, x) => { const log = [], m = s && s.turn !== undefined ? mvOf(s, f, t, x) : null; return m ? { m, ns: E.make(s, m, log), log } : { m: { k: -1 }, ns: NONE, log }; };

// ---------- tables and start ----------
eq(E.RULES, 2, 'the newest rule set is 2');
const table = n => (E.hostOf ? E.hostOf(n) : {});
ok(table(1).CR === 'P' && table(1).BU === 'N' && table(2).CR === 'N' && table(2).BU === 'P' && table(2).PA === 'P' && table(2).WV === 'N', 'rules 2: Crawler in a knight, Burster in a pawn');
const rehost = E.rehost || (() => null);
eq(JSON.stringify(rehost({ 12: 'CR', 6: 'BU', 11: 'PA' }, 1, 2)), JSON.stringify({ 6: 'CR', 11: 'PA', 12: 'BU' }), 'rehost: the Crawler and the Burster trade names');
const h0 = { 12: 'BU', 6: 'CR', 3: 'NE' };
ok(JSON.stringify(rehost(rehost(h0, 2, 1), 1, 2)) === JSON.stringify(h0) && JSON.stringify(rehost(h0, 2, 2)) === JSON.stringify(h0) && rehost(h0, 2, 2) !== h0, 'rehost: there and back is where it began; same rules is a copy');
let s = E.start({ 12: 'BU', 6: 'CR' }, 2);
ok(s.rv === 2 && s.b[12].h === 'BU' && s.b[6].h === 'CR', 'start under rules 2 takes a Burster pawn and a Crawler knight');
ok(E.start({ 12: 'CR', 6: 'BU' }, 2).rv === 2 && E.start({ 12: 'CR', 6: 'BU' }, 2).b[12].h === null && E.start({ 12: 'CR', 6: 'BU' }, 2).b[6].h === null, 'and refuses the old places');
s = E.start({ 12: 'BU', 6: 'CR' });
ok(s.rv === 1 && s.b[12].h === null && s.b[6].h === null, 'start without a rules number is rules 1');
ok(E.legalMoves(E.start({}, 2))[0].ns.rv === 2 && E.legalMoves(E.start({}))[0].ns.rv === 1, 'a move keeps the rules of its game');
ok(E.fix({ b: E.start({}).b, turn: 0, cr: 15, ep: -1, half: 0, full: 1 }).rv === 1, 'a position kept without a rules number is rules 1');

// ---------- the Crawler in a knight ----------
s = pos([...K, ['c3', W, 'N', 'CR'], ['d5', B, 'P']]);
ok(E.legalMoves(s).filter(m => m.f === sq('c3')).every(m => m.k !== E.SPRINT), 'asleep, it moves like a knight');
ok(is(at(run(s, 'c3', 'e4').ns, 'e4'), W, 'N', 'CR'), 'a quiet move does not wake it');
let r = run(s, 'c3', 'd5');
ok(is(at(r.ns, 'd5'), W, 'CR') && r.ns.ncr === 1 && r.log.some(e => e.e === 'wake' && e.t === 'CR'), 'the knight\'s first capture wakes the Crawler');

// ---------- the Burster in a pawn ----------
r = run(pos([...K, ['e1', W, 'R'], ['e5', B, 'P', 'BU']]), 'e1', 'e5');
ok(at(r.ns, 'e5') === null && at(r.ns, 'e1') === null && r.log.some(e => e.e === 'burst'), 'capturing a Burster pawn kills the capturer too');
ok(!mvOf(pos([['e4', W, 'K'], ['a8', B, 'K'], ['e5', B, 'P', 'BU']]), 'e4', 'e5'), 'a king cannot capture it');
r = run(pos([...K, ['e2', W, 'SP'], ['e5', B, 'P', 'BU']]), 'e2', 'e5', { k: E.SHOOT });
ok(at(r.ns, 'e5') === null && is(at(r.ns, 'e2'), W, 'SP'), 'a spit kills it safely');
r = run(run(pos([...K, ['e5', W, 'P'], ['d7', B, 'P', 'BU']], B), 'd7', 'd5').ns, 'e5', 'd6', { k: E.EP });
ok(at(r.ns, 'd5') === null && at(r.ns, 'd6') === null && at(r.ns, 'e5') === null, 'taken en passant, it still takes its killer with it');
ok(is(at(run(pos([...K, ['e4', W, 'P', 'BU'], ['d5', B, 'P']]), 'e4', 'd5').ns, 'd5'), W, 'P', 'BU'), 'it captures like any pawn and stays a Burster');
ok(is(at(run(pos([...K, ['e7', W, 'P', 'BU']]), 'e7', 'e8', { p: 'Q' }).ns, 'e8'), W, 'Q'), 'walking to the far row it promotes and the Burster is gone');
s = pos([...K, ['e7', W, 'P', 'BU'], ['d8', B, 'R']]);
const onto = E.legalMoves(s).filter(m => m.f === sq('e7') && m.t === sq('d8'));
ok(onto.length === 4 && onto.every(m => m.k === E.PROMO), 'capturing onto the far row is a promotion too');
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

// ---------- the Broodmother ----------
r = run(pos([...K, ['d1', W, 'BM'], ['d5', B, 'P']]), 'd1', 'd5');
ok(is(at(r.ns, 'd1'), W, 'P', 'BU') && r.log.some(e => e.e === 'egg' && e.h === 'BU'), 'the Broodmother leaves a Burster pawn');
r = run(pos([...K, ['d1', W, 'Q', 'BM'], ['d5', B, 'P']]), 'd1', 'd5');
ok(is(at(r.ns, 'd5'), W, 'BM') && is(at(r.ns, 'd1'), W, 'P', 'BU'), 'from the capture that wakes her');
ok(at(run(pos([['a1', W, 'K'], ['h6', B, 'K'], ['d8', W, 'BM'], ['d5', B, 'P']]), 'd8', 'd5').ns, 'd8') === null, 'but nothing on the far back row');
r = run(pos([...K, ['d1', W, 'BM'], ['d5', B, 'P']], W, 1), 'd1', 'd5');
ok(is(at(r.ns, 'd1'), W, 'P', 'CR') && r.log.some(e => e.e === 'egg' && e.h === 'CR'), 'rules 1: she still leaves a sleeping Crawler');

// ---------- the Necromancer ----------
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

// ---------- how the computer values them ----------
eq(E.evaluate(pos([...K, ['d1', W, 'Q', 'NE']])), E.evaluate(pos([...K, ['d1', W, 'NE']])), 'rules 2: a Necromancer is worth the same asleep or awake');
eq(E.evaluate(pos([...K, ['b1', W, 'N', 'BU']], W, 1)), E.evaluate(pos([...K, ['b1', W, 'N']], W, 1)) + 110, 'rules 1: values are as they were');

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
