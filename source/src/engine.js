/* Creature Chess: rules and computer opponent.
   Squares run 0 (a1) to 63 (h8). Color 0 is the pale army and moves up the board.
   Piece types: P N B R Q K, plus awake creatures CR (Crawler), WR (Wraith),
   SP (Spitter), WV (Weaver), BM (Broodmother), GA (Gargoyle), BA (Banshee), NE (Necromancer).
   A sleeping creature is a normal piece with h set to the creature it holds.
   A king holding a Lich has h 'LI'; once the Lich has risen the king's h is 'LX'.
   home is the square a piece started the game on (-1 if it was made during the game);
   gy lists the starting squares of pieces that have died.
   rv is the rule set the game is played under, for its whole length (a position without one is rules 1):
     1  the Crawler sleeps in a pawn, the Burster lives in a knight, the Broodmother leaves sleeping
        Crawlers, and the Necromancer raises one of her own side's dead, once;
     2  the Crawler sleeps in a knight, the Burster lives in a pawn, the Broodmother leaves Burster pawns,
        and the Necromancer turns every piece she captures. */
(function (root) {
  'use strict';

  var W = 0, B = 1;
  var NORMAL = 0, DOUBLE = 1, EP = 2, CASTLE_K = 3, CASTLE_Q = 4, PROMO = 5, SHOOT = 6, SPRINT = 7, HIT = 8, LICH = 9;
  var RULES = 2; // the newest rule set
  var HOST_OF = { CR: 'P', PA: 'P', WR: 'B', BA: 'B', SP: 'R', GA: 'R', WV: 'N', BU: 'N', BM: 'Q', NE: 'Q', LI: 'K' };
  var HOST_OF2 = { CR: 'N', PA: 'P', WR: 'B', BA: 'B', SP: 'R', GA: 'R', WV: 'N', BU: 'P', BM: 'Q', NE: 'Q', LI: 'K' };
  // Which piece each creature may sleep in under a rule set.
  function hostOf(rv) { return rv === 2 ? HOST_OF2 : HOST_OF; }
  // The same picks written for another rule set. Between 1 and 2 the Crawler and the Burster trade names,
  // so the squares a player made special stay special.
  function rehost(hosts, from, to) {
    var out = {}, swap = (from === 2) !== (to === 2);
    for (var k in hosts) {
      if (!Object.prototype.hasOwnProperty.call(hosts, k)) continue;
      var h = hosts[k];
      out[k] = !swap ? h : (h === 'CR' ? 'BU' : (h === 'BU' ? 'CR' : h));
    }
    return out;
  }
  // Rules 2: what a Necromancer's capture comes back as. The plain piece it was, or the one it grew from.
  var PLAIN = { P: 'P', N: 'N', B: 'B', R: 'R', Q: 'Q', CR: 'N', WR: 'B', BA: 'B', SP: 'R', GA: 'R', WV: 'N', BM: 'Q', NE: 'Q' };
  var BACK = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  var RANKV = { Q: 5, R: 4, B: 3, N: 2, P: 1, K: 0 };
  // what stood on a starting square at the beginning of the game
  function startType(home) { return (home < 8 || home >= 56) ? BACK[home & 7] : 'P'; }
  var PROMOS4 = ['Q', 'R', 'B', 'N'], PROMOS5 = ['Q', 'R', 'B', 'N', 'CR'];

  // ---------- geometry ----------
  var KN = [], KG = [], RAYS = [];
  var DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]; // 0-3 straight, 4-7 diagonal
  var KSTEP = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  (function () {
    for (var sq = 0; sq < 64; sq++) {
      var f = sq & 7, r = sq >> 3, i, nf, nr, kn = [], kg = [], rays = [];
      for (i = 0; i < 8; i++) {
        nf = f + KSTEP[i][0]; nr = r + KSTEP[i][1];
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kn.push(nr * 8 + nf);
        nf = f + DIRS[i][0]; nr = r + DIRS[i][1];
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) kg.push(nr * 8 + nf);
        var ray = [];
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { ray.push(nr * 8 + nf); nf += DIRS[i][0]; nr += DIRS[i][1]; }
        rays.push(ray);
      }
      KN.push(kn); KG.push(kg); RAYS.push(rays);
    }
  })();
  // castling rights: 1 pale king side, 2 pale queen side, 4 dark king side, 8 dark queen side
  var CRM = []; for (var ci = 0; ci < 64; ci++) CRM.push(15);
  CRM[4] = 12; CRM[7] = 14; CRM[0] = 13; CRM[60] = 3; CRM[63] = 11; CRM[56] = 7;

  function mk(id, c, t, h, home) { return { id: id, c: c, t: t, h: h || null, home: home === undefined ? -1 : home }; }
  function mv(f, t, k, cap, m, p, cap2) { return { f: f, t: t, k: k, m: m === undefined ? -1 : m, p: p || null, cap: cap || null, cap2: cap2 || null, ns: null, o: 0 }; }
  function isBurster(p) { return p.h === 'BU'; } // in a knight under rules 1, in a pawn under rules 2
  function isStone(p) { return p.t === 'R' && p.h === 'GA'; } // a Gargoyle that has not been cracked yet

  // ---------- setup ----------
  // hosts: square -> creature, in the names of rule set rv. Without rv the game is under rules 1.
  function start(hosts, rv) {
    var b = [], id = 1, i, table = hostOf(rv);
    for (i = 0; i < 64; i++) b.push(null);
    for (i = 0; i < 8; i++) {
      b[i] = mk(id++, W, BACK[i], null, i); b[8 + i] = mk(id++, W, 'P', null, 8 + i);
      b[48 + i] = mk(id++, B, 'P', null, 48 + i); b[56 + i] = mk(id++, B, BACK[i], null, 56 + i);
    }
    if (hosts) {
      for (var key in hosts) {
        var sq = +key, h = hosts[key], p = b[sq];
        if (!p || !h || table[h] !== p.t) continue;
        b[sq] = mk(p.id, p.c, p.t, h, sq);
      }
    }
    return { b: b, turn: W, cr: 15, ep: -1, half: 0, full: 1, k: [4, 60], nwv: 0, ncr: 0, pc: true, gy: [], nid: id, rv: rv === 2 ? 2 : 1 };
  }

  // Standard pieces only; used by the tests.
  function fromFEN(fen) {
    var parts = fen.trim().split(/\s+/), rows = parts[0].split('/'), b = [], id = 1, i, k = [-1, -1];
    for (i = 0; i < 64; i++) b.push(null);
    for (var r = 0; r < 8; r++) {
      var f = 0, row = rows[7 - r];
      for (i = 0; i < row.length; i++) {
        var ch = row[i];
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        var c = ch === ch.toUpperCase() ? W : B, t = ch.toUpperCase();
        b[r * 8 + f] = mk(id++, c, t);
        if (t === 'K') k[c] = r * 8 + f;
        f++;
      }
    }
    var cr = 0, cs = parts[2] || '-';
    if (cs.indexOf('K') >= 0) cr |= 1; if (cs.indexOf('Q') >= 0) cr |= 2;
    if (cs.indexOf('k') >= 0) cr |= 4; if (cs.indexOf('q') >= 0) cr |= 8;
    var ep = -1;
    if (parts[3] && parts[3] !== '-') ep = (parts[3].charCodeAt(0) - 97) + (+parts[3][1] - 1) * 8;
    return { b: b, turn: parts[1] === 'b' ? B : W, cr: cr, ep: ep, half: +(parts[4] || 0), full: +(parts[5] || 1), k: k, nwv: 0, ncr: 0, pc: false, gy: [], nid: id, rv: 1 };
  }

  // Rebuilds the bookkeeping (king squares, creature counts) from the board itself.
  // Used when a position comes from outside, such as a game saved by an earlier version.
  function fix(s) {
    var b = s.b, nwv = 0, ncr = 0, top = 0;
    s.k = [s.k ? s.k[0] : -1, s.k ? s.k[1] : -1];
    for (var q = 0; q < 64; q++) {
      var p = b[q];
      if (!p) continue;
      if (p.t === 'K') s.k[p.c] = q;
      else if (p.t === 'WV') nwv++;
      else if (p.t === 'CR') ncr++;
      if (p.id > top) top = p.id;
    }
    s.nwv = nwv; s.ncr = ncr;
    if (s.pc === undefined) s.pc = true; // pawns may promote to Crawlers
    if (!s.gy) s.gy = [];
    if (s.rv !== 2) s.rv = 1; // kept before games carried their rules: the first rule set
    if (!(s.nid > top)) s.nid = top + 1;
    return s;
  }

  // ---------- webs and attacks ----------
  // A piece touching an awake enemy Weaver cannot move or capture. Kings and Weavers are immune.
  function frozen(s, sq) {
    if (!s.nwv) return false;
    var b = s.b, p = b[sq];
    if (!p || p.t === 'K' || p.t === 'WV') return false;
    var nb = KG[sq];
    for (var i = 0; i < nb.length; i++) { var q = b[nb[i]]; if (q && q.t === 'WV' && q.c !== p.c) return true; }
    return false;
  }

  // Can any piece of color `by` capture on `sq` right now?
  function attacked(s, sq, by) {
    var b = s.b, web = s.nwv > 0, i, q, p, list;
    list = KN[sq];
    for (i = 0; i < list.length; i++) {
      q = list[i]; p = b[q];
      if (p && p.c === by && (p.t === 'N' || p.t === 'WV' || p.t === 'CR') && !(web && frozen(s, q))) return true;
    }
    if (s.ncr) {
      // A Crawler also strikes two jumps away, through any square it could land on first:
      // an empty one, or one holding an enemy it can eat on the way (but not a Burster).
      for (i = 0; i < list.length; i++) {
        var x = list[i], px = b[x];
        if (px && (px.c === by || isBurster(px))) continue;
        var l2 = KN[x];
        for (var j = 0; j < l2.length; j++) {
          q = l2[j];
          if (q === sq) continue;
          p = b[q];
          if (p && p.c === by && p.t === 'CR' && !(web && frozen(s, q))) return true;
        }
      }
    }
    list = KG[sq];
    for (i = 0; i < list.length; i++) { p = b[list[i]]; if (p && p.c === by && p.t === 'K') return true; }
    var f = sq & 7, pr = (sq >> 3) + (by === W ? -1 : 1);
    if (pr >= 0 && pr < 8) {
      if (f > 0) { q = pr * 8 + f - 1; p = b[q]; if (p && p.c === by && p.t === 'P' && !(web && frozen(s, q))) return true; }
      if (f < 7) { q = pr * 8 + f + 1; p = b[q]; if (p && p.c === by && p.t === 'P' && !(web && frozen(s, q))) return true; }
    }
    var rays = RAYS[sq];
    for (var d = 0; d < 8; d++) {
      var ray = rays[d], blocked = false;
      for (i = 0; i < ray.length; i++) {
        q = ray[i]; p = b[q];
        if (!p) continue;
        if (p.c === by) {
          var t = p.t, hit = false;
          if (d < 4) { if (!blocked && (t === 'R' || t === 'Q' || t === 'BM' || t === 'NE' || t === 'GA' || (t === 'SP' && i < 3))) hit = true; }
          else if (t === 'WR') hit = true;
          else if (!blocked && (t === 'B' || t === 'Q' || t === 'BM' || t === 'NE' || t === 'BA')) hit = true;
          if (hit && !(web && frozen(s, q))) return true;
        }
        blocked = true;
        if (d < 4) break; // only a Wraith sees past a blocker, and only on diagonals
      }
    }
    return false;
  }
  function inCheck(s, c) { return attacked(s, s.k[c], 1 - c); }

  // ---------- move generation (before the king-safety filter) ----------
  // A capture aimed at an uncracked Gargoyle becomes a HIT: the stone cracks and the attacker stays put.
  function genMoves(s, capsOnly) {
    var b = s.b, us = s.turn, them = 1 - us, out = [], web = s.nwv > 0;
    var f, p, i, j, t, q, d, ray, list;
    for (f = 0; f < 64; f++) {
      p = b[f];
      if (!p || p.c !== us) continue;
      if (web && frozen(s, f)) continue;
      switch (p.t) {
        case 'P': {
          var up = us === W ? 8 : -8, file = f & 7, one = f + up;
          if (one < 0 || one > 63) break;
          var promoRank = (one >> 3) === (us === W ? 7 : 0), promos = s.pc ? PROMOS5 : PROMOS4;
          if (b[one] === null) {
            if (promoRank) { for (i = 0; i < promos.length; i++) out.push(mv(f, one, PROMO, null, -1, promos[i])); }
            else if (!capsOnly) {
              out.push(mv(f, one, NORMAL));
              if ((f >> 3) === (us === W ? 1 : 6) && b[one + up] === null) out.push(mv(f, one + up, DOUBLE));
            }
          }
          for (j = -1; j <= 1; j += 2) {
            if (file + j < 0 || file + j > 7) continue;
            t = one + j; q = b[t];
            if (q) {
              if (q.c !== them) continue;
              if (isStone(q)) { if (!capsOnly) out.push(mv(f, t, HIT)); }
              // A sleeping Crawler hatches and a Parasite moves in, so neither promotes by capturing.
              // A Burster pawn does, and what it becomes holds no Burster.
              else if (promoRank && p.h !== 'CR' && p.h !== 'PA' && !isBurster(q)) { for (i = 0; i < promos.length; i++) out.push(mv(f, t, PROMO, q, -1, promos[i])); }
              else out.push(mv(f, t, NORMAL, q));
            } else if (t === s.ep) {
              out.push(mv(f, t, EP, b[t - up]));
            }
          }
          break;
        }
        case 'N': case 'WV':
          list = KN[f];
          for (i = 0; i < list.length; i++) {
            t = list[i]; q = b[t];
            if (!q) { if (!capsOnly) out.push(mv(f, t, NORMAL)); }
            else if (q.c === them) { if (!isStone(q)) out.push(mv(f, t, NORMAL, q)); else if (!capsOnly) out.push(mv(f, t, HIT)); }
          }
          break;
        case 'CR':
          // A knight jump, then an optional second one. Either jump may eat.
          list = KN[f];
          for (i = 0; i < list.length; i++) {
            t = list[i]; q = b[t];
            if (q) {
              if (q.c !== them) continue;
              if (isStone(q)) { if (!capsOnly) out.push(mv(f, t, HIT)); continue; } // striking stone ends its turn
              out.push(mv(f, t, NORMAL, q));
              if (isBurster(q)) continue; // the Crawler dies with it
            } else if (!capsOnly) out.push(mv(f, t, NORMAL));
            var l2 = KN[t];
            for (j = 0; j < l2.length; j++) {
              var y = l2[j], q2 = b[y];
              if (y === f) { if (q) out.push(mv(f, y, SPRINT, q, t)); } // jumping straight back is only a move if it ate
              else if (!q2) { if (q || !capsOnly) out.push(mv(f, y, SPRINT, q, t)); }
              else if (q2.c === them) {
                if (!isStone(q2)) out.push(mv(f, y, SPRINT, q, t, null, q2));
                else if (q || !capsOnly) out.push(mv(f, y, SPRINT, q, t)); // cracks the stone from where it stands
              }
            }
          }
          break;
        case 'B': case 'R': case 'Q': case 'BM': case 'GA': case 'BA': case 'NE': {
          var d0 = (p.t === 'B' || p.t === 'BA') ? 4 : 0, d1 = (p.t === 'R' || p.t === 'GA') ? 4 : 8;
          for (d = d0; d < d1; d++) {
            ray = RAYS[f][d];
            for (i = 0; i < ray.length; i++) {
              t = ray[i]; q = b[t];
              if (!q) { if (!capsOnly) out.push(mv(f, t, NORMAL)); continue; }
              if (q.c === them) { if (!isStone(q)) out.push(mv(f, t, NORMAL, q)); else if (!capsOnly) out.push(mv(f, t, HIT)); }
              break;
            }
          }
          break;
        }
        case 'WR':
          for (d = 4; d < 8; d++) {
            ray = RAYS[f][d];
            for (i = 0; i < ray.length; i++) {
              t = ray[i]; q = b[t];
              if (!q) { if (!capsOnly) out.push(mv(f, t, NORMAL)); }
              else if (q.c === them) { if (!isStone(q)) out.push(mv(f, t, NORMAL, q)); else if (!capsOnly) out.push(mv(f, t, HIT)); }
            }
          }
          break;
        case 'SP':
          for (d = 0; d < 4; d++) {
            ray = RAYS[f][d];
            for (i = 0; i < ray.length; i++) {
              t = ray[i]; q = b[t];
              if (!q) { if (!capsOnly) out.push(mv(f, t, NORMAL)); continue; }
              if (q.c === them && i < 3) { if (!isStone(q)) out.push(mv(f, t, SHOOT, q)); else if (!capsOnly) out.push(mv(f, t, SHOOT)); }
              break;
            }
          }
          break;
        case 'K':
          list = KG[f];
          for (i = 0; i < list.length; i++) {
            t = list[i]; q = b[t];
            if (!q) { if (!capsOnly) out.push(mv(f, t, NORMAL)); }
            else if (q.c === them && !isBurster(q)) { if (!isStone(q)) out.push(mv(f, t, NORMAL, q)); else if (!capsOnly) out.push(mv(f, t, HIT)); }
          }
          if (!capsOnly && s.cr) {
            var home = us === W ? 4 : 60, rk;
            if (f === home) {
              if ((s.cr & (us === W ? 1 : 4)) && b[home + 1] === null && b[home + 2] === null) {
                rk = b[home + 3];
                if (rk && rk.t === 'R' && rk.c === us && !(web && frozen(s, home + 3)) &&
                    !attacked(s, home, them) && !attacked(s, home + 1, them)) out.push(mv(f, home + 2, CASTLE_K));
              }
              if ((s.cr & (us === W ? 2 : 8)) && b[home - 1] === null && b[home - 2] === null && b[home - 3] === null) {
                rk = b[home - 4];
                if (rk && rk.t === 'R' && rk.c === us && !(web && frozen(s, home - 4)) &&
                    !attacked(s, home, them) && !attacked(s, home - 1, them)) out.push(mv(f, home - 2, CASTLE_Q));
              }
            }
          }
          break;
      }
    }
    return out;
  }

  // ---------- making a move ----------
  // Returns a new state. `log`, if given, collects what happened for the screen.
  function make(s, m, log) {
    var b = s.b.slice(), pc = b[m.f], us = pc.c, k = m.k;
    var cr = s.cr, ep = -1, half = s.half + 1, nid = s.nid, nwv = s.nwv, ncr = s.ncr;
    var kw = s.k[0], kb = s.k[1], dead = [], gy = s.gy, raiser = -1;
    var two = s.rv === 2, turned = null; // turned: what a rules-2 Necromancer has just captured
    function crack(q) { var g = b[q]; b[q] = mk(g.id, g.c, 'GA', null, g.home); half = 0; if (log) log.push({ e: 'crack', sq: q, c: g.c }); }

    if (k === HIT) {
      crack(m.t);
    } else if (k === LICH) {
      // Checkmated with its life unspent: the king crumbles and rises on its starting square.
      b[m.f] = null; b[m.t] = mk(pc.id, us, 'K', 'LX', pc.home); half = 0;
      if (us === W) kw = m.t; else kb = m.t;
      if (log) log.push({ e: 'lich', sq: m.t, c: us });
    } else if (k === SHOOT) {
      if (isStone(b[m.t])) crack(m.t); else { dead.push(b[m.t]); b[m.t] = null; half = 0; }
      if (log) log.push({ e: 'spit', f: m.f, sq: m.t });
    } else if (k === CASTLE_K || k === CASTLE_Q) {
      b[m.f] = null; b[m.t] = pc;
      if (k === CASTLE_K) { b[m.f + 1] = b[m.f + 3]; b[m.f + 3] = null; }
      else { b[m.f - 1] = b[m.f - 4]; b[m.f - 4] = null; }
      if (us === W) kw = m.t; else kb = m.t;
    } else {
      var d1 = k === SPRINT ? m.m : m.t, mover = pc, vs = d1, victim;
      b[m.f] = null;
      if (k === EP) { vs = us === W ? m.t - 8 : m.t + 8; }
      victim = b[vs];
      if (k === EP) b[vs] = null;
      if (victim) {
        half = 0;
        if (mover.h === 'PA' && mover.t === 'P') {
          // The Parasite moves in: its prey switches sides where it stands, and the Parasite is gone.
          var nt = victim.t === 'P' && (vs >> 3) === (us === W ? 7 : 0) ? 'Q' : victim.t;
          b[vs] = mk(victim.id, us, nt, nt === victim.t ? victim.h : null, victim.home);
          mover = null;
          if (log) log.push({ e: 'turn', sq: vs, c: us });
        } else if (isBurster(victim)) {
          dead.push(victim); b[d1] = null; dead.push(mover); mover = null;
          if (log) log.push({ e: 'burst', sq: d1 });
        } else {
          dead.push(victim);
          var h = mover.h;
          if (h === 'CR' && (mover.t === 'P' || mover.t === 'N')) { mover = mk(mover.id, us, 'CR', null, mover.home); ncr++; } // a pawn under rules 1, a knight under rules 2
          else if (h === 'SP' && mover.t === 'R') mover = mk(mover.id, us, 'SP', null, mover.home);
          else if (h === 'WV' && mover.t === 'N') { mover = mk(mover.id, us, 'WV', null, mover.home); nwv++; }
          else if (h === 'BM' && mover.t === 'Q') mover = mk(mover.id, us, 'BM', null, mover.home);
          else if (h === 'BA' && mover.t === 'B') mover = mk(mover.id, us, 'BA', null, mover.home);
          else if (h === 'NE' && mover.t === 'Q') {
            if (two) mover = mk(mover.id, us, 'NE', null, mover.home); // rules 2: her first capture wakes her
            else raiser = d1;                                         // rules 1: she wakes only if somebody can rise
          }
          if (log) { log.push({ e: 'eat', sq: d1 }); if (mover !== pc) log.push({ e: 'wake', sq: d1, t: mover.t, c: us }); }
          b[d1] = mover;
          if (mover.t === 'BM' && (m.f >> 3) !== (us === W ? 7 : 0)) {
            // The Broodmother leaves a pawn behind: a sleeping Crawler under rules 1, a Burster under rules 2.
            b[m.f] = mk(nid++, us, 'P', two ? 'BU' : 'CR');
            if (log) log.push({ e: 'egg', sq: m.f, c: us, h: two ? 'BU' : 'CR' });
          }
          else if (two && mover.t === 'NE') turned = victim; // it rises for her below, once the dead have settled
        }
      } else {
        b[d1] = mover;
      }
      if (mover) {
        if (pc.t === 'P') {
          half = 0;
          if (k === DOUBLE) ep = (m.f + m.t) >> 1;
          else if (k === PROMO) { mover = mk(pc.id, us, m.p, null, pc.home); b[d1] = mover; if (m.p === 'CR') ncr++; }
        }
        if (k === SPRINT) {
          var v2 = b[m.t];
          if (v2 && isStone(v2)) crack(m.t); // the Crawler stays on the square of its first jump
          else {
            b[m.m] = null;
            if (v2) {
              half = 0; dead.push(v2);
              if (isBurster(v2)) { b[m.t] = null; dead.push(mover); mover = null; if (log) log.push({ e: 'burst', sq: m.t }); }
              else { b[m.t] = mover; if (log) log.push({ e: 'eat', sq: m.t }); }
            } else b[m.t] = mover;
          }
        }
        if (mover && mover.t === 'K') { if (us === W) kw = m.t; else kb = m.t; }
        // A Banshee screams wherever it lands: enemy pieces touching it are thrown one square back
        // if there is room. Kings hold their ground, and a pawn is never thrown onto an end row.
        if (mover && mover.t === 'BA') {
          var nb = KG[d1], thrown = 0;
          for (var bi = 0; bi < nb.length; bi++) {
            var from = nb[bi], tp = b[from];
            if (!tp || tp.c === us || tp.t === 'K') continue;
            var nf = 2 * (from & 7) - (d1 & 7), nr = 2 * (from >> 3) - (d1 >> 3);
            if (nf < 0 || nf > 7 || nr < 0 || nr > 7 || b[nr * 8 + nf] !== null) continue;
            if (tp.t === 'P' && (nr === 0 || nr === 7)) continue;
            b[nr * 8 + nf] = tp; b[from] = null; cr &= CRM[from]; thrown++;
          }
          if (log) log.push({ e: 'scream', sq: d1, c: us, n: thrown });
        }
      }
      if (k === SPRINT) cr &= CRM[m.m];
    }

    // Deaths settle once the move is over: a sleeping Wraith rises on its home square if it is empty.
    // Everything else that started the game on the board joins the dead, remembered by its starting square.
    for (var n = 0; n < dead.length; n++) {
      var gone = dead[n];
      if (gone.t === 'WV') nwv--;
      else if (gone.t === 'CR') ncr--;
      if (gone.t === 'B' && gone.h === 'WR' && b[gone.home] === null) {
        b[gone.home] = mk(gone.id, gone.c, 'WR', null, gone.home);
        if (gone === turned) turned = null; // it got away: there is nothing for a Necromancer to raise
        if (log) log.push({ e: 'rise', sq: gone.home, c: gone.c });
      } else if (gone.home >= 0 && gy.indexOf(gone.home) < 0) {
        if (gy === s.gy) gy = gy.slice();
        gy.push(gone.home);
      }
    }
    // A Necromancer that has just captured raises the strongest of her side's dead whose starting square is free.
    if (raiser >= 0) {
      var best = -1, bi2;
      for (bi2 = 0; bi2 < gy.length; bi2++) {
        var hm = gy[bi2];
        if ((hm < 32) !== (us === W) || b[hm] !== null) continue;
        if (best < 0 || RANKV[startType(hm)] > RANKV[startType(gy[best])]) best = bi2;
      }
      if (best >= 0) {
        var hs = gy[best], q0 = b[raiser];
        if (gy === s.gy) gy = gy.slice();
        gy.splice(best, 1);
        b[hs] = mk(nid++, us, startType(hs), null, hs);
        b[raiser] = mk(q0.id, us, 'NE', null, q0.home);
        if (log) { log.push({ e: 'wake', sq: raiser, t: 'NE', c: us }); log.push({ e: 'raise', sq: hs, c: us }); }
      }
    }
    // Rules 2: what a Necromancer captured rises on her side, as a plain piece, on the square she left.
    // A pawn does not rise on the far back row, where a pawn cannot stand.
    if (turned) {
      var tt = PLAIN[turned.t];
      if (tt && b[m.f] === null && !(tt === 'P' && (m.f >> 3) === (us === W ? 7 : 0))) {
        b[m.f] = mk(nid++, us, tt, null);
        if (log) log.push({ e: 'thrall', sq: m.f, t: tt, c: us });
      }
    }
    if (k !== HIT) cr &= CRM[m.f]; // a piece that only struck stone has not moved
    cr &= CRM[m.t];
    return { b: b, turn: 1 - us, cr: cr, ep: ep, half: half, full: s.full + us, k: [kw, kb], nwv: nwv, ncr: ncr, pc: s.pc, gy: gy, nid: nid, rv: two ? 2 : 1 };
  }

  function legalMoves(s, capsOnly) {
    var ps = genMoves(s, capsOnly), out = [], us = s.turn, them = 1 - us;
    for (var i = 0; i < ps.length; i++) {
      var m = ps[i], ns = make(s, m);
      if (!attacked(ns, ns.k[us], them)) { m.ns = ns; out.push(m); }
    }
    if (!out.length && !capsOnly) {
      // Checkmate. A sleeping Lich escapes to its starting square, if that square is empty and safe.
      var ks = s.k[us], king = s.b[ks], home = us === W ? 4 : 60;
      if (king.h === 'LI' && ks !== home && s.b[home] === null && attacked(s, ks, them)) {
        var lm = mv(ks, home, LICH), ls = make(s, lm);
        if (!attacked(ls, home, them)) { lm.ns = ls; out.push(lm); }
      }
    }
    return out;
  }

  function perft(s, d) {
    var ms = legalMoves(s, false);
    if (d <= 1) return ms.length;
    var n = 0;
    for (var i = 0; i < ms.length; i++) n += perft(ms[i].ns, d - 1);
    return n;
  }

  function key(s) {
    var o = '', b = s.b;
    for (var q = 0; q < 64; q++) { var p = b[q]; o += p ? (p.c ? p.t.toLowerCase() : p.t) + (p.h || '') + ',' : ','; }
    return o + s.turn + '/' + s.cr + '/' + s.ep + '/' + s.gy.slice().sort().join('.');
  }

  // Only kings left, or a king and one plain knight or bishop against a king.
  function bare(s) {
    var extra = 0, b = s.b;
    for (var q = 0; q < 64; q++) {
      var p = b[q];
      if (!p || p.t === 'K') continue;
      if ((p.t === 'N' || p.t === 'B') && !p.h) extra++; else return false;
    }
    return extra <= 1;
  }

  // ---------- computer opponent ----------
  var VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0, CR: 950, WR: 480, SP: 560, WV: 500, BM: 1040, GA: 500, BA: 470, NE: 900 };
  var HV = { CR: 220, PA: 150, WR: 160, BA: 110, SP: 40, GA: 180, WV: 80, BU: 110, BM: 120, NE: 140 };
  // Rules 2: a Burster adds less to a pawn than to a knight, the Broodmother's brood is weaker, and the
  // Necromancer, asleep or awake, is worth more than a queen.
  var VAL2 = {}, HV2 = {};
  (function () {
    var key;
    for (key in VAL) VAL2[key] = VAL[key];
    for (key in HV) HV2[key] = HV[key];
    VAL2.BM = 980; VAL2.NE = 1050; HV2.BU = 50; HV2.BM = 80; HV2.NE = 150;
  })();
  var PST = {}, KEND;
  (function () {
    function tbl(fn) { var a = []; for (var q = 0; q < 64; q++) a.push(Math.round(fn(q & 7, q >> 3))); return a; }
    function cen(f, r) { return Math.min(f, 7 - f) + Math.min(r, 7 - r); }
    PST.P = tbl(function (f, r) { var adv = r - 1; return adv * 6 + ((f === 3 || f === 4) ? Math.min(adv, 3) * 6 : 0) + (r === 6 ? 25 : 0); });
    PST.N = tbl(function (f, r) { return (cen(f, r) - 3) * 9; });
    PST.B = tbl(function (f, r) { return (cen(f, r) - 3) * 4; });
    PST.R = tbl(function (f, r) { return (r === 6 ? 12 : 0) + ((f === 3 || f === 4) ? 4 : 0); });
    PST.Q = tbl(function (f, r) { return (cen(f, r) - 3) * 2; });
    PST.K = tbl(function (f, r) { return (r === 0 ? 14 : -18 * r) + ((f <= 2 || f >= 6) ? 12 : ((f === 3 || f === 4) ? -8 : 0)); });
    PST.CR = tbl(function (f, r) { return (cen(f, r) - 3) * 8 + r * 3; });
    PST.WV = tbl(function (f, r) { return (cen(f, r) - 3) * 8 + r * 4; });
    PST.SP = tbl(function (f, r) { return (cen(f, r) - 3) * 3 + r * 2; });
    PST.WR = PST.B; PST.BM = PST.Q; PST.GA = PST.R; PST.BA = PST.B; PST.NE = PST.Q;
    KEND = tbl(function (f, r) { return cen(f, r) * 8; });
  })();
  function worth(p) { return VAL[p.t] + (p.h ? HV[p.h] : 0); }

  // Score from the point of view of the side to move.
  function evaluate(s) {
    var b = s.b, web = s.nwv > 0, sc = 0, mw = 0, mb = 0, q, p, v;
    var val = s.rv === 2 ? VAL2 : VAL, hv = s.rv === 2 ? HV2 : HV;
    for (q = 0; q < 64; q++) {
      p = b[q];
      if (!p) continue;
      if (p.t === 'K') { if (p.h === 'LI') sc += p.c === W ? 260 : -260; continue; } // a spare life
      v = val[p.t] + (p.h ? hv[p.h] : 0);
      if (p.c === W) mw += v; else mb += v;
      v += PST[p.t][p.c === W ? q : q ^ 56];
      if (p.h === 'WR' && p.home !== q && b[p.home] !== null) v -= 80;
      if (web && frozen(s, q)) v -= (val[p.t] >> 2) + 10;
      sc += p.c === W ? v : -v;
    }
    sc += (mb > 1500 ? PST.K : KEND)[s.k[0]] - (mw > 1500 ? PST.K : KEND)[s.k[1] ^ 56];
    return s.turn === W ? sc : -sc;
  }

  var MATE = 100000, INF = 1000000;
  var LEVELS = {
    easy: { depth: 1, ms: 300, qd: 2, noise: 70, slip: 0.12 },
    normal: { depth: 3, ms: 900, qd: 4, noise: 14, slip: 0 },
    hard: { depth: 5, ms: 2400, qd: 5, noise: 4, slip: 0 }
  };

  function order(s, ms) {
    var b = s.b;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i], o = 0;
      if (m.cap || m.cap2) {
        var a = worth(b[m.f]), gain = (m.cap ? worth(m.cap) : 0) + (m.cap2 ? worth(m.cap2) : 0);
        var dies = (m.cap && isBurster(m.cap) && m.k !== SHOOT) || (m.cap2 && isBurster(m.cap2));
        o = dies ? 400 + gain - a : 5000 + 10 * gain - (a >> 3);
      }
      else if (m.k === HIT || m.k === SHOOT) o = 120; // cracking stone
      if (m.k === PROMO) o += (m.p === 'Q' || m.p === 'CR') ? 4000 : 100;
      m.o = o;
    }
    ms.sort(function (x, y) { return y.o - x.o; });
  }

  // Picks a move for the side to move. Returns {f,t,k,m,p,score,depth,nodes} or null if there is none.
  function think(s, opt) {
    opt = opt || LEVELS.normal;
    var maxDepth = opt.depth || 3, qd0 = opt.qd || 4, noise = opt.noise || 0;
    var deadline = Date.now() + (opt.ms || 900), nodes = 0, stop = false;
    var rnd = opt.random || Math.random;

    function qs(st, alpha, beta, qd) {
      nodes++;
      var stand = evaluate(st);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      if (qd <= 0) return alpha;
      var ms = legalMoves(st, true);
      order(st, ms);
      for (var i = 0; i < ms.length; i++) {
        var v = -qs(ms[i].ns, -beta, -alpha, qd - 1);
        if (v >= beta) return v;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }

    function ab(st, depth, alpha, beta, ply) {
      if ((++nodes & 511) === 0 && Date.now() > deadline) stop = true;
      if (stop) return 0;
      if (depth <= 0) {
        if (ply > maxDepth + 6 || !inCheck(st, st.turn)) return qs(st, alpha, beta, qd0);
        depth = 1; // never judge a position while in check
      }
      var ms = legalMoves(st, false);
      if (!ms.length) return inCheck(st, st.turn) ? -MATE + ply : 0;
      if (st.half >= 100) return 0;
      order(st, ms);
      var best = -INF;
      for (var i = 0; i < ms.length; i++) {
        var v = -ab(ms[i].ns, depth - 1, -beta, -alpha, ply + 1);
        if (stop) return 0;
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      return best;
    }

    var rootMoves = legalMoves(s, false);
    if (!rootMoves.length) return null;
    order(s, rootMoves);
    var pick = rootMoves[0], pickScore = 0, reached = 0, i;
    if (opt.slip && rnd() < opt.slip) {
      pick = rootMoves[Math.floor(rnd() * rootMoves.length)];
    } else {
      for (var d = 1; d <= maxDepth; d++) {
        var best = -INF, scored = [];
        for (i = 0; i < rootMoves.length; i++) {
          var m = rootMoves[i];
          var floor = best === -INF ? -INF : best - noise - 1;
          var v = -ab(m.ns, d - 1, -INF, -floor, 1);
          if (stop) break;
          scored.push({ m: m, v: v });
          if (v > best) best = v;
        }
        if (stop) break;
        scored.sort(function (x, y) { return y.v - x.v; });
        rootMoves = scored.map(function (x) { return x.m; });
        var near = scored.filter(function (x) { return x.v >= best - noise; });
        var chosen = near[Math.floor(rnd() * near.length)];
        pick = chosen.m; pickScore = chosen.v; reached = d;
        if (best > MATE - 100 || Date.now() > deadline) break;
      }
    }
    return { f: pick.f, t: pick.t, k: pick.k, m: pick.m, p: pick.p, score: pickScore, depth: reached, nodes: nodes };
  }

  var Engine = {
    W: W, B: B, NORMAL: NORMAL, DOUBLE: DOUBLE, EP: EP, CASTLE_K: CASTLE_K, CASTLE_Q: CASTLE_Q, PROMO: PROMO, SHOOT: SHOOT, SPRINT: SPRINT, HIT: HIT, LICH: LICH,
    RULES: RULES, hostOf: hostOf, rehost: rehost, HOST_OF: HOST_OF, LEVELS: LEVELS, KN: KN, KG: KG,
    mk: mk, start: start, fromFEN: fromFEN, fix: fix, frozen: frozen, attacked: attacked, inCheck: inCheck,
    genMoves: genMoves, make: make, legalMoves: legalMoves, perft: perft, key: key, bare: bare,
    evaluate: evaluate, think: think, isBurster: isBurster, isStone: isStone
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  root.Engine = Engine;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
