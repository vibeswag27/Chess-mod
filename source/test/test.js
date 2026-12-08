// Rules checks for the Creature Chess engine. Run: node test/test.js
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'src', 'engine.js'));
const W = 0, B = 1;
let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } }
function eq(a, b, name) { ok(a === b, name + ' (got ' + a + ', want ' + b + ')'); }
const sq = n => (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8;
const nm = q => String.fromCharCode(97 + (q & 7)) + ((q >> 3) + 1);

// Build a position from [square, color, type, host, home] rows.
function pos(rows, turn) {
  const b = Array(64).fill(null), k = [-1, -1];
  let id = 1, nwv = 0, ncr = 0;
  for (const [n, c, t, h, home] of rows) {
    const q = sq(n);
    b[q] = E.mk(id++, c, t, h || null, h === 'WR' ? sq(home || n) : -1);
    if (t === 'K') k[c] = q;
    if (t === 'WV') nwv++;
    if (t === 'CR') ncr++;
  }
  return { b, turn: turn || W, cr: 0, ep: -1, half: 0, full: 1, k, nwv, ncr, pc: false, gy: [], nid: id };
}
const find = (ms, f, t, extra) => ms.find(m => m.f === sq(f) && m.t === sq(t) && (!extra || Object.keys(extra).every(key => m[key] === extra[key])));

// ---------- 1. standard chess move counts ----------
const perfts = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]]
];
for (const [fen, counts] of perfts) {
  const s = E.fromFEN(fen);
  counts.forEach((want, i) => eq(E.perft(s, i + 1), want, 'perft d' + (i + 1) + ' ' + fen.slice(0, 20)));
}
// The same start position built by start() must match.
eq(E.perft(E.start(null), 3), 8902, 'start() perft d3');

// ---------- 2. creatures ----------
let s, ms, m, n, r;

// Crawler egg hatches when it eats
s = pos([['e1', W, 'K'], ['e8', B, 'K'], ['e4', W, 'P', 'CR'], ['d5', B, 'P']]);
ms = E.legalMoves(s); m = find(ms, 'e4', 'd5');
ok(m && m.ns.b[sq('d5')].t === 'CR', 'egg hatches on capture');
ok(find(ms, 'e4', 'e5').ns.b[sq('e5')].t === 'P', 'egg stays a pawn on a quiet move');

// Crawler movement: 8 single jumps + 46 double jumps on this board
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d4'));
eq(ms.filter(x => x.k === E.NORMAL).length, 8, 'crawler single jumps');
eq(ms.filter(x => x.k === E.SPRINT).length, 46, 'crawler double jumps');
ok(!ms.some(x => x.k === E.SPRINT && x.t === sq('d4')), 'crawler cannot pass by jumping out and back');

// Crawler may eat on either jump, or on both
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR'], ['e6', B, 'P'], ['g7', B, 'P']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d4'));
m = ms.find(x => x.k === E.SPRINT && x.m === sq('e6') && x.t === sq('d4'));
ok(m && m.ns.b[sq('e6')] === null && m.ns.b[sq('d4')].t === 'CR', 'crawler eats and jumps back');
m = ms.find(x => x.k === E.SPRINT && x.m === sq('e6') && x.t === sq('g7'));
ok(m && m.ns.b[sq('e6')] === null && m.ns.b[sq('g7')].t === 'CR' && m.ns.b.filter(p => p && p.c === B).length === 1, 'crawler eats on both jumps');
m = ms.find(x => x.k === E.SPRINT && x.m === sq('f5') && x.t === sq('g7'));
ok(m && m.ns.b[sq('g7')].t === 'CR' && m.ns.b[sq('e6')] && m.ns.b[sq('e6')].t === 'P', 'crawler eats on the second jump alone');
ok(E.attacked(s, sq('g7'), W), 'crawler threatens two jumps away');
ok(E.attacked(s, sq('e6'), W), 'crawler threatens one jump away');
ok(!E.attacked(s, sq('h8'), W), 'crawler does not threaten three jumps away');
// A king two jumps from a Crawler is in check
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['d4', W, 'CR']], B);
ok(E.inCheck(s, B), 'crawler checks from two jumps away');
// ...unless every square it could land on first is held by its own side
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['d4', W, 'CR'], ['e6', W, 'P'], ['f5', W, 'P']], B);
ok(!E.inCheck(s, B), 'crawler path blocked by its own pieces');
// An enemy piece on the way is just eaten, but a Burster on the way stops it
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['d4', W, 'CR'], ['e6', W, 'P'], ['f5', B, 'P']], B);
ok(E.inCheck(s, B), 'crawler eats through an enemy piece to give check');
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['d4', W, 'CR'], ['e6', W, 'P'], ['f5', B, 'N', 'BU']], B);
ok(!E.inCheck(s, B), 'a burster on the way blocks the crawler');
// A king may not step into a square two jumps from a Crawler
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR']], B);
ms = E.legalMoves(s);
ok(!find(ms, 'h8', 'g7') && find(ms, 'h8', 'g8') && find(ms, 'h8', 'h7'), 'king cannot step within two jumps of a crawler');
// A Crawler stuck in a web threatens nothing
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR'], ['e5', B, 'WV']]);
ok(!E.attacked(s, sq('g7'), W) && !E.attacked(s, sq('e6'), W), 'stuck crawler threatens nothing');
// Eating a Burster on the second jump kills the Crawler but keeps the first meal
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR'], ['e6', B, 'P'], ['g7', B, 'N', 'BU']]);
m = E.legalMoves(s).find(x => x.k === E.SPRINT && x.m === sq('e6') && x.t === sq('g7'));
ok(m && m.ns.b.filter(Boolean).length === 2 && m.ns.ncr === 0, 'crawler dies eating a burster on its second jump');
// The count of awake Crawlers follows hatching, and can be rebuilt for an old saved game
s = pos([['e1', W, 'K'], ['e8', B, 'K'], ['e4', W, 'P', 'CR'], ['d5', B, 'P']]);
eq(find(E.legalMoves(s), 'e4', 'd5').ns.ncr, 1, 'hatching counts a crawler');
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['d4', W, 'CR']], B); delete s.ncr;
ok(typeof E.fix === 'function' && E.inCheck(E.fix(s), B), 'fix() rebuilds the crawler count on a saved game');

// Burster: the capturer dies too
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'N', 'BU'], ['d8', B, 'Q']], B);
ms = E.legalMoves(s); m = find(ms, 'd8', 'd4');
ok(m && m.ns.b[sq('d4')] === null && !m.ns.b.some(p => p && p.t === 'Q'), 'burster takes its killer with it');
// King cannot take a Burster
s = pos([['e1', W, 'K'], ['e5', B, 'K'], ['d4', W, 'N', 'BU']], B);
ok(!find(E.legalMoves(s), 'e5', 'd4'), 'king cannot capture a burster');
// Crawler that eats a Burster dies and gets no second jump
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR'], ['e6', B, 'N', 'BU']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d4') && (x.t === sq('e6') || x.m === sq('e6')));
ok(ms.length === 1 && ms[0].k === E.NORMAL && ms[0].ns.b[sq('e6')] === null && !ms[0].ns.b.some(p => p && p.t === 'CR'), 'crawler dies eating a burster');

// Spitter: wakes on its first capture, then kills from range without moving
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['a1', W, 'R', 'SP'], ['a6', B, 'P']]);
m = find(E.legalMoves(s), 'a1', 'a6');
ok(m && m.ns.b[sq('a6')].t === 'SP', 'spitter wakes on capture');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'SP'], ['d7', B, 'P'], ['h4', B, 'P'], ['d2', B, 'N'], ['b4', W, 'P'], ['a4', B, 'P']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d4'));
m = find(ms, 'd4', 'd7');
ok(m && m.k === E.SHOOT && m.ns.b[sq('d4')].t === 'SP' && m.ns.b[sq('d7')] === null, 'spitter kills 3 away and stays put');
ok(!find(ms, 'd4', 'h4'), 'spitter cannot reach 4 away');
ok(find(ms, 'd4', 'd2').k === E.SHOOT, 'spitter kills 2 away');
ok(!find(ms, 'd4', 'a4'), 'spitter cannot spit through a piece');
ok(find(ms, 'd4', 'g4') && find(ms, 'd4', 'g4').k === E.NORMAL && !find(ms, 'd4', 'h4'), 'spitter slides like a rook but never onto a piece');
s = pos([['a1', W, 'K'], ['e7', B, 'K'], ['e4', W, 'SP']], B);
ok(E.inCheck(s, B), 'spitter checks from 3 away');
s = pos([['a1', W, 'K'], ['e8', B, 'K'], ['e4', W, 'SP']], B);
ok(!E.inCheck(s, B), 'spitter does not check from 4 away');
// Spitter kills a Burster safely
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d5', W, 'N', 'BU'], ['d7', B, 'SP']], B);
m = find(E.legalMoves(s), 'd7', 'd5');
ok(m && m.k === E.SHOOT && m.ns.b[sq('d7')].t === 'SP' && m.ns.b[sq('d5')] === null, 'spitter kills a burster from range and lives');

// Wraith: rises on its home square, once
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['f4', W, 'B', 'WR', 'c1'], ['f8', B, 'R']], B);
m = find(E.legalMoves(s), 'f8', 'f4');
ok(m && m.ns.b[sq('c1')] && m.ns.b[sq('c1')].t === 'WR' && m.ns.b[sq('c1')].c === W, 'wraith rises at home');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['f4', W, 'B', 'WR', 'c1'], ['c1', W, 'R'], ['f8', B, 'R']], B);
m = find(E.legalMoves(s), 'f8', 'f4');
ok(m && m.ns.b[sq('c1')].t === 'R' && !m.ns.b.some(p => p && p.t === 'WR'), 'no rising when home is taken');
// Wraith passes through pieces
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['c1', W, 'WR'], ['d2', W, 'P'], ['e3', B, 'P'], ['g5', B, 'R']]);
ms = E.legalMoves(s).filter(x => x.f === sq('c1'));
ok(find(ms, 'c1', 'e3') && find(ms, 'c1', 'g5') && find(ms, 'c1', 'f4') && find(ms, 'c1', 'h6') && !find(ms, 'c1', 'd2'), 'wraith moves and eats through pieces');
s = pos([['a1', W, 'K'], ['h6', B, 'K'], ['c1', W, 'WR'], ['d2', W, 'P'], ['g5', B, 'P']], B);
ok(E.inCheck(s, B), 'wraith checks through blockers');
// You may not kill a sleeping Wraith if its rising would check your own king
s = pos([['a1', W, 'K'], ['h6', B, 'K'], ['f4', W, 'B', 'WR', 'c1'], ['g5', B, 'P'], ['e2', W, 'P']], B);
ok(!find(E.legalMoves(s), 'g5', 'f4'), 'capture that raises a checking wraith is illegal');
// A sleeping Wraith that dies in a burst still rises
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['f4', W, 'B', 'WR', 'c1'], ['e5', B, 'N', 'BU']]);
m = find(E.legalMoves(s), 'f4', 'e5');
ok(m && m.ns.b[sq('e5')] === null && m.ns.b[sq('c1')] && m.ns.b[sq('c1')].t === 'WR', 'wraith rises after dying in a burst');

// Weaver: wakes on capture, freezes what it touches
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['b1', W, 'N', 'WV'], ['c3', B, 'P']]);
m = find(E.legalMoves(s), 'b1', 'c3');
ok(m && m.ns.b[sq('c3')].t === 'WV' && m.ns.nwv === 1, 'weaver wakes on capture');
s = pos([['d1', W, 'K'], ['h8', B, 'K'], ['c4', W, 'WV'], ['d5', B, 'R'], ['a8', B, 'R']], B);
ms = E.legalMoves(s);
ok(!ms.some(x => x.f === sq('d5')), 'piece touching a weaver cannot move');
ok(ms.some(x => x.f === sq('a8')), 'piece away from the weaver can move');
ok(!E.inCheck(s, W), 'a stuck rook gives no check');
s = pos([['d1', W, 'K'], ['d5', B, 'K'], ['c4', W, 'WV']], B);
ok(E.legalMoves(s).some(x => x.f === sq('d5')), 'king is not stuck by a weaver');
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['c4', W, 'WV'], ['d5', B, 'WV']], B);
ok(E.legalMoves(s).some(x => x.f === sq('d5')), 'weaver is not stuck by a weaver');
// Killing the Weaver frees its prey
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['c4', W, 'WV'], ['d5', B, 'R'], ['c8', B, 'R']], B);
m = find(E.legalMoves(s), 'c8', 'c4');
ok(m && m.ns.nwv === 0, 'weaver count drops when it dies');

// Broodmother: wakes on capture and lays a Crawler egg where she stood
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d1', W, 'Q', 'BM'], ['d7', B, 'P'], ['c8', B, 'B'], ['b7', B, 'P']]);
m = find(E.legalMoves(s), 'd1', 'd7');
ok(m && m.ns.b[sq('d7')].t === 'BM' && m.ns.b[sq('d1')] && m.ns.b[sq('d1')].t === 'P' && m.ns.b[sq('d1')].h === 'CR', 'broodmother wakes and lays an egg');
n = m.ns; n = { ...n, turn: W };
m = find(E.legalMoves(n), 'd7', 'c8');
ok(m && m.ns.b[sq('d7')].t === 'P' && m.ns.b[sq('d7')].h === 'CR' && m.ns.b[sq('c8')].t === 'BM', 'broodmother lays again');
n = { ...m.ns, turn: W };
m = find(E.legalMoves(n), 'c8', 'b7');
ok(m && m.ns.b[sq('c8')] === null, 'no egg on the far back row');
// Egg laid on the home row can step forward, then double-step
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d1', W, 'P', 'CR']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d1'));
ok(ms.length === 1 && ms[0].t === sq('d2'), 'egg on the back row steps one square');

// En passant by an egg hatches it
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e5', W, 'P', 'CR'], ['d7', B, 'P']], B);
m = find(E.legalMoves(s), 'd7', 'd5');
m = find(E.legalMoves(m.ns), 'e5', 'd6');
ok(m && m.k === E.EP && m.ns.b[sq('d6')].t === 'CR' && m.ns.b[sq('d5')] === null, 'egg hatches on en passant');

// Promotion: a quiet step promotes; a capture on the last row hatches
s = pos([['e1', W, 'K'], ['h6', B, 'K'], ['b7', W, 'P', 'CR'], ['a8', B, 'R']]);
ms = E.legalMoves(s).filter(x => x.f === sq('b7'));
eq(ms.filter(x => x.t === sq('b8') && x.k === E.PROMO).length, 4, 'egg promotes on a quiet step');
ok(ms.filter(x => x.t === sq('a8')).length === 1 && find(ms, 'b7', 'a8').ns.b[sq('a8')].t === 'CR', 'egg hatches when it eats on the last row');

// Castling is blocked while the rook is stuck in a web
s = pos([['e1', W, 'K'], ['h1', W, 'R'], ['e8', B, 'K'], ['g2', B, 'WV']]); s.cr = 1;
ok(!E.legalMoves(s).some(x => x.k === E.CASTLE_K), 'no castling with a stuck rook');


// ---------- promotion to a Crawler ----------
s = pos([['e1', W, 'K'], ['h6', B, 'K'], ['b7', W, 'P']]); s.pc = true;
ms = E.legalMoves(s).filter(x => x.f === sq('b7'));
eq(ms.length, 5, 'a pawn has five promotion choices when crawlers are allowed');
m = ms.find(x => x.p === 'CR');
ok(m && m.ns.b[sq('b8')].t === 'CR' && m.ns.ncr === 1 && m.ns.pc === true, 'a pawn can promote to a crawler');
ok(E.start(null).pc === true && !E.fromFEN('7k/8/8/8/8/8/8/K7 w - - 0 1').pc, 'crawler promotion is on in the game, off for plain-chess counts');

// ---------- Gargoyle ----------
// the first capture only cracks the stone, and the attacker stays put
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['a1', W, 'R', 'GA'], ['a8', B, 'R']], B);
m = find(E.legalMoves(s), 'a8', 'a1');
ok(m && m.k === E.HIT && m.ns.b[sq('a8')] && m.ns.b[sq('a8')].t === 'R' && m.ns.b[sq('a1')].t === 'GA' && m.ns.b[sq('a1')].c === W, 'first capture cracks the gargoyle and the attacker stays');
n = m ? { ...m.ns, turn: B } : s;
m = find(E.legalMoves(n), 'a8', 'a1');
ok(m && m.k === E.NORMAL && m.ns.b[sq('a1')].t === 'R' && m.ns.b[sq('a1')].c === B, 'second capture kills the gargoyle');
s = pos([['e1', W, 'K'], ['a8', B, 'K'], ['a3', W, 'GA']], B);
ok(E.inCheck(s, B), 'awake gargoyle checks along a file');
s = pos([['e1', W, 'K'], ['h6', B, 'K'], ['b7', W, 'P'], ['a8', B, 'R', 'GA'], ['b8', B, 'N']]);
ms = E.legalMoves(s).filter(x => x.f === sq('b7'));
ok(ms.length === 1 && ms[0].k === E.HIT && ms[0].ns.b[sq('b7')].t === 'P' && ms[0].ns.b[sq('a8')].t === 'GA', 'pawn strike on stone does not move or promote');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'CR'], ['d5', B, 'R', 'GA']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.ns.b[sq('e4')].t === 'P' && m.ns.b[sq('e4')].h === 'CR' && m.ns.ncr === 0, 'striking stone does not wake a sleeping crawler');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'SP'], ['d6', B, 'R', 'GA']]);
m = find(E.legalMoves(s), 'd4', 'd6');
ok(m && m.k === E.SHOOT && m.ns.b[sq('d6')].t === 'GA' && m.ns.b[sq('d6')].c === B, 'a spit cracks the gargoyle');
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'CR'], ['e6', B, 'R', 'GA']]);
ms = E.legalMoves(s).filter(x => x.f === sq('d4') && (x.t === sq('e6') || x.m === sq('e6')));
ok(ms.length === 1 && ms[0].k === E.HIT && ms[0].ns.b[sq('d4')].t === 'CR' && ms[0].ns.b[sq('e6')].t === 'GA', 'crawler striking stone on its first jump stays and stops');
s = pos([['a1', W, 'K'], ['h1', B, 'K'], ['d4', W, 'CR'], ['g7', B, 'R', 'GA']]);
m = E.legalMoves(s).find(x => x.k === E.SPRINT && x.m === sq('e6') && x.t === sq('g7'));
ok(m && m.ns.b[sq('e6')] && m.ns.b[sq('e6')].t === 'CR' && m.ns.b[sq('g7')].t === 'GA', 'crawler striking stone on its second jump stays on its first square');
s = pos([['e1', W, 'K'], ['h1', W, 'R', 'GA'], ['e8', B, 'K']]); s.cr = 1;
ok(E.legalMoves(s).some(x => x.k === E.CASTLE_K), 'a stone gargoyle can still castle');
s = pos([['e1', W, 'K'], ['e8', B, 'K'], ['e7', B, 'R', 'GA'], ['e2', W, 'Q']], B);
ok(!E.legalMoves(s).some(x => x.f === sq('e7') && (x.t & 7) !== 4), 'a stone gargoyle is still pinned like a rook');

// ---------- Parasite ----------
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'Q']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.ns.b[sq('e4')] === null && m.ns.b[sq('d5')].t === 'Q' && m.ns.b[sq('d5')].c === W, 'parasite turns the piece it captures');
ok(find(E.legalMoves(s), 'e4', 'e5').ns.b[sq('e5')].h === 'PA', 'parasite stays a parasite on a quiet step');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'N', 'BU']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.ns.b[sq('d5')] && m.ns.b[sq('d5')].c === W && m.ns.b[sq('d5')].h === 'BU', 'parasite turns a burster without a burst');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e5', W, 'P', 'PA'], ['d7', B, 'P']], B);
m = find(E.legalMoves(s), 'd7', 'd5'); m = find(E.legalMoves(m.ns), 'e5', 'd6');
ok(m && m.k === E.EP && m.ns.b[sq('d6')] === null && m.ns.b[sq('e5')] === null && m.ns.b[sq('d5')] && m.ns.b[sq('d5')].c === W && m.ns.b[sq('d5')].t === 'P', 'parasite turns a pawn en passant');
s = pos([['e1', W, 'K'], ['h6', B, 'K'], ['b7', W, 'P', 'PA'], ['a8', B, 'P', 'CR']]);
ms = E.legalMoves(s).filter(x => x.f === sq('b7') && x.t === sq('a8'));
ok(ms.length === 1 && ms[0].ns.b[sq('a8')].t === 'Q' && ms[0].ns.b[sq('a8')].c === W && ms[0].ns.b[sq('b7')] === null, 'a pawn turned on the far row becomes a queen');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'R', 'GA']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.k === E.HIT && m.ns.b[sq('e4')].h === 'PA' && m.ns.b[sq('d5')].t === 'GA' && m.ns.b[sq('d5')].c === B, 'parasite only cracks a stone gargoyle');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'CR']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.ns.b[sq('d5')].t === 'CR' && m.ns.b[sq('d5')].c === W && m.ns.ncr === 1, 'parasite turns an awake crawler');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'B', 'WR', 'c8']]);
m = find(E.legalMoves(s), 'e4', 'd5');
ok(m && m.ns.b[sq('d5')].c === W && m.ns.b[sq('d5')].h === 'WR' && m.ns.b[sq('c8')] === null, 'a turned piece did not die, so no wraith rises');


// ---------- Banshee ----------
// wakes on its first capture, with a scream that throws back every enemy piece touching it
s = pos([['e1', W, 'K'], ['a8', B, 'K'], ['d2', W, 'B', 'BA'], ['f4', B, 'P'], ['g5', B, 'N'], ['f5', B, 'R'], ['e4', B, 'P'], ['g3', W, 'P'], ['e5', B, 'P'], ['d6', B, 'P']]);
m = find(E.legalMoves(s), 'd2', 'f4');
let z = m ? m.ns.b : [];
ok(m && z[sq('f4')].t === 'BA' && z[sq('h6')] && z[sq('h6')].t === 'N' && z[sq('g5')] === null && z[sq('f6')] && z[sq('f6')].t === 'R' && z[sq('d4')] && z[sq('d4')].t === 'P' && z[sq('e4')] === null, 'banshee wakes and throws back the enemy pieces touching it');
ok(m && z[sq('g3')] && z[sq('g3')].c === W, 'the scream leaves its own side alone');
ok(m && z[sq('e5')] && z[sq('e5')].t === 'P' && z[sq('d6')] && z[sq('d6')].t === 'P', 'a piece with no room behind it is not thrown');
// a quiet move screams too, but nothing leaves the board
s = pos([['h3', W, 'K'], ['h8', B, 'K'], ['d4', W, 'BA'], ['a1', B, 'R'], ['b3', B, 'P']]);
m = find(E.legalMoves(s), 'd4', 'b2');
ok(m && m.ns.b[sq('a1')] && m.ns.b[sq('a1')].t === 'R' && m.ns.b[sq('b4')] && m.ns.b[sq('b4')].t === 'P' && m.ns.b[sq('b3')] === null, 'a quiet banshee move screams, and nothing is thrown off the board');
s = pos([['a1', W, 'K'], ['g7', B, 'K'], ['c3', W, 'BA'], ['f7', B, 'P']]);
m = find(E.legalMoves(s), 'c3', 'f6');
ok(m && m.ns.k[1] === sq('g7') && m.ns.b[sq('g7')].t === 'K' && m.ns.b[sq('f7')] && m.ns.b[sq('f7')].t === 'P', 'kings are not thrown, and pawns are not thrown onto an end row');
s = pos([['a1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'BA']], B);
ok(E.inCheck(s, B), 'awake banshee checks along a diagonal');
s = pos([['e1', W, 'K'], ['a8', B, 'K'], ['d2', W, 'BA'], ['f4', B, 'N', 'BU'], ['g5', B, 'R']]);
m = find(E.legalMoves(s), 'd2', 'f4');
ok(m && m.ns.b[sq('f4')] === null && m.ns.b[sq('g5')] && m.ns.b[sq('g5')].t === 'R', 'a banshee that dies in a burst does not scream');
s = pos([['e1', W, 'K'], ['a8', B, 'K'], ['d2', W, 'B', 'BA'], ['d4', B, 'P']]);
m = find(E.legalMoves(s), 'd2', 'c3');
ok(m && m.ns.b[sq('c3')].t === 'B' && m.ns.b[sq('d4')] !== null && m.ns.b[sq('e5')] === null, 'a sleeping banshee does not scream');

// ---------- Necromancer ----------
// the dead are remembered by the square they started on
s = E.start(null);
m = find(E.legalMoves(s), 'e2', 'e4'); m = find(E.legalMoves(m.ns), 'd7', 'd5'); m = find(E.legalMoves(m.ns), 'e4', 'd5');
ok(m && Array.isArray(m.ns.gy) && m.ns.gy.length === 1 && m.ns.gy[0] === sq('d7'), 'a captured piece is remembered by its starting square');
// her first capture raises the strongest dead piece that started on her side
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'Q', 'NE'], ['d7', B, 'P']]); s.gy = [sq('b2'), sq('a1'), sq('c1'), sq('a8')];
m = find(E.legalMoves(s), 'd4', 'd7');
ok(m && m.ns.b[sq('d7')].t === 'NE' && m.ns.b[sq('a1')] && m.ns.b[sq('a1')].t === 'R' && m.ns.b[sq('a1')].c === W && !m.ns.b[sq('a1')].h, 'necromancer raises the strongest dead piece on its starting square');
ok(m && m.ns.gy.length === 3 && m.ns.gy.indexOf(sq('a1')) < 0 && m.ns.b[sq('a8')] === null, 'the raised piece leaves the dead, and the other side stays dead');
// a blocked starting square is skipped for the next strongest
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'Q', 'NE'], ['d7', B, 'P'], ['a1', W, 'N']]); s.gy = [sq('b2'), sq('a1'), sq('c1')];
m = find(E.legalMoves(s), 'd4', 'd7');
ok(m && m.ns.b[sq('c1')] && m.ns.b[sq('c1')].t === 'B' && m.ns.b[sq('a1')].t === 'N', 'a blocked starting square is skipped for the next strongest');
// with nobody to raise she stays asleep and keeps her power
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'Q', 'NE'], ['d7', B, 'P'], ['c7', B, 'P']]); s.gy = [sq('a8')];
m = find(E.legalMoves(s), 'd4', 'd7');
ok(m && m.ns.b[sq('d7')].t === 'Q' && m.ns.b[sq('d7')].h === 'NE', 'with nobody to raise she stays asleep');
// once awake she moves and checks like a queen and raises nobody else
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'NE'], ['d7', B, 'P']]); s.gy = [sq('a1')];
m = find(E.legalMoves(s), 'd4', 'd7');
ok(m && m.ns.b[sq('a1')] === null && E.inCheck(pos([['e1', W, 'K'], ['h8', B, 'K'], ['d4', W, 'NE']], B), B), 'an awake necromancer raises nobody else and checks like a queen');
// a Wraith that rises is not among the dead; when the Wraith itself dies, it is
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['f4', W, 'B', 'WR', 'c1'], ['f8', B, 'R']], B);
m = find(E.legalMoves(s), 'f8', 'f4');
ok(m && m.ns.gy.length === 0, 'a risen wraith is not among the dead');
n = m ? { ...m.ns, turn: B } : s; n.b = n.b.slice(); n.b[sq('c8')] = E.mk(99, B, 'R'); 
m = find(E.legalMoves(n), 'c8', 'c1');
ok(m && m.ns.gy.length === 1 && m.ns.gy[0] === sq('c1'), 'a wraith that dies is remembered');
// a piece a Parasite turned is not dead
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['e4', W, 'P', 'PA'], ['d5', B, 'Q']]);
ok(find(E.legalMoves(s), 'e4', 'd5').ns.gy.length === 0, 'a turned piece is not among the dead');


// ---------- Lich ----------
// smothered mate on h1; the king's starting square e1 is empty and safe, so the Lich rises there
const smother = extra => pos([['h1', W, 'K', 'LI'], ['g1', W, 'R'], ['g2', W, 'P'], ['h2', W, 'P'], ['a8', B, 'K'], ['e4', B, 'N']].concat(extra || []), B);
s = smother(); m = find(E.legalMoves(s), 'e4', 'f2');
ms = m ? E.legalMoves(m.ns) : [];
ok(m && E.inCheck(m.ns, W) && ms.length === 1 && ms[0].k === E.LICH && ms[0].f === sq('h1') && ms[0].t === sq('e1'), 'a checkmated lich has exactly one move: rising on its starting square');
n = ms.length ? ms[0].ns : s;
ok(ms.length === 1 && n.b[sq('e1')] && n.b[sq('e1')].t === 'K' && n.b[sq('e1')].h === 'LX' && n.b[sq('h1')] === null && n.k[0] === sq('e1') && n.turn === B && !E.inCheck(n, W), 'the risen lich stands on its starting square, out of check, and the game goes on');
// the same mate against a plain king is final
s = pos([['h1', W, 'K'], ['g1', W, 'R'], ['g2', W, 'P'], ['h2', W, 'P'], ['a8', B, 'K'], ['e4', B, 'N']], B);
m = find(E.legalMoves(s), 'e4', 'f2');
eq(E.legalMoves(m.ns).length, 0, 'a plain king has no second life');
// no rising if the starting square is attacked, or taken
s = smother([['a5', B, 'B']]); m = find(E.legalMoves(s), 'e4', 'f2');
eq(E.legalMoves(m.ns).length, 0, 'a lich cannot rise onto an attacked starting square');
s = smother([['e1', W, 'N']]); m = find(E.legalMoves(s), 'e4', 'f2');
eq(E.legalMoves(m.ns).length, 0, 'a lich cannot rise onto a taken starting square');
// no rising for a lich checkmated on its starting square
s = pos([['e1', W, 'K', 'LI'], ['d2', W, 'P'], ['e2', W, 'P'], ['f2', W, 'P'], ['h8', B, 'K'], ['a8', B, 'R']], B);
m = find(E.legalMoves(s), 'a8', 'a1');
ok(m && E.inCheck(m.ns, W) && E.legalMoves(m.ns).length === 0, 'a lich mated on its starting square stays dead');
// a spent lich has no further life
s = pos([['h1', W, 'K', 'LX'], ['g1', W, 'R'], ['g2', W, 'P'], ['h2', W, 'P'], ['a8', B, 'K'], ['e4', B, 'N']], B);
m = find(E.legalMoves(s), 'e4', 'f2');
eq(E.legalMoves(m.ns).length, 0, 'a lich rises only once');
// while it has ordinary moves, or is merely stalemated, nothing special happens
s = pos([['h1', W, 'K', 'LI'], ['a8', B, 'K'], ['g3', B, 'Q']]);
ok(!E.inCheck(s, W) && E.legalMoves(s).length === 0, 'a stalemated lich does not rise');
s = pos([['h1', W, 'K', 'LI'], ['a8', B, 'K'], ['h8', B, 'R']]);
ok(E.inCheck(s, W) && !E.legalMoves(s).some(x => x.k === E.LICH), 'a lich that can still move does not rise');
// the computer plays the rising when it is the only move
s = smother(); m = find(E.legalMoves(s), 'e4', 'f2');
r = E.think(m.ns, { depth: 2, ms: 1000, qd: 2, noise: 0 });
ok(r && r.k === E.LICH && r.t === sq('e1'), 'the computer lets its lich rise');

// ---------- 3. cross-check attack detection against a slow version ----------
function clear(b, a, c) {
  const df = Math.sign((c & 7) - (a & 7)), dr = Math.sign((c >> 3) - (a >> 3));
  let f = (a & 7) + df, r = (a >> 3) + dr;
  while (f !== (c & 7) || r !== (c >> 3)) { if (b[r * 8 + f]) return false; f += df; r += dr; }
  return true;
}
function attackedSlow(st, target, by) {
  for (let q = 0; q < 64; q++) {
    const p = st.b[q];
    if (!p || p.c !== by || q === target || E.frozen(st, q)) continue;
    const df = (target & 7) - (q & 7), dr = (target >> 3) - (q >> 3), a = Math.abs(df), c = Math.abs(dr);
    const diag = a === c, line = (df === 0) !== (dr === 0);
    switch (p.t) {
      case 'P': if (dr === (by === W ? 1 : -1) && a === 1) return true; break;
      case 'N': case 'WV': if ((a === 1 && c === 2) || (a === 2 && c === 1)) return true; break;
      case 'CR':
        if ((a === 1 && c === 2) || (a === 2 && c === 1)) return true;
        for (const x of E.KN[q]) {
          const px = st.b[x];
          if (px && (px.c === by || px.h === 'BU')) continue; // a Burster, in a knight (rules 1) or a pawn (rules 2)
          if (E.KN[x].includes(target)) return true;
        }
        break;
      case 'K': if (Math.max(a, c) === 1) return true; break;
      case 'B': case 'BA': if (diag && clear(st.b, q, target)) return true; break;
      case 'R': case 'GA': if (line && clear(st.b, q, target)) return true; break;
      case 'Q': case 'BM': case 'NE': if ((diag || line) && clear(st.b, q, target)) return true; break;
      case 'WR': if (diag) return true; break;
      case 'SP': if (line && Math.max(a, c) <= 3 && clear(st.b, q, target)) return true; break;
    }
  }
  return false;
}

// ---------- 4. random games with random creatures ----------
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function randomHosts(rv) {
  const h = {};
  for (const c of [W, B]) {
    const r1 = c === W ? 0 : 56, r2 = c === W ? 8 : 48;
    const crFile = Math.floor(rnd() * 8), paFile = (crFile + 1 + Math.floor(rnd() * 7)) % 8;
    if (rnd() < 0.8) h[r2 + crFile] = 'CR';
    if (rnd() < 0.8) h[r2 + paFile] = 'PA';
    const wrFirst = rnd() < 0.5;
    if (rnd() < 0.8) h[r1 + (wrFirst ? 2 : 5)] = 'WR';
    if (rnd() < 0.8) h[r1 + (wrFirst ? 5 : 2)] = 'BA';
    const spFirst = rnd() < 0.5;
    if (rnd() < 0.8) h[r1 + (spFirst ? 0 : 7)] = 'SP';
    if (rnd() < 0.8) h[r1 + (spFirst ? 7 : 0)] = 'GA';
    const wvFirst = rnd() < 0.5;
    if (rnd() < 0.8) h[r1 + (wvFirst ? 1 : 6)] = 'WV';
    if (rnd() < 0.8) h[r1 + (wvFirst ? 6 : 1)] = 'BU';
    if (rnd() < 0.8) h[r1 + 3] = rnd() < 0.5 ? 'BM' : 'NE';
    if (rnd() < 0.8) h[r1 + 4] = 'LI';
  }
  return rv === 2 ? E.rehost(h, 1, 2) : h; // rules 2: the Crawler and the Burster trade places
}
function invariants(st, label) {
  let kings = [0, 0], wv = 0, crw = 0; const ids = new Set();
  for (let q = 0; q < 64; q++) {
    const p = st.b[q]; if (!p) continue;
    if (ids.has(p.id)) return label + ': duplicate id ' + p.id;
    ids.add(p.id);
    if (p.t === 'K') { kings[p.c]++; if (st.k[p.c] !== q) return label + ': king square out of date'; }
    if (p.t === 'WV') wv++;
    if (p.t === 'CR') crw++;
    if (p.t === 'P' && (q >> 3) === (p.c === W ? 7 : 0)) return label + ': pawn on the last row at ' + nm(q);
    if (p.h && E.hostOf(st.rv)[p.h] !== p.t && !(p.h === 'LX' && p.t === 'K')) return label + ': host mismatch at ' + nm(q);
  }
  if (kings[0] !== 1 || kings[1] !== 1) return label + ': king count ' + kings;
  if (wv !== st.nwv) return label + ': weaver count ' + wv + ' vs ' + st.nwv;
  if (crw !== st.ncr) return label + ': crawler count ' + crw + ' vs ' + st.ncr;
  if (!Array.isArray(st.gy)) return label + ': the dead are not being remembered';
  if (st.gy.some(hm => st.gy.indexOf(hm) !== st.gy.lastIndexOf(hm))) return label + ': a starting square is among the dead twice';
  if (E.attacked(st, st.k[1 - st.turn], st.turn)) return label + ': side not to move is in check';
  return null;
}
function randomGames(rv) {
let games = 0, plies = 0, mates = 0, woke = {}, slowMismatch = 0, invErr = null;
for (let g = 0; g < 300 && !invErr; g++) {
  let st = E.start(randomHosts(rv), rv);
  for (let ply = 0; ply < 220; ply++) {
    invErr = invariants(st, 'game ' + g + ' ply ' + ply) || (st.rv !== rv ? 'game ' + g + ': the rules changed mid-game' : null);
    if (invErr) break;
    if (ply % 7 === 0) {
      for (let q = 0; q < 64; q += 3) for (const by of [W, B]) {
        if (st.b[q] && st.b[q].c === by) continue;
        if (E.attacked(st, q, by) !== attackedSlow(st, q, by)) slowMismatch++;
      }
    }
    const lm = E.legalMoves(st);
    if (!lm.length) { if (E.inCheck(st, st.turn)) mates++; break; }
    // lean toward captures so creatures wake up
    const caps = lm.filter(x => x.cap || x.cap2);
    const pick = caps.length && rnd() < 0.6 ? caps[Math.floor(rnd() * caps.length)] : lm[Math.floor(rnd() * lm.length)];
    const log = [];
    const ns = E.make(st, pick, log);
    if (E.key(ns) !== E.key(pick.ns)) { invErr = 'make() not repeatable'; break; }
    for (const ev of log) woke[ev.e + (ev.t ? ':' + ev.t : '')] = (woke[ev.e + (ev.t ? ':' + ev.t : '')] || 0) + 1;
    if (pick.cap && pick.cap2) woke.double = (woke.double || 0) + 1;
    st = ns; plies++;
  }
  games++;
}
  return { games, plies, mates, woke, slowMismatch, invErr };
}
for (const rv of [1, 2]) {
  const tag = rv === 1 ? '' : ' (rules 2)', g4 = randomGames(rv);
  ok(!g4.invErr, 'random games keep the board sane' + tag + (g4.invErr ? ' -> ' + g4.invErr : ''));
  eq(g4.slowMismatch, 0, 'fast and slow attack detection agree' + tag);
  console.log('random games' + tag + ': ' + g4.games + ', plies: ' + g4.plies + ', checkmates: ' + g4.mates);
  console.log('events seen' + tag + ': ' + JSON.stringify(g4.woke));
  const needs = ['wake:CR', 'wake:SP', 'wake:WV', 'wake:BM', 'rise', 'burst', 'spit', 'egg', 'double', 'crack', 'turn', 'scream', 'raise', 'wake:BA', 'wake:NE', 'lich'];
  if (rv === 2) needs.splice(needs.indexOf('raise'), 1, 'thrall:P', 'thrall:N', 'thrall:B', 'thrall:R', 'thrall:Q'); // the Necromancer turns what she captures instead of raising her own
  for (const need of needs) ok(g4.woke[need] > 0, 'random games exercised ' + need + tag);
}

// ---------- 5. the computer plays full games against itself ----------
let aiErr = null, aiPlies = 0, results = {}, t0 = Date.now(), totalNodes = 0, thinkMs = 0;
for (let g = 0; g < 12 && !aiErr; g++) {
  const rv = g < 6 ? 1 : 2;   // six games under each rule set
  let st = E.start(randomHosts(rv), rv);
  let outcome = 'unfinished';
  for (let ply = 0; ply < 160; ply++) {
    const lm = E.legalMoves(st);
    if (!lm.length) { outcome = E.inCheck(st, st.turn) ? 'mate' : 'stalemate'; break; }
    if (st.half >= 100 || E.bare(st)) { outcome = 'draw'; break; }
    const a = Date.now();
    const r = E.think(st, { depth: 2, ms: 400, qd: 3, noise: 10, random: rnd });
    thinkMs += Date.now() - a; totalNodes += r.nodes;
    const mvv = lm.find(x => x.f === r.f && x.t === r.t && x.k === r.k && x.m === r.m && x.p === r.p);
    if (!mvv) { aiErr = 'computer chose an illegal move in game ' + g; break; }
    st = mvv.ns; aiPlies++;
    aiErr = invariants(st, 'ai game ' + g + ' ply ' + ply);
    if (aiErr) break;
  }
  results[outcome] = (results[outcome] || 0) + 1;
}
ok(!aiErr, 'computer self-play' + (aiErr ? ' -> ' + aiErr : ''));
console.log('self-play: ' + aiPlies + ' plies, results ' + JSON.stringify(results) + ', ' + Math.round(totalNodes / Math.max(1, thinkMs) * 1000) + ' nodes/sec');

// The computer should take a free queen, and should not eat a Burster with its queen.
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d1', W, 'R'], ['d8', B, 'Q'], ['a7', B, 'P']]);
r = E.think(s, { depth: 3, ms: 2000, qd: 4, noise: 0 });
ok(r.f === sq('d1') && r.t === sq('d8'), 'computer takes a free queen');
s = pos([['e1', W, 'K'], ['h8', B, 'K'], ['d1', W, 'Q'], ['d5', B, 'N', 'BU'], ['a7', B, 'P'], ['a2', W, 'P']]);
r = E.think(s, { depth: 3, ms: 2000, qd: 4, noise: 0 });
ok(!(r.f === sq('d1') && r.t === sq('d5')), 'computer does not feed its queen to a burster');
// The computer takes a queen that is two jumps away
s = pos([['a1', W, 'K'], ['a8', B, 'K'], ['d4', W, 'CR'], ['g7', B, 'Q'], ['h2', W, 'P'], ['b7', B, 'P']]);
r = E.think(s, { depth: 2, ms: 2000, qd: 3, noise: 0 });
m = E.legalMoves(s).find(x => x.f === r.f && x.t === r.t && x.k === r.k && x.m === r.m);
ok(m && !m.ns.b.some(p => p && p.t === 'Q'), 'computer takes a queen two jumps away');
// Mate in one
s = E.fromFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
r = E.think(s, { depth: 3, ms: 2000, qd: 4, noise: 0 });
ok(r.f === sq('d1') && r.t === sq('d8'), 'computer finds mate in one');

console.log('\n' + passed + ' passed, ' + failed + ' failed, ' + (Date.now() - t0) + ' ms in self-play and puzzles');
process.exit(failed ? 1 : 0);
