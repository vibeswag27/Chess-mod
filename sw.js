// Offline support. Network first, so a new version always wins; the saved copy is only used with no connection.
const CACHE = 'creature-chess-1';
const CORE = ["./","index.html","fonts/grenze-gotisch-500.woff2","fonts/grenze-gotisch-700.woff2","fonts/alegreya-sans-400.woff2","fonts/alegreya-sans-700.woff2","mqtt.min.js","icon-192.png","manifest.webmanifest","version.json"];
// One saved copy per file, whatever is after the question mark.
const plain = (url) => { const u = new URL(url, self.location.href); u.search = ''; u.hash = ''; return u.href; };
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(plain(req.url), copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(plain(req.url)).then((hit) => hit || (req.mode === 'navigate' ? caches.match(plain('index.html')) : Response.error())))
  );
});
