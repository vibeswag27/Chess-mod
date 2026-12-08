/* The hand: the position on the table, picking a piece, the Crawler's two jumps, promotion, and playing a
   move with its effects. The game in charge (`game`) decides everything else through these:
     setupTap(q)   a tap on the board while creatures are being chosen
     landed(move)  a move has just landed; S is already the new position
     after()       a moment later: what happens next
     turnText()    the headline
     hint()        the line under it when there is nothing else to say
     chrome()      show and hide this game's own buttons and banner */
var turnEl = $('turn'), loreEl = $('lore');
var HINT_PLAY = 'Tap one of your pieces to see where it can go.';

var game = null;
var phase = 'setup';   // setup | play | over
var S = null, legal = [];
var sel = -1, sprint = null, lastMove = null, note = '', busy = false;
var epoch = 0;         // goes up whenever a game puts a whole new position on the table; a move in flight from before is dropped

// Show these rows of buttons and hide every other one.
function only() {
  var keep = {}, rows = document.querySelectorAll('.controls'), i;
  for (i = 0; i < arguments.length; i++) keep[arguments[i]] = true;
  for (i = 0; i < rows.length; i++) rows[i].hidden = !keep[rows[i].id];
}

function refresh() {
  game.chrome();
  turnEl.textContent = game.turnText();
  loreEl.innerHTML = note || game.hint();
  var old = $('old-rules');   // the creature guide describes the newest rules; a game begun under older ones says so
  if (old) old.hidden = !(S && (S.rv === 2 ? 2 : 1) < E.RULES);
  Board.paint({ S: S, phase: phase, sel: sel, sprint: sprint, last: lastMove, legal: legal, canMove: phase === 'play' && !!S && S.turn === me });
}

function describe(p, q) {
  var text = p.h ? lore('h' + p.h, p.t, S.rv) : (lore(p.t, p.t, S.rv) || (whose(p.c, true) + NAME[p.t] + '.'));
  if (phase === 'play') {
    if (E.frozen(S, q)) text += ' It is stuck in a Weaver’s web and cannot move.';
    else if (p.c === me && S.turn === me && !legal.some(function (m) { return m.f === q; })) text += ' It has no legal move right now.';
  }
  return text;
}

// What a move set off, in words.
function tell(log, moverColor) {
  var out = [];
  log.forEach(function (ev) {
    var who = whose(ev.c, true);
    if (ev.e === 'wake') out.push(who + NAME[ev.t] + ' wakes.');
    else if (ev.e === 'rise') out.push(who + 'Wraith rises on its home square.');
    else if (ev.e === 'burst') out.push('The Burster bursts and takes its killer with it.');
    else if (ev.e === 'egg') out.push(who + 'Broodmother leaves ' + (ev.h === 'BU' ? 'a Burster pawn' : 'a sleeping Crawler') + ' behind.');
    else if (ev.e === 'scream') { if (ev.n) out.push(who + 'Banshee screams and throws ' + (ev.n === 1 ? 'a piece' : ev.n + ' pieces') + ' back.'); }
    else if (ev.e === 'raise') out.push(who + 'Necromancer raises one of ' + whose(ev.c) + 'dead.');
    else if (ev.e === 'thrall') out.push(who + 'Necromancer raises the ' + NAME[ev.t] + ' she captured. It is on ' + whose(ev.c) + 'side now.');
    else if (ev.e === 'lich') out.push(who + 'Lich rises on its starting square.');
    else if (ev.e === 'crack') out.push('The stone cracks and ' + whose(ev.c) + 'Gargoyle wakes.');
    else if (ev.e === 'turn') out.push(who + 'Parasite takes over ' + whose(1 - ev.c) + 'piece.');
    else if (ev.e === 'spit') out.push(whose(moverColor, true) + 'Spitter spits.');
  });
  return out.join(' ');
}

function onSquare(q) {
  if (phase === 'setup') return game.setupTap(q);
  if (phase !== 'play' || busy || Board.promoOpen()) return;
  if (sprint) return sprintTap(q);
  if (sel >= 0 && S.turn === me) {
    var opts = legal.filter(function (m) { return m.f === sel && (m.k === E.SPRINT ? m.m : m.t) === q; });
    if (opts.length) return choose(opts, q);
  }
  var p = S.b[q];
  if (p) { sel = q; note = describe(p, q); } else { sel = -1; note = ''; }
  refresh();
}
function choose(opts, q) {
  if (opts[0].k === E.PROMO) return Board.promo(opts, me, function (m) { commit(m, false); });
  var jumps = opts.filter(function (m) { return m.k === E.SPRINT; });
  var stay = opts.filter(function (m) { return m.k !== E.SPRINT; })[0] || null;
  if (!jumps.length) return commit(opts[0], false);
  // The Crawler has made its first jump. Show it there and offer the second.
  sprint = { from: sel, mid: q, moves: jumps, stay: stay, view: E.make(S, { f: sel, t: q, k: E.NORMAL, m: -1, p: null }) };
  Board.draw(sprint.view);
  note = stay ? 'Jump again, or tap the Crawler to stay here.' : 'The Crawler has to jump again from here.';
  refresh();
}
function sprintTap(q) {
  var m = null, i;
  for (i = 0; i < sprint.moves.length; i++) if (sprint.moves[i].t === q) m = sprint.moves[i];
  if (!m && q === sprint.mid && sprint.stay) m = sprint.stay;
  if (m) return commit(m, true);
  sprint = null; note = ''; Board.draw(S); refresh(); // tapped elsewhere: take the jump back
}

// Play move m on the table, whoever chose it.
function commit(m, firstJumpShown) {
  var prev = S, mover = S.turn, log = [], ns = E.make(S, m, log), now = epoch, owner = game;
  busy = true; sel = -1; sprint = null;
  function land() {
    if (now !== epoch) return;
    S = ns; lastMove = { f: m.f, t: m.t };
    owner.landed(m);
    Board.draw(S); Board.effects(log, mover);
    note = tell(log, mover);
    refresh();
    setTimeout(function () { if (now === epoch) owner.after(); }, 280);
  }
  if (m.k === E.SPRINT && !firstJumpShown) {
    Board.draw(E.make(prev, { f: m.f, t: m.m, k: E.NORMAL, m: -1, p: null }));
    setTimeout(land, 280);
  } else land();
}
