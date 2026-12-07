// Builds the home-screen app into the repository root (one folder up), which is what GitHub Pages serves:
// the same game with its own font files (it asks nothing of any other site), a manifest, offline support
// and a build number the open app checks to update itself. Run through `npm run build`.
'use strict';
const fs = require('fs'), path = require('path');
const { assemble } = require('./build.js');
const out = path.resolve(__dirname, '..');
const build = Math.floor(Date.now() / 1000);

const html = assemble('app', build);
if (/https?:\/\//.test(html)) throw new Error('the app page names an outside address');

const FONTS = {
  'grenze-gotisch-500.woff2': '@fontsource/grenze-gotisch/files/grenze-gotisch-latin-500-normal.woff2',
  'grenze-gotisch-700.woff2': '@fontsource/grenze-gotisch/files/grenze-gotisch-latin-700-normal.woff2',
  'alegreya-sans-400.woff2': '@fontsource/alegreya-sans/files/alegreya-sans-latin-400-normal.woff2',
  'alegreya-sans-700.woff2': '@fontsource/alegreya-sans/files/alegreya-sans-latin-700-normal.woff2'
};
const ICONS = [180, 192, 512].map(n => ({ src: 'icon-' + n + '.png', sizes: n + 'x' + n, type: 'image/png' }));
for (const name of Object.keys(FONTS)) if (!html.includes('fonts/' + name)) throw new Error('the page does not use fonts/' + name);
for (const icon of ICONS) if (!fs.existsSync(path.join(out, icon.src))) throw new Error(icon.src + ' is missing: run `npm run icons` first');

fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const name of Object.keys(FONTS)) fs.copyFileSync(path.join(__dirname, 'node_modules', FONTS[name]), path.join(out, 'fonts', name));
for (const pkg of ['grenze-gotisch', 'alegreya-sans']) fs.copyFileSync(path.join(__dirname, 'node_modules/@fontsource', pkg, 'LICENSE'), path.join(out, 'fonts', pkg + '-LICENSE.txt'));
// The library that talks to the message relays. The app fetches it only when Play a friend is opened.
fs.copyFileSync(path.join(__dirname, 'node_modules/mqtt/dist/mqtt.min.js'), path.join(out, 'mqtt.min.js'));
fs.copyFileSync(path.join(__dirname, 'node_modules/mqtt/LICENSE.md'), path.join(out, 'mqtt-LICENSE.txt'));

fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ build }) + '\n');
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: 'Creature Chess', short_name: 'Creature Chess', description: 'Chess with creatures asleep inside the pieces.',
  start_url: './', scope: './', display: 'standalone', background_color: '#12101a', theme_color: '#12101a', icons: ICONS
}, null, 2) + '\n');

const core = ['./', 'index.html'].concat(Object.keys(FONTS).map(n => 'fonts/' + n), ['mqtt.min.js', 'icon-192.png', 'manifest.webmanifest', 'version.json']);
fs.writeFileSync(path.join(out, 'sw.js'), `// Offline support. Network first, so a new version always wins; the saved copy is only used with no connection.
const CACHE = 'creature-chess-1';
const CORE = ${JSON.stringify(core)};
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
`);

const kb = f => Math.round(fs.statSync(path.join(out, f)).size / 1024) + ' KB';
console.log('app built into ' + out + ', build ' + build + ' | index.html ' + kb('index.html'));
