// Draws every piece on board-colored squares so the art can be checked by eye.
// Run: node test/sheet.js, then screenshot out/sheet.html
'use strict';
const fs = require('fs'), path = require('path');
const P = require(path.join(__dirname, '..', 'src', 'pieces.js'));
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'pieces.css'), 'utf8');
const rows = [
  ['w', ['K', 'Q', 'R', 'B', 'N', 'P']], ['d', ['K', 'Q', 'R', 'B', 'N', 'P']],
  ['w', ['CR', 'WR', 'SP', 'WV', 'BM', 'GA']], ['d', ['CR', 'WR', 'SP', 'WV', 'BM', 'GA']],
  ['w', ['BA', 'NE', 'LI', '', '', '']], ['d', ['BA', 'NE', 'LI', '', '', '']]
];
function grid(size) {
  let out = `<div class="g" style="grid-template-columns:repeat(6,${size}px)">`;
  rows.forEach(([cls, list], r) => list.forEach((t, c) => {
    out += `<div class="c ${(r + c) % 2 ? 'b' : 'a'}" style="width:${size}px;height:${size}px">${t ? P.svg(t, cls) : ''}</div>`;
  }));
  return out + '</div>';
}
const runes = ['CR', 'WR', 'SP', 'WV', 'BU', 'BM', 'GA', 'PA', 'BA', 'NE', 'LI'].map(h => `<span class="r">${P.rune(h, 'w')}</span><span class="r">${P.rune(h, 'd')}</span>`).join('');
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
:root{--bone:#e9e3d5;--bone-shade:#bbb3a2;--ink:#15121c;--wisp:#8fe5db;--ember:#ff5c4d;--ash:#9b93b2}
body{margin:0;background:#12101a;padding:16px;display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap}
.g{display:grid}.c.a{background:#2c2839}.c.b{background:#1f1c2a}
.r{display:inline-block;width:28px;height:28px;margin:6px}
${css}</style></head><body>${grid(150)}<div>${grid(46)}<div>${runes}</div></div></body></html>`;
fs.mkdirSync(path.join(__dirname, '..', 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'out', 'sheet.html'), html);
console.log('wrote out/sheet.html');
