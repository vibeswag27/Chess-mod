// Assembles the game into one document. `node build.js` writes the Claude page to dist/index.html;
// build-app.js uses the same assemble() for the home-screen app.
// The screen code is src/js/*.js, joined in name order inside one function so the files share their names.
// Files named *.app.js, and template parts between <!--APP--> and <!--/APP-->, are for the app only;
// template parts between <!--PAGE--> and <!--/PAGE--> are for the Claude page only.
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'src');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

function screenCode(target, build) {
  const files = fs.readdirSync(path.join(SRC, 'js')).filter(f => f.endsWith('.js') && (target === 'app' || !f.endsWith('.app.js'))).sort();
  return "(function () {\n'use strict';\nvar TARGET = '" + target + "', BUILD = " + build + ';\n' + files.map(f => read(path.join('js', f))).join('\n') + '})();';
}

function template(target) {
  const mine = target === 'app' ? 'APP' : 'PAGE', other = target === 'app' ? 'PAGE' : 'APP';
  return read('index.template.html')
    .replace(new RegExp('<!--' + other + '-->[\\s\\S]*?<!--/' + other + '-->\\n?', 'g'), '')
    .replace(new RegExp('<!--/?' + mine + '-->\\n?', 'g'), '');
}

// target: 'page' (the Claude page) or 'app' (the home-screen app, stamped with a build number).
function assemble(target, build) {
  if (target !== 'page' && target !== 'app') throw new Error('unknown target ' + target);
  let html = template(target);
  const parts = { PIECES_CSS: read('pieces.css'), ENGINE: read('engine.js'), PIECES: read('pieces.js'), APP: screenCode(target, build || 0) };
  if (target === 'app') { parts.RECORD = read('record.js'); parts.NET = read('net.js'); } // two-phone play is in the app only
  for (const key of Object.keys(parts)) {
    const token = '/*__' + key + '__*/';
    if (!html.includes(token)) throw new Error('missing ' + token);
    if (/<\/script/i.test(parts[key])) throw new Error(key + ' contains a closing script tag');
    html = html.split(token).join(parts[key]);
  }
  if (/<!--\/?(APP|PAGE)-->/.test(html)) throw new Error('an APP or PAGE marker is left over');
  return html;
}

module.exports = { assemble };

if (require.main === module) {
  const html = assemble('page');
  fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
  console.log('wrote dist/index.html (' + Math.round(html.length / 1024) + ' KB)');
}
