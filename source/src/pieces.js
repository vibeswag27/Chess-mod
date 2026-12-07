/* Creature Chess: the piece set, drawn in code.
   Every figure sits in a 100x100 box. Colors come from CSS classes:
   ol outline, m main face, s shaded face, k carved detail, v void, a glow, ln fine line. */
(function (root) {
  'use strict';

  // Flip a path left to right. Paths here use only M L Q C Z with absolute x,y pairs.
  function mirror(d) {
    var i = 0;
    return d.replace(/-?\d+(?:\.\d+)?/g, function (num) {
      var v = parseFloat(num), out = (i++ % 2 === 0) ? 100 - v : v;
      return String(Math.round(out * 100) / 100);
    });
  }
  function path(cls, d, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/>'; }
  function dot(cls, x, y, r) { return '<circle class="' + cls + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>'; }
  function both(cls, d) { return path(cls, d) + path(cls, mirror(d)); }
  function shadow(rx, o) { return '<ellipse class="sh" cx="50" cy="91.5" rx="' + (rx || 25) + '" ry="4.2"' + (o ? ' opacity="' + o + '"' : '') + '/>'; }
  // A figure that is the same on both sides: the left half is drawn once and mirrored.
  // The left face takes the light, the right face is shaded.
  function body(left) {
    var right = mirror(left), full = left + ' ' + right;
    return path('ol', full) + path('m', full) + path('s', right);
  }
  // Jointed legs: a wide stroke in the outline color under a narrower one in the face color.
  function legs(list, w) {
    var out = '', i, inner = w || 4.6, outer = inner + 4.2;
    for (i = 0; i < list.length; i++) out += path('lo', list[i], ' stroke-width="' + outer + '"') + path('lo', mirror(list[i]), ' stroke-width="' + outer + '"');
    for (i = 0; i < list.length; i++) out += path('lm', list[i], ' stroke-width="' + inner + '"') + path('ls', mirror(list[i]), ' stroke-width="' + inner + '"');
    return out;
  }

  var FOOT = ' L32,80 L26,83 L26,91 L50,91 Z';   // after a straight edge
  var FOOTC = ' 32,80 L26,83 L26,91 L50,91 Z';  // finishing a curve that ends at the foot
  var ART = {};

  ART.P = shadow() + body('M50,27 C45,32 38,38 38,46 C38,52 41,56 45,58 L39,61 L39,64 L43,65 C42,72 38,77' + FOOTC);

  ART.R = shadow() + body('M50,22 L45,22 L45,29 L40,29 L40,22 L30,22 L30,36 L35,41 L35,72 L31,78' + FOOT) +
    path('k', 'M46,66 L46,54 Q46,48 50,44 Q54,48 54,54 L54,66 Z');

  ART.B = shadow() + body('M50,13 C47,13 45.5,15 45.5,17.5 C45.5,19.5 46.5,21 48,22 C43,29 37,37 37,46 C37,53 41,57 45,59 L39,62 L39,65 L43,66 C42,73 38,77' + FOOTC) +
    path('k', 'M48.5,51 L48.5,36 L50,33 L51.5,36 L51.5,51 Z') + path('k', 'M45,39.5 L55,39.5 L55,42.5 L45,42.5 Z');

  ART.Q = shadow() + body('M50,18 L45.5,32 L40,20 L36.5,34 L30,25 L33,43 L39,46 L39,49 L42,50 C42,62 37,73' + FOOTC) +
    dot('o2', 50, 15.5, 3) + dot('o2', 40, 17.5, 2.7) + dot('o2s', 60, 17.5, 2.7) + dot('o2', 30, 22.5, 2.7) + dot('o2s', 70, 22.5, 2.7) +
    dot('k', 50, 63, 4.3);

  ART.K = shadow() +
    path('ol', 'M47.5,6 L52.5,6 L52.5,11.5 L58,11.5 L58,16.5 L52.5,16.5 L52.5,27 L47.5,27 L47.5,16.5 L42,16.5 L42,11.5 L47.5,11.5 Z') +
    path('m', 'M47.5,6 L52.5,6 L52.5,11.5 L58,11.5 L58,16.5 L52.5,16.5 L52.5,27 L47.5,27 L47.5,16.5 L42,16.5 L42,11.5 L47.5,11.5 Z') +
    path('s', 'M50,6 L52.5,6 L52.5,11.5 L58,11.5 L58,16.5 L52.5,16.5 L52.5,27 L50,27 Z') +
    body('M50,24 C43,24 33,26 31,33 L35,43 L39,46 L39,49 L42,50 C42,62 37,73' + FOOTC) +
    both('k', 'M41.5,41 L41.5,35 Q41.5,31 44,29 Q46.5,31 46.5,35 L46.5,41 Z');

  (function () {
    var horse = 'M27,91 L27,83 L33,80 C35,72 41,66 44,58 L37,60 L27,58 L23,50 L31,41 L35,30 L40,21 L43,13 L49,21 C61,26 69,44 67,80 L73,83 L73,91 Z';
    ART.N = shadow() + path('ol', horse) + path('m', horse) +
      path('s', 'M49,21 C61,26 69,44 67,80 L73,83 L73,91 L55,91 L55,80 C57,62 57,42 49,21 Z') +
      path('k', 'M32.5,40.5 L37.5,37 L40.5,40 L37,41.8 Z') + dot('k', 26.6, 51, 1.1) +
      path('ln', 'M53,29 L58,31 M57,38 L62,39 M59,48 L64,48');
  })();

  // ----- creatures, awake -----
  ART.CR = shadow(27) +
    legs(['M36,58 L23,46 L13,58', 'M34,66 L19,62 L9,76', 'M36,74 L25,78 L18,90']) +
    body('M50,44 C39,44 30,53 30,65 C30,76 39,84 50,84 Z') +
    path('ln', 'M34.5,57 Q50,50 65.5,57') + path('ln', 'M38.5,49.5 Q50,45.5 61.5,49.5') +
    path('o2', 'M45.5,84 L43,93 L48.8,88 Z') + path('o2s', 'M54.5,84 L57,93 L51.2,88 Z') +
    body('M50,63 C43.5,63 40,68 40,74 C40,81 44.5,87 50,87 Z') +
    dot('a', 45.8, 74, 2.4) + dot('a', 54.2, 74, 2.4);

  ART.WR = shadow(15, 0.5) +
    body('M50,10 C43,15 35,26 34,40 C33,54 31,68 26,86 L32,80 L37,90 L43,81 L50,91 Z') +
    path('v', 'M41,42 C41,31 45,25 50,23 C55,25 59,31 59,42 C59,50 55,54 50,55 C45,54 41,50 41,42 Z') +
    both('a', 'M43.5,39.5 L48,41.5 L47.4,44.4 L44,43 Z');

  ART.SP = shadow(26) +
    body('M50,28 L46,28 L46,34 L41,34 L41,25 L33,25 L32,38 L28,44 C25,58 25,74 24,86 L24,91 L50,91 Z') +
    path('v', 'M36,77 L36,63 C36,54 43,50 50,50 C57,50 64,54 64,63 L64,77 Z') +
    dot('a', 50, 65, 4.6) +
    path('m', 'M40.5,55.5 L43,63 L46,53 Z') + path('s', 'M54,53 L57,63 L59.5,55.5 Z') +
    path('m', 'M38,77 L41,70 L44,77 Z') + path('m', 'M47,77 L50,71 L53,77 Z') + path('s', 'M56,77 L59,70 L62,77 Z') +
    path('a', 'M50,79 C47,85 47,88 50,89 C53,88 53,85 50,79 Z') +
    dot('a', 39.5, 43.5, 2.3) + dot('a', 60.5, 43.5, 2.3);

  ART.WV = shadow(24) + path('th', 'M50,0 L50,28') +
    legs(['M43,38 L29,24 L17,34', 'M41,43 L24,38 L10,52', 'M41,49 L23,54 L11,72', 'M44,54 L31,68 L24,88'], 4) +
    body('M50,47 C38,47 31,57 31,68 C31,80 39,89 50,89 Z') +
    body('M50,27 C43,27 39,32 39,39 C39,46 44,51 50,51 Z') +
    path('a', 'M50,58 L55,68 L50,81 L45,68 Z') +
    dot('a', 46.3, 38.5, 1.9) + dot('a', 53.7, 38.5, 1.9) + dot('a', 47.8, 33.6, 1.3) + dot('a', 52.2, 33.6, 1.3);

  ART.BM = shadow(24) +
    legs(['M44,40 L33,33 L27,41'], 3.4) +
    body('M50,8 L46.5,19 L41,11 L41,24 C39,30 42,35 45,38 L42,41 C33,45 27,55 27,67 C27,80 37,90 50,90 Z') +
    path('ln', 'M30.5,58 Q50,50 69.5,58') +
    dot('a', 42, 64, 4) + dot('a', 56.5, 60.5, 4.6) + dot('a', 50, 74.5, 5.2) + dot('a', 61.5, 73, 3.5) + dot('a', 38.5, 76, 3.1) +
    dot('a', 46.6, 26, 1.8) + dot('a', 53.4, 26, 1.8);

  (function () {
    var wing = 'M40,46 L15,22 L19,40 L10,42 L18,52 L12,60 L24,62 L36,62 Z';
    ART.GA = shadow(26) + path('ol', wing + ' ' + mirror(wing)) + path('m', wing) + path('s', mirror(wing)) +
      body('M50,25 L46,25 L42,14 L40,27 C36,31 36,38 40,42 L37,46 C32,54 30,66 31,78 L27,83 L27,91 L50,91 Z') +
      both('a', 'M42.5,32 L47.5,34 L46.8,36.6 L43,35.4 Z') +
      path('ln', 'M45,40.5 L50,42.5 L55,40.5') +
      path('ln', 'M40,83 L40,78 M44.5,83 L44.5,79 M60,83 L60,78 M55.5,83 L55.5,79');
  })();

  ART.BA = shadow(16, 0.5) +
    path('al', 'M27,42 Q21,50 27,58') + path('al', 'M73,42 Q79,50 73,58') + path('al', 'M20,38 Q11,50 20,62') + path('al', 'M80,38 Q89,50 80,62') +
    body('M50,12 L44,17 L40,10 L39,21 L32,18 L36,28 L29,32 L37,37 C36,42 38,46 41,48 C35,56 31,70 26,88 L32,82 L37,91 L43,83 L50,91 Z') +
    path('v', 'M45.5,40 C45.5,35 47.5,33 50,33 C52.5,33 54.5,35 54.5,40 C54.5,46 52.5,48.5 50,48.5 C47.5,48.5 45.5,46 45.5,40 Z') +
    both('a', 'M42.5,27 L47,28.5 L46.5,31.5 L43,30.5 Z');

  ART.NE = shadow(25) +
    path('lo', 'M72,31 L72,90', ' stroke-width="7.6"') + path('ls', 'M72,31 L72,90', ' stroke-width="3.4"') +
    dot('o2s', 72, 24, 5.6) + dot('a', 72, 24, 3.4) +
    body('M50,11 C44,15 39,23 39,33 L30,37 L35,45 C33,58 31,72 28,84 L26,91 L50,91 Z') +
    path('v', 'M43,35 C43,27 46,22.5 50,21 C54,22.5 57,27 57,35 C57,40 54,43 50,43 C46,43 43,40 43,35 Z') +
    both('a', 'M44.5,33 L48.3,34.6 L47.8,37 L45,36 Z') +
    path('ln', 'M36.5,49 Q50,55 63.5,49');

  ART.LI = shadow() +
    body('M50,9 L46,20 L41,11 L39,24 C34,27 33,35 36,41 L39,46 L42,48 L42,52 L45,54 C44,64 39,74 32,80 L26,83 L26,91 L50,91 Z') +
    '<ellipse class="v" cx="44.3" cy="34" rx="3.5" ry="4.2"/><ellipse class="v" cx="55.7" cy="34" rx="3.5" ry="4.2"/>' +
    dot('a', 44.3, 34.4, 1.5) + dot('a', 55.7, 34.4, 1.5) +
    path('v', 'M50,38.5 L48.2,42.3 L51.8,42.3 Z') +
    path('ln', 'M44,46.5 L56,46.5 M47,44.8 L47,48.2 M50,44.8 L50,48.2 M53,44.8 L53,48.2');

  // ----- small marks for a creature still asleep inside a piece (16x16 box) -----
  var RUNE = {
    CR: '<path class="rl rb" d="M3.4,13.6 L6.4,2.4 M6.9,14 L9.9,2.8 M10.4,13.6 L13.4,2.4"/>',
    WR: '<path d="M3.6,14.2 L3.6,7 Q3.6,1.8 8,1.8 Q12.4,1.8 12.4,7 L12.4,14.2 L10.2,12 L8,14.2 L5.8,12 Z"/>',
    SP: '<path d="M8,1.6 Q2.6,8.6 4.6,11.8 Q8,15.6 11.4,11.8 Q13.4,8.6 8,1.6 Z"/>',
    WV: '<path class="rl" d="M2,14 L2,1.6 M2,14 L14.4,14 M2,14 L12.6,3.4 M2,5.6 Q9,6.6 10.4,14 M2,9.9 Q5.6,10.4 6.1,14"/>',
    BU: '<circle cx="8" cy="8" r="2.4"/><path class="rl" d="M8,1 L8,3.6 M8,12.4 L8,15 M1,8 L3.6,8 M12.4,8 L15,8 M3,3 L4.9,4.9 M11.1,11.1 L13,13 M13,3 L11.1,4.9 M4.9,11.1 L3,13"/>',
    BM: '<circle cx="8" cy="4.9" r="3.1"/><circle cx="4.6" cy="10.9" r="3.1"/><circle cx="11.4" cy="10.9" r="3.1"/>',
    GA: '<path class="rl" d="M3,2.6 L13,2.6 L13,8 Q13,12.6 8,14.6 Q3,12.6 3,8 Z M8.6,2.6 L6.6,6.6 L9.6,9 L7.6,14"/>',
    PA: '<path class="rl rb" d="M11.6,2.8 C5.6,1.8 3.8,6 8,8 C12.2,10 10.4,14.2 4.4,13.2"/>',
    BA: '<path class="rl" d="M3,5 Q6.2,8 3,11 M7,3 Q11.6,8 7,13 M11,1.4 Q16.4,8 11,14.6"/>',
    NE: '<path fill-rule="evenodd" d="M8,1.8 C4.2,1.8 2.4,4.6 2.4,7.4 C2.4,9.5 3.5,10.9 5,11.6 L5,14.2 L11,14.2 L11,11.6 C12.5,10.9 13.6,9.5 13.6,7.4 C13.6,4.6 11.8,1.8 8,1.8 Z M5.9,5.4 a1.5,1.7 0 1,0 0.01,0 Z M10.1,5.4 a1.5,1.7 0 1,0 0.01,0 Z"/>',
    LI: '<path d="M2.4,12.8 L2.4,4.8 L5.6,8 L8,2.8 L10.4,8 L13.6,4.8 L13.6,12.8 Z"/>'
  };

  var Pieces = {
    art: function (t) { return ART[t] || ''; },
    svg: function (t, cls) { return '<svg class="fig ' + (cls || '') + '" viewBox="0 0 100 100" aria-hidden="true">' + (ART[t] || '') + '</svg>'; },
    rune: function (h, cls) { return '<svg class="rune ' + (cls || '') + '" viewBox="0 0 16 16" aria-hidden="true">' + (RUNE[h] || '') + '</svg>'; },
    mirror: mirror
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Pieces;
  root.Pieces = Pieces;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
