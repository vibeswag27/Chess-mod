/* Home-screen app only: keep a copy for playing with no connection, and move to a newer version by itself. */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});

// Nothing half done on the screen: no move in flight, no piece in hand, no code being typed. Games themselves
// are kept on the phone, so reloading between moves loses nothing.
function quiet() {
  if (busy || sprint || (phase === 'play' && sel >= 0) || Board.promoOpen()) return false;
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return false;
  if (!store.ok && Friend.saved()) return false; // a phone that keeps nothing would come back as a stranger to its own game
  return true;
}
function checkForUpdate() {
  if (!quiet()) return;
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
    if (!v || !(v.build > BUILD) || !quiet()) return;
    if (location.search.indexOf('v=' + v.build) >= 0) return; // already reloaded for this one
    location.replace(location.pathname + '?v=' + v.build + location.hash);
  }).catch(function () {});
}
document.addEventListener('visibilitychange', function () { if (!document.hidden) checkForUpdate(); });
setTimeout(checkForUpdate, 2500);
