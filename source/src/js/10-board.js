/* The board: squares, pieces, marks, effects, the promotion picker and the end-of-game banner.
   It draws what it is given and reports taps. It knows nothing about turns or opponents. */
var Board = (function () {
  var boardEl = $('board'), sqEls = [], markEls = [], sqsEl, marksEl, pcsEl, fxEl, promoEl, overEl, pcMap = {}, drawn = null;
  var flip = false, overKey = '';

  function place(node, q) {
    var f = q & 7, r = q >> 3;
    node.style.setProperty('--x', flip ? 7 - f : f); node.style.setProperty('--y', flip ? r : 7 - r);
  }

  // onTap(square) is called for every tap on the board.
  function build(onTap) {
    var sqs = sqsEl = el('div', 'sqs'), marks = marksEl = el('div', 'marks');
    for (var r = 7; r >= 0; r--) for (var f = 0; f < 8; f++) {
      var q = r * 8 + f, b = el('button', 'sq ' + ((r + f) % 2 ? 'l' : 'dk'));
      b.type = 'button'; b.id = 'sq-' + sqName(q); b.setAttribute('data-sq', q);
      sqs.appendChild(b); sqEls[q] = b;
      var m = el('div', 'mark'); marks.appendChild(m); markEls[q] = m;
    }
    pcsEl = el('div', 'pcs'); fxEl = el('div', 'fx');
    promoEl = el('div', 'promo'); promoEl.hidden = true;
    overEl = el('div', 'over'); overEl.hidden = true;
    boardEl.appendChild(sqs); boardEl.appendChild(pcsEl); boardEl.appendChild(marks); boardEl.appendChild(fxEl);
    boardEl.appendChild(promoEl); boardEl.appendChild(overEl);
    sqs.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('.sq') : null;
      if (t) onTap(+t.getAttribute('data-sq'));
    });
  }

  // Which army is at the bottom: false the pale one, true the dark one.
  function orient(dark) {
    dark = !!dark;
    if (dark === flip) return;
    flip = dark;
    for (var row = 0; row < 8; row++) for (var col = 0; col < 8; col++) {
      var q = flip ? row * 8 + (7 - col) : (7 - row) * 8 + col;
      sqsEl.appendChild(sqEls[q]); marksEl.appendChild(markEls[q]);
    }
    Object.keys(pcMap).forEach(function (id) {
      var rec = pcMap[id];
      rec.el.style.transition = 'none'; place(rec.el, rec.q); void rec.el.offsetWidth; rec.el.style.transition = '';
    });
  }

  function draw(s) {
    var seen = {}, q, p;
    drawn = s;
    for (q = 0; q < 64; q++) {
      p = s.b[q];
      var risen = !!p && p.t === 'K' && p.h === 'LX', asleep = !!p && !!p.h && !risen;
      sqEls[q].setAttribute('aria-label', sqName(q) + (p ? ', ' + whose(p.c) + (risen ? 'Lich' : NAME[p.t]) + (asleep ? ' holding a ' + CREATURE[p.h] : '') : ', empty'));
      if (!p) continue;
      seen[p.id] = true;
      var rec = pcMap[p.id], stuck = E.frozen(s, q), side = p.c ? 'd' : 'w', art = risen ? 'LI' : p.t;
      var sig = side + art + (asleep ? p.h : '') + (stuck ? '!' : '');
      if (!rec) {
        rec = pcMap[p.id] = { el: el('div', 'pc'), sig: '', q: q };
        rec.el.style.transition = 'none'; place(rec.el, q);
        pcsEl.appendChild(rec.el);
        void rec.el.offsetWidth; rec.el.style.transition = '';
      }
      if (rec.sig !== sig) {
        rec.el.className = 'pc ' + side + (asleep ? ' host' : '') + (isCreature(art) ? ' awake' : '') + (stuck ? ' stuck' : '');
        rec.el.innerHTML = P.svg(art, side) + (asleep ? '<span class="badge">' + P.rune(p.h, side) + '</span>' : '') + (stuck ? WEB : '');
        rec.sig = sig;
      }
      rec.q = q; place(rec.el, q);
    }
    Object.keys(pcMap).forEach(function (id) {
      if (seen[id]) return;
      var node = pcMap[id].el; delete pcMap[id];
      node.classList.add('gone');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 320);
    });
  }

  // v: { S, phase: 'setup'|'play'|'over', sel, sprint, last, legal, canMove }
  function paint(v) {
    var q, i, m;
    for (q = 0; q < 64; q++) { sqEls[q].classList.remove('sel', 'last', 'chk'); markEls[q].className = 'mark'; }
    if (v.last && v.phase !== 'setup') { sqEls[v.last.f].classList.add('last'); sqEls[v.last.t].classList.add('last'); }
    if (v.S && v.phase !== 'setup') for (i = 0; i < 2; i++) if (E.inCheck(v.S, i)) sqEls[v.S.k[i]].classList.add('chk');
    if (v.sprint) {
      sqEls[v.sprint.mid].classList.add('sel');
      if (v.sprint.stay) markEls[v.sprint.mid].classList.add('stay');
      for (i = 0; i < v.sprint.moves.length; i++) { q = v.sprint.moves[i].t; markEls[q].classList.add(!v.sprint.view.b[q] ? 'go' : (E.isStone(v.sprint.view.b[q]) ? 'hit' : 'eat')); }
    } else if (v.sel >= 0) {
      sqEls[v.sel].classList.add('sel');
      if (v.canMove) for (i = 0; i < v.legal.length; i++) {
        m = v.legal[i];
        if (m.f !== v.sel) continue;
        q = m.k === E.SPRINT ? m.m : m.t;
        markEls[q].classList.add(m.k === E.SHOOT ? 'spit' : (m.k === E.HIT ? 'hit' : (v.S.b[q] || m.k === E.EP ? 'eat' : 'go')));
      }
    }
  }

  function fxAt(cls, q, ms) {
    var n = el('div', cls); place(n, q); fxEl.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, ms || 600);
  }
  function flag(q, cls, ms) {
    var p = drawn.b[q]; if (!p || !pcMap[p.id]) return;
    var node = pcMap[p.id].el; node.classList.add(cls);
    setTimeout(function () { node.classList.remove(cls); }, ms || 800);
  }
  // Shows what a move set off. Call it right after drawing the position the move led to.
  function effects(log, moverColor) {
    log.forEach(function (ev) {
      if (ev.e === 'burst') fxAt('boom', ev.sq, 650);
      else if (ev.e === 'spit') {
        var g = el('div', 'glob ' + (moverColor ? 'd' : 'w')); place(g, ev.f); fxEl.appendChild(g);
        void g.offsetWidth; place(g, ev.sq);
        setTimeout(function () { if (g.parentNode) g.parentNode.removeChild(g); fxAt('splash ' + (moverColor ? 'd' : 'w'), ev.sq, 500); }, 190);
      }
      else if (ev.e === 'wake' || ev.e === 'crack' || ev.e === 'turn' || ev.e === 'lich') flag(ev.sq, 'wake', 900);
      else if (ev.e === 'rise' || ev.e === 'raise' || ev.e === 'thrall') flag(ev.sq, 'rise', 900);
      else if (ev.e === 'scream') fxAt('howl ' + (ev.c ? 'd' : 'w'), ev.sq, 650);
      else if (ev.e === 'egg') flag(ev.sq, 'born', 600);
    });
  }

  // The promotion picker. opts: the legal promotions onto one square. pick(move) is called with the one chosen.
  function promo(opts, color, pick) {
    promoEl.innerHTML = '';
    var row = el('div', 'row');
    opts.forEach(function (m) {
      var b = el('button', 'pick'); b.type = 'button'; b.innerHTML = P.svg(m.p, color ? 'd' : 'w');
      b.setAttribute('aria-label', 'Promote to ' + NAME[m.p]);
      b.addEventListener('click', function () { promoEl.hidden = true; pick(m); });
      row.appendChild(b);
    });
    promoEl.appendChild(row); promoEl.hidden = false;
  }
  function promoOpen() { return !promoEl.hidden; }
  function promoHide() { promoEl.hidden = true; }

  // The end-of-game banner. buttons: [{ id, label, primary, fn }]. A falsy text takes it away.
  function over(text, buttons) {
    if (!text) { overEl.hidden = true; overKey = ''; return; }
    var key = text + '|' + buttons.map(function (b) { return b.id; }).join(',');
    if (key === overKey) return; // already showing exactly this: leave the buttons alone, someone may be tapping one
    overKey = key;
    overEl.innerHTML = '';
    var h = el('h2'); h.textContent = text; overEl.appendChild(h);
    var row = el('div', 'row');
    buttons.forEach(function (b) {
      var n = el('button', 'btn' + (b.primary ? ' primary' : '')); n.type = 'button'; n.id = b.id; n.textContent = b.label;
      n.addEventListener('click', b.fn); row.appendChild(n);
    });
    overEl.appendChild(row); overEl.hidden = false;
  }

  return { build: build, orient: orient, draw: draw, paint: paint, effects: effects, promo: promo, promoOpen: promoOpen, promoHide: promoHide, over: over };
})();
