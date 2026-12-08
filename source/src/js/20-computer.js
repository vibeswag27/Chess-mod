/* Playing the computer. You are the pale army at the bottom; the computer is the dark one. */
var Cpu = (function () {
  var HINT_SETUP = 'Tap a piece on either side to hide a creature in it. Tap it again to change it or take it out.';
  var BANNER = [{ id: 'again', label: 'Play again', primary: true, fn: startGame }, { id: 'change', label: 'Change creatures', fn: showSetup }];

  var hosts = defaultHosts(); // square -> creature, both armies
  var rules = E.RULES;        // the rule set `hosts` is written in and the game from them is played under
  var level = 'normal';
  var hist = [], counts = {}, result = '';
  var moves = [], tracked = true; // the moves that led from the start to here; not tracked for a position put there by a test
  var thinking = false, rising = false, askToken = 0;
  var kept = null;                // the game as last saved, so it can be picked up again

  // ---------- what the hand asks ----------
  function chrome() {
    only(phase !== 'setup' ? 'play-controls' : 'setup-controls');
    $('undo').disabled = hist.length < 2;
    Board.over(phase === 'over' ? result : '', BANNER);
  }
  function turnText() {
    if (phase === 'setup') return 'Choose your creatures';
    if (phase === 'over') return result;
    if (rising) return 'Checkmate.';
    if (thinking || S.turn === 1) return 'The computer is thinking.';
    return E.inCheck(S, 0) ? 'Check. Your move.' : 'Your move.';
  }
  function hint() { return phase === 'setup' ? HINT_SETUP : (phase === 'play' ? HINT_PLAY : ''); }
  function landed(m) { hist.push(S); moves.push([m.f, m.t, m.k, m.m, m.p]); save(); }

  // Drop whatever was about to happen: a move in flight, the computer's answer, a rising Lich.
  function halt() { epoch++; askToken++; thinking = false; busy = false; rising = false; }

  // Remember the game as its creatures and its moves; the app also keeps that on the phone.
  function save() {
    kept = { hosts: hosts, rules: rules, level: level, on: tracked && phase !== 'setup', moves: tracked && phase !== 'setup' ? moves.slice() : [] };
    if (TARGET === 'app') store.set('cc.cpu', kept);
  }

  // ---------- setup ----------
  // A new setup or a new game is under the newest rules. Picks left from a game under older rules are renamed
  // for them, so the same squares stay special.
  function newest() { if (rules !== E.RULES) { hosts = E.rehost(hosts, rules, E.RULES); rules = E.RULES; } }
  function showSetup() {
    halt(); newest();
    phase = 'setup'; S = E.start(hosts, rules); hist = []; moves = []; tracked = true; legal = []; counts = {};
    sel = -1; sprint = null; lastMove = null; note = ''; Board.promoHide();
    Board.draw(S); refresh(); save();
  }
  function setupTap(q) {
    var p = S.b[q];
    if (!p) { sel = -1; note = ''; refresh(); return; }
    sel = q;
    var next = cycleHost(hosts, S, q);
    if (next === undefined) { note = ''; refresh(); return; }
    S = E.start(hosts, rules); Board.draw(S);
    note = next ? lore('h' + next, p.t, rules) : 'Creature taken out. This ' + NAME[p.t] + ' is plain again.';
    refresh(); save();
  }
  function mirrorHosts() {
    var out = {};
    Object.keys(hosts).forEach(function (k) { if (+k < 32) { out[k] = hosts[k]; out[+k ^ 56] = hosts[k]; } });
    hosts = out; S = E.start(hosts, rules); sel = -1; Board.draw(S);
    note = 'The computer now has the same creatures as you, in the same places.'; refresh(); save();
  }
  function clearHosts() {
    hosts = {}; S = E.start(hosts, rules); sel = -1; Board.draw(S);
    note = 'All creatures taken out. This is plain chess until you add some.'; refresh(); save();
  }
  function startGame() {
    halt(); newest();
    phase = 'play'; S = E.start(hosts, rules); hist = [S]; moves = []; tracked = true; counts = {}; counts[E.key(S)] = 1;
    legal = E.legalMoves(S); sel = -1; sprint = null; lastMove = null; note = ''; result = '';
    Board.draw(S); refresh(); save();
  }

  // ---------- after every move ----------
  function afterMove() {
    busy = false;
    legal = E.legalMoves(S);
    var k = E.key(S), end = '';
    counts[k] = (counts[k] || 0) + 1;
    if (!legal.length) end = E.inCheck(S, S.turn) ? (S.turn === 0 ? 'Checkmate. The computer wins.' : 'Checkmate. You win.') : 'Stalemate. The game is a draw.';
    else if (S.half >= 100) end = 'Fifty moves with no capture or pawn move. The game is a draw.';
    else if (counts[k] >= 3) end = 'The same position came up three times. The game is a draw.';
    else if (E.bare(S)) end = 'Neither side can force checkmate. The game is a draw.';
    if (end) { phase = 'over'; result = end; refresh(); return; }
    if (legal.length === 1 && legal[0].k === E.LICH) {
      // Checkmate, but this king holds a Lich with its life unspent: it rises by itself.
      var rise = legal[0], token = ++askToken;
      busy = true; rising = true;
      note = 'Checkmate, but ' + whose(S.turn) + 'Lich has a life left.';
      refresh();
      setTimeout(function () { if (token !== askToken) return; rising = false; busy = false; commit(rise, false); }, 1300);
      return;
    }
    refresh();
    if (S.turn === 1) askComputer();
  }

  // ---------- the computer's move ----------
  var worker = null, pending = null, reqId = 0, watchdog = null;
  try {
    var src = $('engine').textContent + '\nself.onmessage=function(e){self.postMessage({id:e.data.id,r:Engine.think(e.data.s,e.data.o)});};';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = function (e) {
      if (!pending || e.data.id !== pending.id) return;
      clearTimeout(watchdog); var d = pending.done; pending = null; d(e.data.r);
    };
    worker.onerror = function () { worker = null; onMainThread(); };
  } catch (err) { worker = null; }
  function onMainThread() {
    clearTimeout(watchdog);
    if (!pending) return;
    var d = pending.done, st = pending.s, o = pending.o; pending = null;
    setTimeout(function () { d(E.think(st, { depth: Math.min(o.depth, 3), ms: Math.min(o.ms, 900), qd: o.qd, noise: o.noise, slip: o.slip })); }, 30);
  }
  function askComputer() {
    var token = ++askToken, began = Date.now(), opt = E.LEVELS[level], st = S;
    busy = true; thinking = true; refresh();
    function done(r) {
      if (token !== askToken) return;
      setTimeout(function () {
        if (token !== askToken) return;
        var m = null;
        if (r) m = legal.filter(function (x) { return x.f === r.f && x.t === r.t && x.k === r.k && x.m === r.m && x.p === r.p; })[0];
        thinking = false; busy = false;
        commit(m || legal[0], false);
      }, Math.max(0, 500 - (Date.now() - began)));
    }
    pending = { id: ++reqId, done: done, s: st, o: opt };
    if (worker) {
      try {
        worker.postMessage({ id: pending.id, s: st, o: opt });
        watchdog = setTimeout(function () { worker = null; onMainThread(); }, opt.ms + 5000);
      } catch (err2) { worker = null; onMainThread(); }
    } else onMainThread();
  }

  function takeBack() {
    if (hist.length < 2) return;
    halt(); pending = null; clearTimeout(watchdog);
    hist.pop();
    for (;;) {
      while (hist.length > 1 && hist[hist.length - 1].turn !== 0) hist.pop();
      var only = E.legalMoves(hist[hist.length - 1]);
      if (hist.length > 1 && only.length === 1 && only[0].k === E.LICH) { hist.pop(); continue; }
      break;
    }
    S = hist[hist.length - 1]; moves.length = Math.min(moves.length, hist.length - 1); phase = 'play'; result = '';
    counts = {}; hist.forEach(function (h) { var k = E.key(h); counts[k] = (counts[k] || 0) + 1; });
    legal = E.legalMoves(S); sel = -1; sprint = null; lastMove = null; Board.promoHide();
    note = 'Move taken back.'; Board.draw(S); refresh(); save();
  }

  function setLevel(l) {
    level = E.LEVELS[l] ? l : 'normal';
    var bs = document.querySelectorAll('[data-level]');
    for (var i = 0; i < bs.length; i++) bs[i].setAttribute('aria-pressed', bs[i].getAttribute('data-level') === level ? 'true' : 'false');
  }

  // ---------- coming and going ----------
  function wire() {
    $('start').addEventListener('click', startGame);
    $('mirror').addEventListener('click', mirrorHosts);
    $('clear').addEventListener('click', clearHosts);
    $('undo').addEventListener('click', takeBack);
    $('newgame').addEventListener('click', showSetup);
    var bs = document.querySelectorAll('[data-level]');
    for (var i = 0; i < bs.length; i++) bs[i].addEventListener('click', function () { setLevel(this.getAttribute('data-level')); save(); });
  }
  // Replays a saved move list from the start. null if it no longer fits the rules (an older version's game).
  function rebuild(list) {
    var st = E.start(hosts, rules), out = [st], i, j, legalNow, found;
    for (i = 0; i < list.length; i++) {
      legalNow = E.legalMoves(st); found = null;
      for (j = 0; j < legalNow.length; j++) if (legalNow[j].f === list[i][0] && legalNow[j].t === list[i][1] && legalNow[j].k === list[i][2] && legalNow[j].m === list[i][3] && legalNow[j].p === list[i][4]) found = legalNow[j];
      if (!found) return null;
      st = found.ns; out.push(st);
    }
    return out;
  }
  // Take the table. saved: a game kept by save(), or what snapshot() returned on the Claude page; nothing means the last game, or a fresh setup.
  function open(saved) {
    saved = saved || kept || (TARGET === 'app' ? store.get('cc.cpu', null) : null) || {};
    halt(); me = 0; Board.orient(false);
    if (saved.hosts && typeof saved.hosts === 'object') {
      hosts = saved.hosts;
      // A game kept before games carried their rules is under the first rule set, and goes on under it to its end.
      rules = (saved.rules === Math.floor(saved.rules) && saved.rules >= 1 && saved.rules <= E.RULES) ? saved.rules : 1;
    }
    setLevel(saved.level || level);
    var back = null;
    if (saved.hist && saved.hist.length && (saved.mode === 'play' || saved.mode === 'over')) { back = saved.hist.map(E.fix); moves = []; tracked = false; } // fix() also brings a game saved by an older version up to date
    else if (saved.on && Array.isArray(saved.moves)) { back = rebuild(saved.moves); if (back) { moves = saved.moves.slice(); tracked = true; } }
    if (!back) return showSetup();
    hist = back; S = hist[hist.length - 1]; phase = 'play'; result = ''; counts = {};
    hist.forEach(function (h) { var k = E.key(h); counts[k] = (counts[k] || 0) + 1; });
    counts[E.key(S)]--; // afterMove counts the current position again
    sel = -1; sprint = null; lastMove = null; note = ''; Board.promoHide();
    Board.draw(S); afterMove();
  }
  // Leave the table; the game stays as it was last saved.
  function close() { halt(); pending = null; clearTimeout(watchdog); }
  function going() { var k = kept || (TARGET === 'app' ? store.get('cc.cpu', null) : null); return !!k && !!k.on; }
  function snapshot() { return { mode: phase, hosts: hosts, rules: rules, level: level, hist: hist.slice(-80) }; }
  // For testing: put any position on the table and play from it.
  function load(state) {
    halt(); phase = 'play'; S = E.fix(state); hist = [S]; moves = []; tracked = false; counts = {};
    sel = -1; sprint = null; lastMove = null; note = ''; result = ''; Board.draw(S); afterMove();
  }

  return { setupTap: setupTap, landed: landed, after: afterMove, turnText: turnText, hint: hint, chrome: chrome,
           wire: wire, open: open, close: close, going: going, snapshot: snapshot, load: load };
})();
