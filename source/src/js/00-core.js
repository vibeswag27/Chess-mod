/* Creature Chess: the screen. This file: small helpers and the words. */
var E = Engine, P = Pieces;
function $(id) { return document.getElementById(id); }
function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }

var NAME = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', CR: 'Crawler', WR: 'Wraith', SP: 'Spitter', WV: 'Weaver', BM: 'Broodmother', GA: 'Gargoyle', BA: 'Banshee', NE: 'Necromancer' };
var CREATURE = { CR: 'Crawler', PA: 'Parasite', WR: 'Wraith', BA: 'Banshee', SP: 'Spitter', GA: 'Gargoyle', WV: 'Weaver', BU: 'Burster', BM: 'Broodmother', NE: 'Necromancer', LI: 'Lich' };
// The creatures each piece can hold, in the order a tap goes through them. A game is played under one rule set
// from start to finish (engine.js): under the first the Crawler sleeps in a pawn and the Burster lives in a
// knight; under the second they have traded places.
var OPTIONS = { P: ['CR', 'PA'], B: ['WR', 'BA'], R: ['SP', 'GA'], N: ['WV', 'BU'], Q: ['BM', 'NE'], K: ['LI'] };
var OPTIONS2 = { P: ['BU', 'PA'], B: ['WR', 'BA'], R: ['SP', 'GA'], N: ['WV', 'CR'], Q: ['BM', 'NE'], K: ['LI'] };
function options(rv) { return rv === 2 ? OPTIONS2 : OPTIONS; }
// {piece} is filled with the piece the creature is in.
var LORE = {
  hCR: 'A <b>Crawler</b> sleeps in this {piece}. It wakes the first time the {piece} captures.',
  hWR: 'A <b>Wraith</b> sleeps in this bishop. If the bishop is captured, the Wraith rises on the square the bishop started on, as long as that square is empty.',
  hSP: 'A <b>Spitter</b> sleeps in this rook. It wakes the first time the rook captures.',
  hWV: 'A <b>Weaver</b> sleeps in this knight. It wakes the first time the knight captures.',
  hBU: 'A <b>Burster</b> lives in this {piece}. Whatever captures it dies with it, and a king cannot capture it.',
  hBM: 'The <b>Broodmother</b> sleeps in this queen. She wakes the first time the queen captures.',
  hGA: 'A <b>Gargoyle</b> sleeps in this rook, under stone. The first capture only cracks the stone and wakes it, and the attacker stays where it was.',
  hPA: 'A <b>Parasite</b> lives in this pawn. The piece it captures switches sides instead of dying, and the Parasite is used up.',
  GA: '<b>Gargoyle.</b> Its stone is gone. It moves like a rook and can now be captured like any piece.',
  hBA: 'A <b>Banshee</b> sleeps in this bishop. It wakes the first time the bishop captures.',
  BA: '<b>Banshee.</b> Moves like a bishop. Wherever it lands, its scream throws every enemy piece touching it one square back, if there is room. Kings hold their ground.',
  hNE: 'A <b>Necromancer</b> sleeps in this queen. At her first capture made while one of her side’s dead can rise, she wakes and raises the strongest of them on its starting square.',
  NE: '<b>Necromancer.</b> Her power is spent. She moves like a queen.',
  hLI: 'A <b>Lich</b> sleeps in this king. The first time it is checkmated, it rises on its starting square instead of losing, if that square is empty and not under attack.',
  hLX: '<b>Lich.</b> It has used its second life. The next checkmate ends the game.',
  CR: '<b>Crawler.</b> Jumps like a knight, then may jump again. It can capture on both jumps, so it threatens anything within two jumps.',
  WR: '<b>Wraith.</b> Glides along diagonals straight through other pieces.',
  SP: '<b>Spitter.</b> Moves like a rook but never captures by moving. It kills in a straight line up to 3 squares away and stays where it is.',
  WV: '<b>Weaver.</b> Jumps like a knight. Enemy pieces touching it cannot move, except kings and other Weavers.',
  BM: '<b>Broodmother.</b> Moves like a queen. Each capture leaves a sleeping Crawler on the square she left.'
};
// What reads differently under the second rule set.
var LORE2 = {
  hBU: 'A <b>Burster</b> lives in this {piece}. Whatever captures it dies with it, and a king cannot capture it. If the pawn reaches the far row it promotes and the Burster is gone.',
  hNE: 'A <b>Necromancer</b> sleeps in this queen. She wakes the first time the queen captures. From then on, every piece she captures rises on her side, as a plain piece, on the square she left.',
  NE: '<b>Necromancer.</b> Moves like a queen. Every piece she captures rises on her side, as a plain piece, on the square she left.',
  BM: '<b>Broodmother.</b> Moves like a queen. Each capture leaves a Burster pawn on the square she left.'
};
// The words for a creature under a game's rules: key is 'h' + its code while it sleeps, its code once awake.
// '' when there is nothing to say.
function lore(key, pieceType, rv) {
  var text = (rv === 2 && LORE2[key]) || LORE[key] || '';
  return text.replace(/\{piece\}/g, NAME[pieceType] || 'piece');
}
var WEB = '<svg class="web" viewBox="0 0 100 100" aria-hidden="true"><path d="M4,4 L96,96 M96,4 L4,96 M50,2 L50,98 M2,50 L98,50 M50,20 L80,50 L50,80 L20,50 Z M50,35 L65,50 L50,65 L35,50 Z"/></svg>';

function sqName(q) { return 'abcdefgh'[q & 7] + ((q >> 3) + 1); }
function isCreature(t) { return t.length === 2; }

// Square -> creature for both armies with every creature on, in the names of the second rule set (E.RULES).
function defaultHosts() { return { 12: 'BU', 11: 'PA', 2: 'WR', 0: 'SP', 7: 'GA', 1: 'WV', 6: 'CR', 5: 'BA', 3: 'BM', 4: 'LI', 52: 'BU', 51: 'PA', 58: 'WR', 56: 'SP', 63: 'GA', 57: 'WV', 62: 'CR', 61: 'BA', 59: 'BM', 60: 'LI' }; }

// Change the creature inside the piece on square q to the next one it can hold (each side has one of each).
// Returns the creature now there, null if it was taken out, undefined if that square holds nothing to change.
function cycleHost(hosts, state, q) {
  var p = state.b[q], opts = p && options(state.rv)[p.t];
  if (!opts) return undefined;
  var cur = hosts[q] || null, idx = cur ? opts.indexOf(cur) : -1, next = idx + 1 < opts.length ? opts[idx + 1] : null;
  delete hosts[q];
  if (next) {
    Object.keys(hosts).forEach(function (k) { if (hosts[k] === next && state.b[k] && state.b[k].c === p.c) delete hosts[k]; });
    hosts[q] = next;
  }
  return next;
}

// The color this device plays: 0 pale, 1 dark, -1 when it is only watching.
// Every "your" and "their" on the screen goes through whose().
var me = 0;
function whose(c, capital) {
  var w = me < 0 ? (c === 0 ? 'the pale ' : 'the dark ') : (c === me ? 'your ' : 'their ');
  return capital ? w.charAt(0).toUpperCase() + w.slice(1) : w;
}

// Kept on this phone between visits. Never throws: where storage is refused, everything still works until the app is closed.
var store = (function () {
  var ok = false;
  try { window.localStorage.setItem('cc.try', '1'); window.localStorage.removeItem('cc.try'); ok = true; } catch (e) {}
  return {
    ok: ok,
    get: function (key, fallback) {
      try { var v = window.localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try {
        if (value === null || value === undefined) window.localStorage.removeItem(key); else window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) { return false; }
    }
  };
})();
