// Checks for the two-phone game record: seats, setup, moves, and settling two copies. Run: node test/record.test.js
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'src', 'engine.js'));
const R = require(path.join(__dirname, '..', 'src', 'record.js'));
let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } }
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
const sq = n => (n.charCodeAt(0) - 97) + (+n[1] - 1) * 8;
const A = 'alice00001', B = 'bob0000002', C = 'carol00003';
const CODE = 'K7M2QX';

// Add the legal move from one square to another (first match, or the one with the given promotion).
function play(rec, f, t, p) {
  const m = R.replay(rec).legal.find(x => x.f === sq(f) && x.t === sq(t) && (!p || x.p === p));
  return m ? R.addMove(rec, m) : null;
}
function line(rec, moves) { for (const [f, t] of moves) { rec = play(rec, f, t); if (!rec) throw new Error('not legal: ' + f + t); } return rec; }
// A game both players have joined and readied, with the given armies.
function started(paleHosts, darkHosts) {
  let r = R.claim(R.create(CODE, A, 1), B);
  r = R.setHosts(r, 0, paleHosts || {}); r = R.setHosts(r, 1, darkHosts || {});
  return R.setReady(R.setReady(r, 0, true), 1, true);
}

// ---------- codes ----------
ok(R.ALPHABET === 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', 'the alphabet leaves out the look-alikes');
let shape = true;
for (let i = 0; i < 300; i++) if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(R.code())) shape = false;
ok(shape, 'a code is 6 characters of the alphabet');
eq(R.code(() => 0), 'AAAAAA', 'code uses the random source it is given (low end)');
eq(R.code(() => 0.9999), '999999', 'code uses the random source it is given (high end)');
eq(R.cleanCode('k7m-2qx '), 'K7M2QX', 'cleanCode: lower case, a dash and a space');
eq(R.cleanCode('https://vibeswag27.github.io/Chess-mod/#g-K7M2QX'), 'K7M2QX', 'cleanCode: an invite link');
eq(R.cleanCode('Join my game: https://vibeswag27.github.io/Chess-mod/?v=1796657570#g-k7m2qx'), 'K7M2QX', 'cleanCode: a link inside a message, with a build number');
eq(R.cleanCode('ABC'), null, 'cleanCode: too short');
eq(R.cleanCode('K7M2QXA'), null, 'cleanCode: too long');
eq(R.cleanCode(''), null, 'cleanCode: empty');
eq(R.cleanCode(undefined), null, 'cleanCode: nothing at all');
eq(R.cleanCode('K7M 2QO'), null, 'cleanCode: a letter that is never in a code is not guessed at');

// ---------- seats ----------
let r = R.create(CODE, A, 1);
eq(r, { v: 1, code: CODE, n: 1, pale: A, dark: null, hosts: [{}, {}], ready: [false, false], sv: [0, 0], moves: [], end: null }, 'create: a fresh record');
ok(R.valid(r), 'a fresh record is valid');
eq([R.seat(r, A), R.seat(r, B)], [0, -1], 'seat: the starter is pale, anyone else has no seat yet');
ok(R.same(R.claim(r, A), r), 'claim: the pale player cannot also take the dark seat');
let rb = R.claim(r, B);
eq([rb.dark, R.seat(rb, B), R.seat(rb, A)], [B, 1, 0], 'claim: the first other player takes the dark seat');
ok(r.dark === null, 'claim leaves the record it was given untouched');
ok(R.same(R.claim(rb, B), rb), 'claim: claiming twice changes nothing');
ok(R.same(R.claim(rb, C), rb) && R.seat(R.claim(rb, C), C) === -1, 'claim: a third player cannot take a seat');

// ---------- setup ----------
let s1 = R.setHosts(rb, 0, { 12: 'CR', 1: 'WV' });
eq([s1.hosts[0], s1.sv, s1.ready], [{ 1: 'WV', 12: 'CR' }, [1, 0], [false, false]], 'setHosts: stores the picks and counts the change');
eq(R.setHosts(rb, 1, { 52: 'CR', 60: 'LI' }).hosts[1], { 52: 'CR', 60: 'LI' }, 'setHosts: the dark side picks on its own squares');
ok(R.same(R.setHosts(rb, 0, { 12: 'WV' }), rb), 'setHosts: a pawn cannot hold a knight\'s creature');
ok(R.same(R.setHosts(rb, 0, { 12: 'CR', 11: 'CR' }), rb), 'setHosts: one of each creature per side');
ok(R.same(R.setHosts(rb, 0, { 52: 'CR' }), rb), 'setHosts: not on the other side\'s squares');
ok(R.same(R.setHosts(rb, 0, { 20: 'CR' }), rb), 'setHosts: not on an empty square');
ok(R.same(R.setHosts(rb, 0, { x: 'CR' }), rb) && R.same(R.setHosts(rb, 0, { 12: 'ZZ' }), rb) && R.same(R.setHosts(rb, 0, null), rb), 'setHosts: nonsense is refused');
ok(R.same(R.setHosts(rb, -1, { 12: 'CR' }), rb), 'setHosts: a watcher has no side to set up');
let s2 = R.setReady(s1, 0, true);
eq([s2.ready, s2.sv, R.started(s2)], [[true, false], [2, 0], false], 'setReady: one side ready is not a start');
eq(R.setHosts(s2, 0, { 12: 'PA' }).ready, [false, false], 'changing a pick takes back your Ready');
let s3 = R.setReady(s2, 1, true);
ok(R.started(s3), 'started: both seats taken and both ready');
ok(!R.started(R.setReady(R.setReady(r, 0, true), 1, true)), 'started: not without a second player');
ok(R.same(R.setHosts(s3, 0, {}), s3) && R.same(R.setReady(s3, 0, false), s3), 'once the game has started the setup is closed');

// ---------- moves ----------
ok(R.addMove(s2, R.replay(s2).legal[0]) === null, 'addMove: no moves before both are ready');
let g = play(s3, 'e2', 'e4');
eq(g.moves, [[12, 28, E.DOUBLE, -1, null]], 'addMove: a legal move is stored as five small values');
ok(s3.moves.length === 0, 'addMove leaves the record it was given untouched');
ok(R.addMove(s3, { f: 12, t: 36, k: 0, m: -1, p: null }) === null, 'addMove: an illegal move is refused');
ok(R.addMove(g, { f: 12, t: 28, k: E.DOUBLE, m: -1, p: null }) === null, 'addMove: not the same side twice');
ok(R.addMove(s3, [12, 28, E.DOUBLE, -1, null]) !== null, 'addMove: also takes the stored form');
ok(R.addMove(s3, null) === null && R.addMove(s3, [1, 2]) === null, 'addMove: nonsense is refused');
eq(R.replay(g).state.b[28] && R.replay(g).state.b[28].t, 'P', 'replay: the pawn is on e4');
eq([R.replay(g).states.length, R.replay(g).over], [2, null], 'replay: one position per move, plus the first');
eq(R.replay(s3).state.b[12].h, 'CR', 'replay: the armies carry their creatures');
eq(R.replay(s3).state.b[1].h, 'WV', 'replay: every pick is on the board');

const mate = line(started(), [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]);
eq(R.replay(mate).over, { type: 'mate', winner: 1 }, 'replay: a short game ends in checkmate, dark wins');
ok(R.addMove(mate, [8, 16, 0, -1, null]) === null, 'addMove: nothing after the game is over');
ok(R.valid(mate), 'a finished game is a valid record');

// A sleeping Crawler wakes on its capture, and its double jump travels in the record
let cr = line(started({ 15: 'CR' }), [['h2', 'h4'], ['g7', 'g5'], ['h4', 'g5'], ['a7', 'a6']]);
eq(R.replay(cr).state.b[sq('g5')].t, 'CR', 'replay: creatures wake during a replayed game');
const jump = R.replay(cr).legal.find(m => m.k === E.SPRINT);
cr = R.addMove(cr, jump);
eq(cr.moves[4], [jump.f, jump.t, E.SPRINT, jump.m, null], 'addMove: a Crawler\'s two jumps keep their middle square');
ok(R.valid(cr) && R.replay(cr).state.b[jump.t].t === 'CR', 'replay: the two jumps land where they were played');

// ---------- resigning and playing again ----------
ok(R.same(R.resign(s2, 0), s2), 'resign: not before the game starts');
const quit = R.resign(g, 0);
eq([quit.end, R.replay(quit).over], [{ why: 'resign', by: 0 }, { type: 'resign', winner: 1 }], 'resign: the other side wins');
ok(R.same(R.resign(quit, 1), quit) && R.same(R.resign(mate, 0), mate), 'resign: not after the game is over');
ok(R.same(R.resign(g, -1), g), 'resign: a watcher cannot resign');
ok(play(quit, 'e7', 'e5') === null, 'addMove: nothing after a resignation');
ok(R.same(R.rematch(g), g), 'rematch: not while the game is still going');
const again = R.rematch(R.resign(line(started({ 12: 'CR' }, { 57: 'WV' }), [['e2', 'e4']]), 1));
// A rematch is a new game, so it moves on to the newest rules: under them the pawn's Crawler is written as a Burster.
eq(again, { v: 2, rules: 2, code: CODE, n: 2, pale: B, dark: A, hosts: [{ 1: 'WV' }, { 52: 'BU' }], ready: [false, false], sv: [0, 0], moves: [], end: null },
  'rematch: next game number, seats swapped, each player keeps their army on their new side');
ok(R.valid(again), 'a rematch record is valid');

// ---------- what counts as a record ----------
[null, undefined, 'x', 5, [], true].forEach(x => ok(!R.valid(x), 'valid: ' + JSON.stringify(x) + ' is not a record'));
const bad = (change, name) => { const c = JSON.parse(JSON.stringify(g)); change(c); ok(!R.valid(c), 'valid: ' + name); };
bad(c => { c.v = 2; }, 'wrong version');
bad(c => { c.code = 'k7m2qx'; }, 'a code not in the alphabet');
bad(c => { c.code = 'K7M2Q'; }, 'a short code');
bad(c => { c.n = 0; }, 'game number zero');
bad(c => { c.n = 1.5; }, 'a game number that is not whole');
bad(c => { c.pale = ''; }, 'no pale player');
bad(c => { c.pale = '<img src=x>'; }, 'a player id with markup in it');
bad(c => { c.dark = c.pale; }, 'one player in both seats');
bad(c => { c.hosts = [{}]; }, 'one army missing');
bad(c => { c.hosts[0] = { 12: 'WV' }; }, 'an army that breaks the setup rules');
bad(c => { c.ready = [true, 'yes']; }, 'ready that is not yes or no');
bad(c => { c.sv = [1, -1]; }, 'a negative change count');
bad(c => { c.moves = 'e2e4'; }, 'moves that are not a list');
bad(c => { c.moves = [[12, 36, 0, -1, null]]; }, 'moves that do not replay');
bad(c => { c.moves = [[12, 28, 1, -1]]; }, 'a move with a value missing');
bad(c => { c.moves = [[12, 28, 1, -1, 'K']]; }, 'a promotion to a king');
bad(c => { c.moves.push([12.5, 28, 1, -1, null]); }, 'a square that is not whole');
bad(c => { c.ready = [true, false]; }, 'moves in a game that never started');
bad(c => { c.end = { why: 'rage', by: 0 }; }, 'an ending this game does not know');
bad(c => { c.end = { why: 'resign', by: 2 }; }, 'a resignation by nobody');
const afterMate = JSON.parse(JSON.stringify(mate)); afterMate.moves.push([8, 16, 0, -1, null]);
ok(!R.valid(afterMate), 'valid: moves after checkmate');

// A long legal game, to check the 600-move ceiling and that replaying stays quick. Built so that it cannot
// end early: no captures, no checks, no position a third time, a pawn step before fifty quiet moves are up.
function longGame(seed) {
  let x = seed, st = E.start({});
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const moves = [], seen = {}; seen[E.key(st)] = 1;
  while (moves.length < R.MAX_MOVES + 1) {
    const legal = E.legalMoves(st).filter(m => !m.cap && (m.k === E.NORMAL || m.k === E.DOUBLE));
    const pawn = legal.filter(m => st.b[m.f].t === 'P'), piece = legal.filter(m => st.b[m.f].t !== 'P' && st.b[m.f].t !== 'K');
    const pool = st.half >= 80 ? pawn : (piece.length ? piece : legal);
    let pick = null;
    for (let tries = 0; tries < 60 && !pick; tries++) {
      const m = pool[Math.floor(rnd() * pool.length)];
      if (m && (seen[E.key(m.ns)] || 0) < 2 && !E.inCheck(m.ns, m.ns.turn) && E.legalMoves(m.ns).length) pick = m;
    }
    if (!pick) return null;
    moves.push([pick.f, pick.t, pick.k, pick.m, pick.p]); st = pick.ns; seen[E.key(st)] = (seen[E.key(st)] || 0) + 1;
  }
  return Object.assign({}, started(), { moves });
}
let long = null;
for (let seed = 1; seed < 40 && !long; seed++) long = longGame(seed);
ok(R.MAX_MOVES === 600, 'the ceiling is 600 moves');
ok(!!long, 'found a legal game 600 moves long to test with');
if (long) {
  const full = Object.assign({}, long, { moves: long.moves.slice(0, 600) });
  const t0 = Date.now(); const rep = R.replay(full); const ms = Date.now() - t0;
  ok(rep.ok && rep.states.length === 601, 'replay: 600 moves replay');
  ok(ms < 1500, 'replay: 600 moves take well under two seconds (took ' + ms + ' ms)');
  eq(rep.over, { type: 'long', winner: null }, 'replay: at 600 moves the game is called a draw');
  ok(!R.valid(long), 'valid: a move list over 600 long');
  ok(R.addMove(full, long.moves[600]) === null, 'addMove: no move 601');
  const near = Object.assign({}, long, { moves: long.moves.slice(0, 599) });
  ok(R.replay(near).over === null && R.addMove(near, long.moves[599]) !== null, 'addMove: move 600 itself is fine');
}

// ---------- settling two copies ----------
const both = (a, b) => { const x = R.merge(a, b), y = R.merge(b, a); return R.same(x, y) ? x : null; };
// both sides change their setup at the same moment
const base = rb;
const mineSetup = R.setHosts(R.setHosts(base, 0, { 12: 'CR' }), 0, { 12: 'PA', 4: 'LI' });
const theirSetup = R.setReady(R.setHosts(base, 1, { 57: 'BU' }), 1, true);
let m1 = both(mineSetup, theirSetup);
ok(!!m1, 'merge keeps both sides\' newer setup: same result on both phones');
eq(m1 && [m1.hosts, m1.ready, m1.sv], [[{ 4: 'LI', 12: 'PA' }, { 57: 'BU' }], [false, true], [2, 2]], 'merge keeps both sides\' newer setup');
ok(R.same(R.merge(m1, mineSetup), m1) && R.same(R.merge(m1, theirSetup), m1), 'merge: an older copy changes nothing');
ok(R.same(R.merge(mineSetup, mineSetup), mineSetup), 'merge: a copy of itself changes nothing');
// the longer move list
const two = line(s3, [['e2', 'e4'], ['e7', 'e5']]), three = play(two, 'g1', 'f3');
ok(R.same(both(two, three), three), 'merge prefers the longer move list');
// forked lists
const forkA = play(two, 'g1', 'f3'), forkB = play(two, 'd2', 'd4');
const fork = both(forkA, forkB);
ok(!!fork && (R.same(fork, forkA) || R.same(fork, forkB)), 'merge is the same whichever phone runs it, and picks one whole game');
// a game that has begun beats a late change of mind in setup
const lateChange = R.setHosts(s2, 0, { 12: 'PA' });   // pale un-readies while dark readies and pale's first move is already made elsewhere
ok(R.same(both(lateChange, g), g), 'merge: a game with moves beats a setup copy of the same game');
// a start with no move yet can still be undone by a newer pick
const undone = both(lateChange, s3);
eq(undone && [undone.ready, undone.hosts[0], undone.moves.length], [[false, true], { 12: 'PA' }, 0], 'merge: before the first move, a newer pick still counts');
// resigning beats a move made at the same moment
ok(R.same(both(R.resign(two, 1), three), R.resign(two, 1)), 'merge: a resignation stands even against a longer move list');
// the higher game number
const next = R.rematch(R.resign(three, 0));
ok(R.same(both(three, next), next) && R.same(both(R.resign(three, 0), next), next), 'merge prefers the higher game number');
ok(R.same(both(R.setReady(next, 0, true), three), R.setReady(next, 0, true)), 'merge: an old game with moves does not beat a new game in setup');
// junk
[null, undefined, 'not a record', 42, { v: 1 }, Object.assign({}, g, { moves: [[1, 2, 3, 4, 5]] })].forEach(junk =>
  ok(R.same(R.merge(g, junk), g), 'merge ignores an invalid record: ' + String(JSON.stringify(junk)).slice(0, 40)));
ok(R.same(R.merge(null, g), g) && R.same(R.merge({ junk: true }, g), g), 'merge: with nothing good of my own, theirs is taken');
ok(R.merge(null, 'junk') === null, 'merge: nothing good on either side gives nothing');
ok(R.same(R.merge(g, Object.assign({}, g, { code: 'AAAAAA', moves: g.moves.concat([[52, 36, 1, -1, null]]) })), g), 'merge: a record for another code is ignored');
const extra = Object.assign({ evil: '<script>', big: 'x'.repeat(5000) }, three);
eq(Object.keys(R.merge(two, extra)).sort(), ['code', 'dark', 'end', 'hosts', 'moves', 'n', 'pale', 'ready', 'sv', 'v'], 'merge: only the known parts of a record are kept');
// two claims on the dark seat
const X = 'bbbbbbbb01', Y = 'aaaaaaaa02';
const cx = R.setHosts(R.claim(r, X), 1, { 52: 'CR' });
const cy = R.setHosts(R.setHosts(R.setHosts(R.claim(r, Y), 1, { 57: 'WV' }), 1, { 57: 'BU' }), 1, { 60: 'LI' });
let seatM = both(cx, cy);
eq(seatM && [seatM.dark, seatM.hosts[1]], [Y, { 60: 'LI' }], 'merge settles two claims on the dark seat by smaller id');
const cx3 = R.setHosts(R.setHosts(R.setHosts(R.setHosts(cx, 1, {}), 1, { 52: 'PA' }), 1, {}), 1, { 52: 'CR' });
seatM = both(cx3, cy);
eq(seatM && [seatM.dark, seatM.hosts[1], seatM.sv[1]], [Y, { 60: 'LI' }, 3], 'merge: the seat\'s setup comes from whoever keeps the seat, however busy the other was');
eq(both(r, cx).dark, X, 'merge: a claim beats no claim');

// ---------- two phones in a storm: whatever order copies arrive in, they end up holding the same game ----------
// Each phone does what the app does: it acts on its own copy, sends it whenever it changes, and takes
// whatever merge() makes of a copy it is handed. Copies arrive late, out of order and more than once.
function storm(seed, rules) {
  let x = seed;
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const a = { pid: A, rec: R.create(CODE, A, rules) }, b = { pid: B, rec: null }, air = [];
  const names = (rec, h) => E.rehost(h, 1, R.rules(rec));   // the same picks in the names of that game's rules (a rematch moves a game on to the newest)
  const send = from => air.push({ to: from === a ? b : a, rec: from.rec });
  const hand = (ph, copy) => {
    let m = R.merge(ph.rec, copy);
    if (!m) return;
    if (R.seat(m, ph.pid) < 0 && m.dark === null) m = R.setHosts(R.claim(m, ph.pid), 1, {});
    if (!R.same(m, ph.rec)) { ph.rec = m; send(ph); }
  };
  const act = ph => {
    if (!ph.rec) return;
    const seat = R.seat(ph.rec, ph.pid), now = R.replay(ph.rec);
    let next = ph.rec;
    if (seat < 0) return;
    if (!R.started(ph.rec)) next = rnd() < 0.5 ? R.setReady(ph.rec, seat, rnd() < 0.8) : R.setHosts(ph.rec, seat, rnd() < 0.5 ? {} : names(ph.rec, seat ? { 52: pick(['CR', 'PA']), 60: 'LI' } : { 12: pick(['CR', 'PA']), 1: pick(['WV', 'BU']) }));
    else if (now.over) next = rnd() < 0.5 ? R.rematch(ph.rec) : ph.rec;
    else if (rnd() < 0.03) next = R.resign(ph.rec, seat);
    else if (now.state.turn === seat || rnd() < 0.02) next = R.addMove(ph.rec, pick(now.legal)) || ph.rec;   // now and then a phone moves out of turn
    if (!R.same(next, ph.rec)) { ph.rec = next; send(ph); }
  };
  send(a);
  for (let step = 0; step < 260; step++) {
    const roll = rnd();
    if (roll < 0.45) act(rnd() < 0.5 ? a : b);
    else if (air.length) {
      const i = Math.floor(rnd() * air.length), msg = air[i];
      if (rnd() < 0.85) air.splice(i, 1);          // otherwise it stays in the air and arrives again later
      if (rnd() < 0.9) hand(msg.to, msg.rec);      // otherwise it is lost
    }
    if ((a.rec && !R.valid(a.rec)) || (b.rec && !R.valid(b.rec))) return 'a phone holds a record that is not valid (step ' + step + ')';
  }
  // The storm passes: everything still in the air lands, and each phone sends its copy once more, as on reconnecting.
  for (let round = 0; round < 50; round++) {
    while (air.length) { const msg = air.shift(); hand(msg.to, msg.rec); }
    if (R.same(a.rec, b.rec)) return '';
    send(a); send(b);
  }
  return 'the phones never agreed: ' + JSON.stringify([a.rec && [a.rec.n, a.rec.moves.length, a.rec.end, a.rec.sv], b.rec && [b.rec.n, b.rec.moves.length, b.rec.end, b.rec.sv]]);
}
let stormy = '', games = 0, longest = 0;
for (let seed = 1; seed <= 400 && !stormy; seed++) { stormy = storm(seed, 1); if (stormy) stormy = 'seed ' + seed + ': ' + stormy; }
ok(!stormy, 'two phones in a storm of late, repeated and lost copies always end up with the same game' + (stormy ? ' (' + stormy + ')' : ''));
for (let seed = 1; seed <= 200 && !stormy; seed++) { stormy = storm(seed, 2); if (stormy) stormy = 'seed ' + seed + ': ' + stormy; }
ok(!stormy, 'and the same for a game begun under the second rules' + (stormy ? ' (' + stormy + ')' : ''));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
