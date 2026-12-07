/* Home-screen app only: keep a copy for playing with no connection, and move to a newer version by itself. */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
function checkForUpdate() {
  if (phase === 'play') return; // never in the middle of a game
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
    if (!v || !(v.build > BUILD) || phase === 'play') return;
    if (location.search.indexOf('v=' + v.build) >= 0) return; // already reloaded for this one
    location.replace(location.pathname + '?v=' + v.build);
  }).catch(function () {});
}
document.addEventListener('visibilitychange', function () { if (!document.hidden) checkForUpdate(); });
setTimeout(checkForUpdate, 2500);
