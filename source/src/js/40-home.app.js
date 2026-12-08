/* The app's start screen, and moving between it and the two kinds of game. */
var Home = (function () {
  var where = '';   // home | cpu | friend

  function leave() { if (where === 'cpu') Cpu.close(); else if (where === 'friend') Friend.close(); }
  function plainAddress() { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  function toHome() {
    leave(); where = 'home'; store.set('cc.at', 'home'); plainAddress();
    epoch++; game = Home; me = 0; Board.orient(false);
    phase = 'setup'; S = E.start(defaultHosts(), E.RULES); legal = []; sel = -1; sprint = null; lastMove = null; note = ''; busy = false;
    Board.promoHide(); Board.draw(S); refresh();
  }
  function toCpu() {
    leave(); where = 'cpu'; store.set('cc.at', 'cpu'); plainAddress();
    game = Cpu; $('menu').hidden = false;
    Cpu.open();
  }
  // code: a game code from an invite link, if there is one.
  function toFriend(code) {
    leave(); where = 'friend'; store.set('cc.at', 'friend');
    game = Friend; $('menu').hidden = false;
    Friend.open(code);
  }
  function invited() { return /^#g-/i.test(location.hash) ? Record.cleanCode(location.hash) : null; }

  function boot() {
    Friend.wire();
    $('go-cpu').addEventListener('click', toCpu);
    $('go-friend').addEventListener('click', function () { toFriend(null); });
    $('menu').addEventListener('click', toHome);
    window.addEventListener('hashchange', function () { var c = invited(); if (c && c !== Friend.code()) toFriend(c); });
    // For testing.
    window.creatureChess = { state: function () { return S; }, load: function (st) { toCpu(); Cpu.load(st); }, relays: Friend.relays, room: Friend.room };
    // Open where the app was left: in a game if one was going on, otherwise on the start screen.
    var c = invited(), last = store.get('cc.at', 'home');
    if (c) toFriend(c);
    else if (last === 'friend' && Friend.saved()) toFriend(null);
    else if (last === 'cpu' && Cpu.going()) toCpu();
    else toHome();
  }

  return {
    boot: boot,
    // What the hand asks of whoever has the table. On the start screen the board is only there to be looked at.
    setupTap: function (q) { var p = S.b[q]; if (p) { sel = q; note = describe(p, q); } else { sel = -1; note = ''; } refresh(); },
    landed: function () {}, after: function () {},
    turnText: function () { return 'Who do you want to play?'; },
    hint: function () { return 'Every glowing piece has a creature asleep in it. Tap one to see which.'; },
    chrome: function () {
      only('home-controls'); $('menu').hidden = true; Board.over('', []);
      $('go-cpu').textContent = Cpu.going() ? 'Continue against the computer' : 'Play the computer';
      $('go-friend').textContent = Friend.saved() ? 'Back to your game with a friend' : 'Play a friend';
    }
  };
})();
