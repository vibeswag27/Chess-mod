/* The record of a two-phone game: who sits where, each side's creatures, and the moves so far.
   It is the whole truth of the game. The position is never sent or stored; it is rebuilt by replaying
   the moves through the rules, so a record is only as good as its moves are legal.
   Nothing in here touches the screen or the network, and nothing changes a record it is given:
   every function hands back a new one (or the same one, untouched, when it refuses).

   A game under the first rules is written in the form the first version of the app wrote, key for key,
   so that version still reads it. A game under later rules is written in a second form, { v: 2, rules, ... },
   which the first version refuses outright; it would otherwise drop the part it does not know and read the
   game as one under the first rules.

     { v: 1, code, n,               n: which game this is under this code (a rematch is n + 1)
       pale, dark,                  player ids; dark is null until a second player arrives
       hosts: [pale's, dark's],     square -> creature, each on its own two rows
       ready: [bool, bool],
       sv: [count, count],          how many times each side has changed its setup; higher is newer
       moves: [[from, to, kind, middle, promotion], ...],
       end: null | { why: 'resign', by: 0 | 1 } }                                                    */
(function (root) {
  'use strict';
  var E = root.Engine || (typeof require === 'function' ? require('./engine.js') : null);

  var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1: nothing to misread
  var MAX_MOVES = 600;
  var CODE_RE = new RegExp('^[' + ALPHABET + ']{6}$');
  var PID_RE = /^[A-Za-z0-9]{8,32}$/;
  var PROMOTE = { Q: 1, R: 1, B: 1, N: 1, CR: 1 };
  var FIRST = E.start(null); // the plain starting position, for "what stands on this square at the start"

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function whole(x, lo, hi) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x && x >= lo && x <= hi; }

  // ---------- codes ----------
  function code(rnd) {
    var out = '', n = ALPHABET.length, i;
    if (!rnd && root.crypto && root.crypto.getRandomValues) {
      var buf = new Uint32Array(6); root.crypto.getRandomValues(buf);
      for (i = 0; i < 6; i++) out += ALPHABET.charAt(buf[i] % n);
      return out;
    }
    rnd = rnd || Math.random;
    for (i = 0; i < 6; i++) out += ALPHABET.charAt(Math.min(n - 1, Math.floor(rnd() * n)));
    return out;
  }
  // What a person typed or pasted -> a code, or null. Takes "k7m-2qx", and a whole invite link.
  function cleanCode(text) {
    if (typeof text !== 'string') return null;
    var link = /#g-([^\s#?&\/]*)/i.exec(text), raw = (link ? link[1] : text).toUpperCase(), out = '';
    for (var i = 0; i < raw.length; i++) if (ALPHABET.indexOf(raw.charAt(i)) >= 0) out += raw.charAt(i);
    return out.length === 6 ? out : null;
  }

  // ---------- making and reading ----------
  function make(rules, code, n, pale, dark, hosts, ready, sv, moves, end) {
    return rules === 1
      ? { v: 1, code: code, n: n, pale: pale, dark: dark, hosts: hosts, ready: ready, sv: sv, moves: moves, end: end }
      : { v: 2, rules: rules, code: code, n: n, pale: pale, dark: dark, hosts: hosts, ready: ready, sv: sv, moves: moves, end: end };
  }
  // The rule set a record's game is played under (see engine.js).
  function rulesOf(rec) { return rec.v === 2 ? rec.rules : 1; }
  function copyHosts(h) { var o = {}; for (var k in h) if (own(h, k)) o[k] = h[k]; return o; }
  function copy(r) {
    return make(rulesOf(r), r.code, r.n, r.pale, r.dark, [copyHosts(r.hosts[0]), copyHosts(r.hosts[1])], [r.ready[0], r.ready[1]], [r.sv[0], r.sv[1]],
      r.moves.map(function (m) { return [m[0], m[1], m[2], m[3], m[4]]; }), r.end ? { why: r.end.why, by: r.end.by } : null);
  }
  // A new game, under the newest rules unless an earlier rule set is asked for.
  function create(code, pid, rules) { return make(whole(rules, 1, E.RULES) ? rules : E.RULES, code, 1, pid, null, [{}, {}], [false, false], [0, 0], [], null); }
  function seat(rec, pid) { return pid === rec.pale ? 0 : (pid === rec.dark ? 1 : -1); }
  function claim(rec, pid) {
    if (rec.dark !== null || pid === rec.pale || !PID_RE.test(String(pid))) return rec;
    var out = copy(rec); out.dark = pid; return out;
  }
  function started(rec) { return !!rec.dark && rec.ready[0] === true && rec.ready[1] === true; }

  // One side's picks, checked: its own two rows, a creature the piece there can hold under these rules, one of each. null if not.
  function cleanHosts(side, hosts, rules) {
    if (!hosts || typeof hosts !== 'object' || Array.isArray(hosts)) return null;
    var keys = Object.keys(hosts), out = {}, seen = {}, table = E.hostOf(rules);
    if (keys.length > 16) return null;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], q = +k, h = hosts[k];
      if (!/^\d{1,2}$/.test(k) || String(q) !== k) return null;
      if (side === 0 ? q > 15 : (q < 48 || q > 63)) return null;
      if (typeof h !== 'string' || !own(table, h) || table[h] !== FIRST.b[q].t || seen[h]) return null;
      seen[h] = true; out[q] = h;
    }
    return out;
  }
  function setHosts(rec, side, hosts) {
    if ((side !== 0 && side !== 1) || started(rec)) return rec;
    var clean = cleanHosts(side, hosts, rulesOf(rec));
    if (!clean) return rec;
    var out = copy(rec); out.hosts[side] = clean; out.ready[side] = false; out.sv[side]++; return out;
  }
  function setReady(rec, side, on) {
    if ((side !== 0 && side !== 1) || started(rec)) return rec;
    var out = copy(rec); out.ready[side] = !!on; out.sv[side]++; return out;
  }

  // ---------- replaying ----------
  function find(legal, t) {
    for (var i = 0; i < legal.length; i++) { var m = legal[i]; if (m.f === t[0] && m.t === t[1] && m.k === t[2] && m.m === t[3] && m.p === t[4]) return m; }
    return null;
  }
  function boardOver(st, legal, seen, plies) {
    if (!legal.length) return E.inCheck(st, st.turn) ? { type: 'mate', winner: 1 - st.turn } : { type: 'stalemate', winner: null };
    if (st.half >= 100) return { type: 'fifty', winner: null };
    if (seen >= 3) return { type: 'repeat', winner: null };
    if (E.bare(st)) return { type: 'bare', winner: null };
    if (plies >= MAX_MOVES) return { type: 'long', winner: null };
    return null;
  }
  // -> { ok: false } if some move is not legal where it stands, else
  //    { ok: true, state, states (one per move, plus the first), legal, over: null | { type, winner } }
  function replay(rec) {
    var all = {}, k, i;
    for (k in rec.hosts[0]) if (own(rec.hosts[0], k)) all[k] = rec.hosts[0][k];
    for (k in rec.hosts[1]) if (own(rec.hosts[1], k)) all[k] = rec.hosts[1][k];
    var st = E.start(all, rulesOf(rec)), states = [st], legal = E.legalMoves(st), seen = {}, over = null;
    seen[E.key(st)] = 1;
    for (i = 0; i < rec.moves.length; i++) {
      var m = over ? null : find(legal, rec.moves[i]);
      if (!m) return { ok: false };
      st = m.ns; states.push(st); legal = E.legalMoves(st);
      k = E.key(st); seen[k] = (seen[k] || 0) + 1;
      over = boardOver(st, legal, seen[k], i + 1);
    }
    if (rec.end) {
      if (over) return { ok: false };
      over = { type: 'resign', winner: 1 - rec.end.by };
    }
    return { ok: true, state: st, states: states, legal: legal, over: over };
  }

  // ---------- playing ----------
  // move: one of the engine's moves, or the stored five values. null if the game is not on or the move is not legal.
  function addMove(rec, move) {
    if (!move || !started(rec)) return null;
    var t = Array.isArray(move) ? move : [move.f, move.t, move.k, move.m === undefined ? -1 : move.m, move.p || null];
    if (t.length !== 5) return null;
    var now = replay(rec);
    if (!now.ok || now.over) return null;
    var m = find(now.legal, t);
    if (!m) return null;
    var out = copy(rec); out.moves.push([m.f, m.t, m.k, m.m, m.p]); return out;
  }
  function resign(rec, side) {
    if ((side !== 0 && side !== 1) || !started(rec)) return rec;
    var now = replay(rec);
    if (!now.ok || now.over) return rec;
    var out = copy(rec); out.end = { why: 'resign', by: side }; return out;
  }
  // The next game under the same code: sides swap, and each player keeps their own army on their new side.
  // It is a new game, so it is played under the newest rules, with the armies written in their names.
  function rematch(rec) {
    var now = replay(rec), from = rulesOf(rec);
    if (!now.ok || !now.over) return rec;
    function mirror(h) { var o = {}; for (var k in h) if (own(h, k)) o[+k ^ 56] = h[k]; return E.rehost(o, from, E.RULES); }
    return make(E.RULES, rec.code, rec.n + 1, rec.dark, rec.pale, [mirror(rec.hosts[1]), mirror(rec.hosts[0])], [false, false], [0, 0], [], null);
  }

  // ---------- trusting nothing ----------
  // Anything at all -> a clean record holding only the known parts, or null if it is not a record whose moves replay.
  function normal(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    var rules;
    if (o.v === 1) rules = 1;                                           // the first form: the first rules, whatever else it says
    else if (o.v === 2 && whole(o.rules, 2, E.RULES)) rules = o.rules;  // the second form: rules this version knows
    else return null;
    if (typeof o.code !== 'string' || !CODE_RE.test(o.code) || !whole(o.n, 1, 1e6)) return null;
    if (typeof o.pale !== 'string' || !PID_RE.test(o.pale)) return null;
    if (o.dark !== null && (typeof o.dark !== 'string' || !PID_RE.test(o.dark) || o.dark === o.pale)) return null;
    if (!Array.isArray(o.hosts) || o.hosts.length !== 2) return null;
    var h0 = cleanHosts(0, o.hosts[0], rules), h1 = cleanHosts(1, o.hosts[1], rules);
    if (!h0 || !h1) return null;
    if (!Array.isArray(o.ready) || o.ready.length !== 2 || typeof o.ready[0] !== 'boolean' || typeof o.ready[1] !== 'boolean') return null;
    if (!Array.isArray(o.sv) || o.sv.length !== 2 || !whole(o.sv[0], 0, 1e9) || !whole(o.sv[1], 0, 1e9)) return null;
    if (!Array.isArray(o.moves) || o.moves.length > MAX_MOVES) return null;
    var moves = [], i, m;
    for (i = 0; i < o.moves.length; i++) {
      m = o.moves[i];
      if (!Array.isArray(m) || m.length !== 5 || !whole(m[0], 0, 63) || !whole(m[1], 0, 63) || !whole(m[2], 0, 9) || !whole(m[3], -1, 63)) return null;
      if (m[4] !== null && (typeof m[4] !== 'string' || !own(PROMOTE, m[4]))) return null;
      moves.push([m[0], m[1], m[2], m[3], m[4]]);
    }
    var end = null;
    if (o.end !== null) {
      if (!o.end || typeof o.end !== 'object' || o.end.why !== 'resign' || (o.end.by !== 0 && o.end.by !== 1)) return null;
      end = { why: 'resign', by: o.end.by };
    }
    var rec = make(rules, o.code, o.n, o.pale, o.dark, [h0, h1], [o.ready[0], o.ready[1]], [o.sv[0], o.sv[1]], moves, end);
    if ((moves.length || end) && !started(rec)) return null;
    return replay(rec).ok ? rec : null;
  }
  function valid(o) { return normal(o) !== null; }
  // Does this look like a record from a version of the app after this one? A phone handed one cannot read it and should update.
  function later(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    return whole(o.v, 3, 1e6) || (o.v === 2 && whole(o.rules, E.RULES + 1, 1e6));
  }
  function same(a, b) {
    if (!a || !b) return a === b;
    try { return JSON.stringify(copy(a)) === JSON.stringify(copy(b)); } catch (e) { return false; }
  }

  // ---------- settling two copies ----------
  // Both phones run this on the same two copies and must get the same answer, so every choice below is
  // made from the copies alone, never from which one is "mine".
  function newer(a, b, side) {
    if (a.sv[side] !== b.sv[side]) return a.sv[side] > b.sv[side] ? a : b;
    return JSON.stringify([a.hosts[side], a.ready[side]]) <= JSON.stringify([b.hosts[side], b.ready[side]]) ? a : b;
  }
  // The same unstarted game written under earlier rules.
  function lower(rec, rules) {
    var from = rulesOf(rec);
    return make(rules, rec.code, rec.n, rec.pale, rec.dark, [E.rehost(rec.hosts[0], from, rules), E.rehost(rec.hosts[1], from, rules)],
      [rec.ready[0], rec.ready[1]], [rec.sv[0], rec.sv[1]], [], null);
  }
  function merge(mine, theirs) {
    var a = normal(mine), b = normal(theirs);
    if (!b) return a;
    if (!a) return b;
    if (a.code !== b.code) return a;                      // some other game: not ours to take
    if (a.n !== b.n) return a.n > b.n ? a : b;            // a rematch replaces the game before it
    var ap = a.moves.length > 0 || !!a.end, bp = b.moves.length > 0 || !!b.end;
    if (ap || bp) {
      // Once a move is made the game is whole: one copy wins outright, the one that is further along.
      if (!a.end !== !b.end) return a.end ? a : b;        // a resignation stands
      if (a.moves.length !== b.moves.length) return a.moves.length > b.moves.length ? a : b;
      return JSON.stringify(a) <= JSON.stringify(b) ? a : b;
    }
    // Both still setting up. Two phones on different versions can each have begun this game under different rules
    // (a rematch tapped on both): the earlier rules win, so the phone that has not updated yet is not locked out.
    var ra = rulesOf(a), rb = rulesOf(b);
    if (ra > rb) a = lower(a, rb); else if (rb > ra) b = lower(b, ra);
    if (a.pale !== b.pale) return a.pale < b.pale ? a : b; // two games begun under one code: keep one, whole
    var s0 = newer(a, b, 0), s1, dark;
    if (a.dark && b.dark && a.dark !== b.dark) { s1 = a.dark < b.dark ? a : b; dark = s1.dark; } // two claims: the smaller id keeps the seat and its setup
    else { s1 = newer(a, b, 1); dark = a.dark || b.dark; }
    return make(rulesOf(a), a.code, a.n, a.pale, dark, [s0.hosts[0], s1.hosts[1]], [s0.ready[0], s1.ready[1]], [s0.sv[0], s1.sv[1]], [], null);
  }

  var Record = {
    ALPHABET: ALPHABET, MAX_MOVES: MAX_MOVES, code: code, cleanCode: cleanCode,
    create: create, seat: seat, claim: claim, setHosts: setHosts, setReady: setReady, started: started,
    replay: replay, addMove: addMove, resign: resign, rematch: rematch,
    valid: valid, later: later, rules: rulesOf, same: same, merge: merge
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Record;
  root.Record = Record;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
