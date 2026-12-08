/* Playing a friend, each on your own phone. The game is one record (record.js) that both phones hold, and
   the link (net.js) carries it between them. This file is the table: it keeps the board in step with the
   record, and turns taps into changes to the record. Whatever arrives from outside goes through
   Record.merge before it is believed, and never reaches the page as markup. */
var Friend = (function () {
  // A phone is known to a game only by what it kept when it joined, and on an iPhone the browser and the home-screen app keep separate things.
  var WATCHING = 'Both seats in this game are taken. If one of them is yours, open the game the same way you joined it: from the link in your browser, or from the app on your home screen.';
  var PUBLIC = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt'];
  var relayList = null;                  // set by tests; otherwise the public relays above
  var pid = null, net = null, loading = null;
  var at = false;                        // whether this game has the table right now
  var view = 'lobby';                    // lobby: start or join | room: at a game's table
  var code = null, rec = null, read = false; // the game this phone is in: kept while the page lives, and on the phone
  var shown = [], shownN = 0;            // the moves of the record that are on the board, and of which game
  var here = [], up = -1, failed = false, rising = false, result = '', armed = null, lastArmy = null;
  var lost = false;                      // a move made on this phone could not be written into the record
  var behind = false;                    // a record from a newer version of the app has turned up for this game
  var NEWER = 'Your friend is on a newer version of the app, and this one cannot follow their game. Close the app and open it again to update.';
  // While creatures are still being chosen there is time to start over on a phone that has the update.
  var OLD_RULES = 'This game uses the old rules: it was started before the update, or on a phone that has not updated yet. ';

  // Every creature on, for the pale side, in the names of the given rule set. (Written here in those of the second.)
  function fullArmy(rules) { return E.rehost({ 12: 'BU', 11: 'PA', 2: 'WR', 0: 'SP', 7: 'GA', 1: 'WV', 6: 'CR', 5: 'BA', 3: 'BM', 4: 'LI' }, 2, rules); }
  function mirror(h) { var o = {}; for (var k in h) o[+k ^ 56] = h[k]; return o; }
  function myId() {
    if (pid) return pid;
    pid = store.get('cc.pid', null);
    if (typeof pid !== 'string' || !/^[A-Za-z0-9]{8,32}$/.test(pid)) { pid = Record.code() + Record.code(); store.set('cc.pid', pid); }
    return pid;
  }
  // The creatures this phone played with last time, written for the pale side in the names of the given rule set;
  // all of them the first time. They are kept as { rules, hosts }. The first version of the app kept the picks
  // bare, and those are in the names of the first rule set.
  function army(rules) {
    var kept = lastArmy || store.get('cc.army', null), a = null;
    if (kept && typeof kept === 'object') {
      var tagged = !!kept.hosts && typeof kept.hosts === 'object' && typeof kept.rules === 'number';
      a = E.rehost(tagged ? kept.hosts : kept, tagged ? kept.rules : 1, rules);
    }
    var probe = a ? Record.setHosts(Record.create('AAAAAA', myId(), rules), 0, a) : null;
    return probe && probe.sv[0] === 1 ? probe.hosts[0] : fullArmy(rules);
  }
  function recall() {
    if (read) return;
    read = true;
    var s = store.get('cc.room', null);
    if (!s || typeof s !== 'object' || typeof s.code !== 'string' || Record.cleanCode(s.code) !== s.code) return;
    code = s.code; rec = Record.merge(null, s.rec);
    if (rec && rec.code !== code) rec = null;
  }
  function keep() { store.set('cc.room', code ? { code: code, rec: rec } : null); }
  function setHash(c) { try { history.replaceState(null, '', location.pathname + location.search + (c ? '#g-' + c : '')); } catch (e) {} }

  // ---------- the link ----------
  function usable(list) { return Array.isArray(list) && list.length && list.every(function (u) { return typeof u === 'string' && /^wss?:\/\//.test(u); }) ? list : null; }
  // The library that talks to the relays is fetched the first time it is needed.
  function library(done) {
    if (window.mqtt) return done(true);
    if (loading) { loading.push(done); return; }
    loading = [done];
    var s = document.createElement('script');
    function finish(ok) { var list = loading; loading = null; if (!ok && s.parentNode) s.parentNode.removeChild(s); list.forEach(function (f) { f(ok); }); }
    s.src = 'mqtt.min.js'; s.onload = function () { finish(!!window.mqtt); }; s.onerror = function () { finish(false); };
    document.head.appendChild(s);
  }
  function connect() {
    var c = code;
    failed = false; up = -1; here = [];
    library(function (ok) {
      if (!at || view !== 'room' || code !== c) return;
      if (!ok) { failed = true; refresh(); return; }
      if (!net) net = Net.create({ mqtt: window.mqtt, relays: relayList || usable(store.get('cc.relays', null)) || PUBLIC });
      net.join(c, myId(), {
        onRecord: onRecord,
        onHere: function (list) { here = list; if (at) refresh(); },
        onStatus: function (s) { up = s.up; if (at) refresh(); }
      });
      if (rec && Record.seat(rec, myId()) >= 0) net.send(rec);
    });
  }
  // A copy of the record has arrived. Take whatever of it is further along than ours.
  function onRecord(obj) {
    if (Record.later(obj) && !behind) {   // this phone's app is too old to read that game: say so, and go and get the newer one
      behind = true; if (at) refresh();
      checkForUpdate();
    }
    var merged = Record.merge(rec, obj), id = myId();
    if (!merged || merged.code !== code) return;
    if (Record.seat(merged, id) < 0 && merged.dark === null) merged = Record.setHosts(Record.claim(merged, id), 1, mirror(army(Record.rules(merged)))); // the second seat is free: sit down, with this phone's usual army
    if (Record.same(merged, rec)) return;
    rec = merged; keep();
    if (Record.seat(rec, id) >= 0) net.send(rec);
    sync();
  }
  // This phone changed the record: keep it, send it, bring the board in step.
  function change(next) {
    if (Record.same(next, rec)) return;
    rec = next; keep();
    if (net) net.send(rec);
    sync();
  }

  // ---------- keeping the board in step with the record ----------
  function sync(force) {
    if (!at || view !== 'room') return;
    if (busy && !force) return;                    // a move is in flight or a Lich is rising; after() comes back here
    if (!rec) return looking();
    var r = Record.replay(rec), total = rec.moves.length, i, m, t, list;
    me = Record.seat(rec, myId()); Board.orient(me === 1);
    if (!Record.started(rec)) return choosing(r);
    var inStep = !force && phase !== 'setup' && shownN === rec.n && shown.length <= total && JSON.stringify(rec.moves.slice(0, shown.length)) === JSON.stringify(shown);
    if (!inStep) put(r, total);
    else if (total - shown.length > 2) put(r, total - 1);   // far behind: show only the last move being played
    if (lost) { lost = false; note = 'That move was not played. The game had already moved on.'; }
    if (shown.length < total) {
      t = rec.moves[shown.length]; list = E.legalMoves(S); m = null;
      for (i = 0; i < list.length; i++) if (list[i].f === t[0] && list[i].t === t[1] && list[i].k === t[2] && list[i].m === t[3] && list[i].p === t[4]) m = list[i];
      if (m) { m.known = true; return commit(m, false); }   // marked as already in the record, so landing it does not write it again
      put(r, total);
    }
    settle(r);
  }
  function looking() {
    epoch++; busy = false; rising = false; me = 0; Board.orient(false);
    phase = 'setup'; S = E.start({}, E.RULES); legal = []; sel = -1; sprint = null; lastMove = null; note = ''; shown = []; shownN = 0;
    Board.promoHide(); Board.draw(S); refresh();
  }
  function choosing(r) {
    var fresh = shownN !== rec.n || phase !== 'setup';
    epoch++; busy = false; rising = false;
    phase = 'setup'; S = r.state; legal = []; sprint = null; lastMove = null; shown = []; shownN = rec.n; lost = false;
    if (fresh) sel = -1;
    note = !(fresh && rec.n > 1 && me >= 0) ? '' : (me === 0 ? 'A new game. You have the pale army this time and move first.' : 'A new game. You have the dark army this time, and your friend moves first.');
    Board.promoHide(); Board.draw(S); refresh();
  }
  // Put the position after the record's first i moves straight on the board.
  function put(r, i) {
    epoch++; busy = false; rising = false;
    phase = 'play'; S = r.states[i]; legal = E.legalMoves(S); sel = -1; sprint = null; note = '';
    lastMove = i > 0 ? { f: rec.moves[i - 1][0], t: rec.moves[i - 1][1] } : null;
    shown = rec.moves.slice(0, i); shownN = rec.n;
    Board.promoHide(); Board.draw(S);
  }
  // The board shows the whole record. See where that leaves the game.
  function settle(r) {
    legal = r.legal; rising = false;
    if (r.over) { phase = 'over'; result = ending(r.over); refresh(); return; }
    phase = 'play';
    if (legal.length === 1 && legal[0].k === E.LICH) {
      // Checkmate, but that king holds a Lich with its life unspent. There is nothing to choose, so after a pause
      // either player's phone plays it. Both would write the very same move, so it does not matter which is first.
      var now = epoch, rise = legal[0];
      busy = true; rising = true;
      note = 'Checkmate, but ' + whose(S.turn) + 'Lich has a life left.';
      refresh();
      setTimeout(function () {
        if (now !== epoch || !at) return;
        busy = false; rising = false;
        if (me >= 0 && shownN === rec.n && shown.length === rec.moves.length && !Record.replay(rec).over) commit(rise, false); else sync();
      }, 1300);
      return;
    }
    refresh();
  }
  function ending(o) {
    var w = o.winner, side = function (c) { return c === 0 ? 'The pale army' : 'The dark army'; };
    if (o.type === 'mate') return 'Checkmate. ' + (me < 0 ? side(w) + ' wins.' : (w === me ? 'You win.' : 'Your friend wins.'));
    if (o.type === 'resign') return me < 0 ? side(1 - w) + ' resigned. ' + side(w) + ' wins.' : (w === me ? 'Your friend resigned. You win.' : 'You resigned. Your friend wins.');
    if (o.type === 'stalemate') return 'Stalemate. The game is a draw.';
    if (o.type === 'fifty') return 'Fifty moves with no capture or pawn move. The game is a draw.';
    if (o.type === 'repeat') return 'The same position came up three times. The game is a draw.';
    if (o.type === 'bare') return 'Neither side can force checkmate. The game is a draw.';
    return 'Six hundred moves played. The game is a draw.';
  }

  // ---------- what the hand asks ----------
  function landed(m) {
    if (!m.known) {                                // played on this phone: write it into the record and send it
      var next = Record.addMove(rec, m);
      if (next) { rec = next; keep(); if (net) net.send(rec); } else lost = true;
    }
    shown.push([m.f, m.t, m.k, m.m, m.p]);
  }
  function after() { busy = false; sync(); }
  function setupTap(q) {
    var p = S.b[q], k;
    if (!p) { sel = -1; note = ''; refresh(); return; }
    sel = q;
    if (view !== 'room' || !rec || me < 0) { note = describe(p, q); refresh(); return; }
    if (p.c !== me) { note = 'That is your friend’s army. Only they can change it.'; refresh(); return; }
    var mine = {};
    for (k in rec.hosts[me]) mine[k] = rec.hosts[me][k];
    var next = cycleHost(mine, S, q), changed = Record.setHosts(rec, me, mine);
    if (next === undefined || Record.same(changed, rec)) { note = describe(p, q); refresh(); return; }
    lastArmy = { rules: Record.rules(rec), hosts: me === 1 ? mirror(mine) : mine }; store.set('cc.army', lastArmy);
    change(changed);
    note = next ? lore('h' + next, p.t, Record.rules(rec)) : 'Creature taken out. This ' + NAME[p.t] + ' is plain again.';
    refresh();
  }
  function turnText() {
    if (view === 'lobby') return 'Play a friend';
    if (failed) return 'Could not connect';
    if (!rec) return 'Looking for the game';
    if (phase === 'setup') return me < 0 ? 'They are choosing their creatures' : 'Choose your creatures';
    if (phase === 'over') return result;
    if (rising) return 'Checkmate.';
    var check = E.inCheck(S, S.turn) ? 'Check. ' : '';
    if (me < 0) return check + (S.turn === 0 ? 'The pale army' : 'The dark army') + ' to move.';
    return check + (S.turn === me ? 'Your move.' : 'Your friend’s move.');
  }
  function hint() {
    if (view === 'lobby') return 'One of you starts a game and sends the other the code. The other joins with it.';
    if (failed) return 'The part of the app that links two phones did not load. Check your connection, then tap Menu and try again.';
    if (behind) return NEWER;
    if (!rec) return 'This can take a few seconds. If nothing shows up, check the code, or ask your friend to open the game on their phone.';
    if (phase === 'setup') {
      if (me < 0) return WATCHING;
      var old = Record.rules(rec) < E.RULES ? OLD_RULES : '';
      if (!rec.dark) return old + 'Send your friend the invite. You can choose your creatures while you wait.';
      if (rec.ready[me]) return old + 'Waiting for your friend to be ready. Tap one of your pieces if you change your mind.';
      return old + (rec.ready[1 - me] ? 'Your friend is ready. ' : '') + 'Tap your own pieces to change what sleeps in them, then tap Ready.';
    }
    if (phase === 'play') return me < 0 ? WATCHING : (S.turn === me ? HINT_PLAY : 'Tap any piece to read about it while you wait.');
    return '';
  }
  function chrome() {
    if (view === 'lobby') { only('lobby-controls'); Board.over('', []); return; }
    only('room-controls');
    var seated = !!rec && me >= 0, on = !!rec && Record.started(rec), done = phase === 'over', ok = seated && rec.ready[me];
    var friend = seated ? (me === 0 ? rec.dark : rec.pale) : null, words;
    $('room-code').textContent = code;
    $('invite').hidden = !(seated && !rec.dark);    // only until the second player has arrived
    $('ready').hidden = !(seated && !on);
    $('ready').setAttribute('aria-pressed', ok ? 'true' : 'false');
    $('ready').textContent = ok ? 'You are ready' : 'Ready';
    $('resign').hidden = !(seated && on && !done);
    $('resign').textContent = armed ? 'Tap again to resign' : 'Resign';
    $('leave').hidden = seated && on && !done;     // no walking out of a game that is still going: resign first
    $('leave').textContent = !rec ? 'Back' : (seated ? 'Leave game' : 'Stop watching');
    Board.over(done ? result : '', done && seated ? [{ id: 'rematch', label: 'Rematch', primary: true, fn: rematch }] : []);
    if (failed || up < 0) words = 'Connecting.';
    else if (up === 0) words = 'No connection. Trying again. If this stays red, switch between Wi-Fi and mobile data.';
    else if (!rec) words = 'Connected.';
    else if (!seated) words = 'You are watching this game.';
    else if (!friend) words = 'Waiting for your friend to join.';
    else words = here.indexOf(friend) >= 0 ? 'Your friend is here.' : 'Your friend is away.';
    $('light').className = 'light' + (up > 0 ? ' on' : (up === 0 ? ' off' : ''));
    $('line-text').textContent = words;
  }

  // ---------- buttons ----------
  function enter(c, record) {
    view = 'room'; code = c; rec = record; keep(); setHash(c);
    shown = []; shownN = 0; lost = false; behind = false; note = ''; disarm();
    connect();
    sync(true);
  }
  function lobby() {
    view = 'lobby'; epoch++; busy = false; rising = false; me = 0; Board.orient(false);
    phase = 'setup'; S = E.start(defaultHosts(), E.RULES); legal = []; sel = -1; sprint = null; lastMove = null; note = '';
    Board.promoHide(); Board.draw(S); refresh();
    library(function () {});                       // fetch the linking library now, so that starting or joining does not wait for it
  }
  function ready() { if (rec && me >= 0 && !Record.started(rec)) change(Record.setReady(rec, me, !rec.ready[me])); }
  function disarm() { if (armed) { clearTimeout(armed); armed = null; } }
  function resign() {
    if (!rec || me < 0 || phase !== 'play') return;
    if (!armed) { armed = setTimeout(function () { armed = null; if (at) refresh(); }, 4000); refresh(); return; }
    disarm(); change(Record.resign(rec, me));
  }
  function rematch() { if (rec && me >= 0 && phase === 'over') change(Record.rematch(rec)); }
  // Forget this game and go back to starting or joining one.
  function leave() {
    if (net) net.leave();
    code = null; rec = null; behind = false; keep(); setHash(null); disarm();
    lobby();
  }
  function copy(text, done) {
    function old() {
      var box = document.createElement('textarea'), ok = false;
      box.value = text; box.setAttribute('readonly', ''); box.style.position = 'fixed'; box.style.opacity = '0';
      document.body.appendChild(box); box.select();
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(box); done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, old); else old();
  }
  function invite() {
    var link = location.origin + location.pathname + '#g-' + code;
    if (navigator.share) { navigator.share({ title: 'Creature Chess', text: 'Play Creature Chess with me. Game code: ' + code, url: link }).catch(function () {}); return; }
    copy(link, function (ok) {
      note = ok ? 'Invite link copied. Paste it into a message to your friend.' : 'Tell your friend the game code. They open the app, tap Play a friend and type it in.';
      if (at) refresh();
    });
  }
  function wire() {
    $('new-room').addEventListener('click', function () { var c = Record.code(); enter(c, Record.setHosts(Record.create(c, myId()), 0, army(E.RULES))); });
    $('join-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var c = Record.cleanCode($('join-code').value);
      if (!c) { note = 'A code is 6 letters and numbers, like K7M2QX. Check it with your friend and try again.'; refresh(); return; }
      $('join-code').value = ''; $('join-code').blur();
      enter(c, null);
    });
    $('invite').addEventListener('click', invite);
    $('ready').addEventListener('click', ready);
    $('resign').addEventListener('click', resign);
    $('leave').addEventListener('click', leave);
    // Back from the background, or back in range: connections that look open may be dead.
    var wake = function () { if (!document.hidden && at && view === 'room' && net) net.wake(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
  }

  // ---------- coming and going ----------
  // Take the table. c: a game code from an invite link, if the app was opened with one.
  function open(c) {
    at = true; recall();
    if (c && c !== code) return enter(c, null);    // an invite to another game takes the place of the one kept here
    if (code) return enter(code, rec);
    lobby();
  }
  // Leave the table. The game is kept, and the friend is told this phone has gone.
  function close() { at = false; epoch++; busy = false; rising = false; disarm(); if (net) net.leave(); }

  return {
    setupTap: setupTap, landed: landed, after: after, turnText: turnText, hint: hint, chrome: chrome,
    wire: wire, open: open, close: close,
    saved: function () { recall(); return !!code; },
    code: function () { return at && view === 'room' ? code : null; },
    // For testing: use other relays (kept on the phone when it keeps things), and look at the record.
    relays: function (list) { relayList = usable(list); store.set('cc.relays', relayList); if (net) { net.leave(); net = null; } },
    room: function () { return at && view === 'room' ? rec : null; }
  };
})();
