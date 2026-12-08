/* Start-up: build the board, fill in the creature guide, hand the table to a game. */
function fillBestiary() {
  var arts = document.querySelectorAll('[data-art]');
  for (var i = 0; i < arts.length; i++) {
    var t = arts[i].getAttribute('data-art');
    var plain = { BU: 'P', PA: 'P' }[t];   // creatures that never change their piece's shape: shown as the piece with their sign
    arts[i].innerHTML = plain ? P.svg(plain, 'w') + '<span class="badge">' + P.rune(t, 'w') + '</span>' : P.svg(t, 'w');
  }
}

if (TARGET === 'app') {
  Board.build(onSquare); fillBestiary(); Cpu.wire();
  Home.boot();
} else {
  // The Claude page: the computer game only, straight in.
  var boot = function (saved) {
    Board.build(onSquare); fillBestiary(); Cpu.wire();
    game = Cpu; Cpu.open(saved || {});
  };
  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(Cpu.snapshot);
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
  // For testing.
  window.creatureChess = { load: Cpu.load, state: function () { return S; } };
}
