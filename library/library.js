/*
 * library.js: the bookcase and the desk.
 *
 * Books are drawn to scale from books.js (height in inches, page count), so a
 * thin essay looks thin and a fat novel looks fat.
 *
 * The bookcase has a shelf for what I'm reading (and what's next) and one below
 * for what I've finished. When a shelf fills up another is added. Plants stand
 * where there's room and give it up as books arrive.
 *
 * Taking a book: it tilts off the shelf toward you, then glides to the desk while
 * turning, so its spine rotates round to its cover the way a real book does in
 * your hand. The flying book is a small 3D box (cover, spine, page
 * edges) moved with transforms only, and it's placed in page coordinates, so
 * the page can scroll mid-flight without throwing it off.
 *
 * The desk keeps its size whether or not a book is open, so nothing on the
 * page jumps when a book is taken or put back. Choosing another book while one
 * is out sends the first one home and the new one out at the same time.
 *
 * The book I'm reading now starts out open on the desk. Taking or returning a
 * book sends 'book:take' / 'book:back' events (critters.js listens).
 * With reduced motion, books open and close without flying.
 */
(function () {
  'use strict';

  var books = window.BOOKS || [];
  function $(id) { return document.getElementById(id); }
  var shelf = $('shelf');
  var desk = $('desk');
  var slot = $('slot');
  var info = $('info');

  var reduced = false, narrow = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    narrow = window.matchMedia('(max-width: 720px)').matches;
  } catch (e) {}

  // Pixels per inch of book: on the shelf, and on the desk.
  var SPINE = 23;
  var COVER = narrow ? 17 : 24;

  // How far a book leans off the shelf, in degrees: under the cursor, and as
  // it's taken (L5).
  // LIFTED is the lean in the flight's 3D that looks the same as TILT on the shelf.
  var TILT = 7, LIFTED = 11, TAKEN = 16;

  var STATE = { read: 'Read', reading: 'Reading now', next: 'Up next' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // On a phone the books are a little thicker, all by the same amount, so their
  // titles can be read and a finger can pick one out (L1).
  // Real proportions: height from inches, thickness from page count, covers 2:3.
  function measure(b) {
    var inches = b.height || 8.5;
    var pages = b.pages || 300;
    var H = Math.round(inches * SPINE);
    var T = Math.round((12 + pages * 0.085) * (narrow ? 1.35 : 1));
    var cH = Math.round(inches * COVER);
    var cW = Math.round(cH * 0.66);
    return { H: H, T: T, W: Math.round(H * 0.66), cH: cH, cW: cW, font: Math.max(11, Math.round(cW * 0.12)) };
  }

  function titleSize(T) {
    return T < 24 ? 11 : T < 36 ? 12.5 : 14;
  }

  var dims = books.map(measure);

  // A long word on a small cover ("Transparency" on a 7-inch book on a phone)
  // can run past the edge. Once the fonts are in, step each cover's type down
  // until its longest word fits.
  function fitCovers() {
    var probe = el('div', 'cover');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
    var t = probe.appendChild(el('p', 'cover-title'));
    t.style.whiteSpace = 'nowrap';
    document.body.appendChild(probe);
    books.forEach(function (b, i) {
      var d = dims[i];
      probe.style.width = d.cW + 'px';
      probe.style.height = d.cH + 'px';
      t.textContent = b.title.split(/\s+/).sort(function (a, z) { return z.length - a.length; })[0];
      while (d.font > 8) {
        probe.style.fontSize = d.font + 'px';
        var cs = getComputedStyle(probe);
        var room = probe.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (t.scrollWidth <= room) break;
        d.font -= 0.5;
      }
    });
    probe.remove();
    // The book that starts out open was made before the fonts came in.
    books.forEach(function (b, i) {
      [].forEach.call(slot.querySelectorAll('.cover'), function (c) {
        var t = c.querySelector('.cover-title');
        if (t && t.textContent === b.title) c.style.fontSize = dims[i].font + 'px';
      });
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCovers);
  else fitCovers();

  /* The bookcase ------------------------------------------------------------ */

  // A spine's words, top to bottom the way English-language spines read. The
  // author's last name goes at the foot when there's room for both.
  function letter(node, i) {
    var b = books[i], d = dims[i], size = titleSize(d.T);
    node.classList.toggle('hard', (b.height || 8.5) >= 9 && b.status !== 'next');
    var t = el('span', 'spine-title', b.title);
    t.style.fontSize = (d.title || size) + 'px';
    node.appendChild(t);
    var last = b.author.split(' ').pop();
    if (d.T >= 30 && b.status !== 'next' && b.title.length * size * 0.56 + last.length * 6.4 + 62 < d.H) {
      node.appendChild(el('span', 'spine-author', last));
    }
  }

  var spines = books.map(function (b, i) {
    var d = dims[i];
    var s = el('button', 'spine' + (b.status === 'next' ? ' is-next' : ''));
    s.type = 'button';
    s.style.setProperty('--c', b.color);
    s.style.setProperty('--k', b.ink);
    s.style.height = d.H + 'px';
    s.style.width = d.T + 'px';
    s.setAttribute('aria-label', b.title + ' by ' + b.author + ', ' + STATE[b.status].toLowerCase());
    s.setAttribute('aria-pressed', 'false');
    s.appendChild(el('span', 'hit'));
    // Its top edge, seen when it tilts: as deep as the cover is wide.
    s.style.setProperty('--tip', Math.round(d.W * Math.sin(TILT * Math.PI / 180)) + 'px');
    s.appendChild(el('span', 'spine-top'));
    letter(s, i);
    if (b.status === 'reading') s.appendChild(el('span', 'ribbon'));
    s.addEventListener('click', function () { choose(i); });
    return s;
  });

  var NS = 'http://www.w3.org/2000/svg';
  var GAP = 1, PAD = 5, BOOKEND = 40, PLANT = 78;
  var OPENING = Math.max.apply(null, dims.map(function (d) { return d.H; })) + 48;   // room to tilt under the name
  var bays = [], shape = '';

  // Books to shelves: on top what I'm reading and what's next, below that what
  // I've read. A full shelf spills onto a new one.
  function shelve(room) {
    var rows = [];
    [function (b) { return b.status !== 'read'; }, function (b) { return b.status === 'read'; }].forEach(function (mine) {
      var row = null, w = 0;
      books.forEach(function (b, i) {
        if (!mine(b)) return;
        if (!row || w + dims[i].T + GAP > room) { row = []; w = 0; rows.push(row); }
        row.push(i); w += dims[i].T + GAP;
      });
    });
    return rows;
  }

  function build() {
    var room = shelf.clientWidth - 2 * 12 - 2 * PAD;   // inside the two sides
    var rows = shelve(room), key = room + '|' + JSON.stringify(rows);
    if (key === shape) return;
    shape = key;
    var focused = document.activeElement;
    shelf.textContent = '';
    bays = rows.map(function (row, n) {
      var bay = el('div', 'bay'), open = el('div', 'opening'), line = el('div', 'row');
      open.style.height = OPENING + 'px';
      ['back', 'roof', 'wall left', 'wall right', 'floor'].forEach(function (c) { open.appendChild(el('div', c)); });
      open.appendChild(line);
      bay.appendChild(open);
      // Plants and the bookend take only the room the books leave.
      var free = room - row.reduce(function (a, i) { return a + dims[i].T + GAP; }, 0);
      var end = free >= BOOKEND, plants = Math.floor((free - BOOKEND) / PLANT);
      if (n % 2 && plants >= 1) { line.appendChild(decor('sapling')); plants--; }
      row.forEach(function (i) { line.appendChild(spines[i]); });
      if (end) line.appendChild(decor('bookend'));
      if (!(n % 2) && plants >= 1) {
        // Its vines hang only where there's no book behind them.
        var below = rows[n + 1], used = below ? below.reduce(function (a, i) { return a + dims[i].T + GAP; }, PLANT + BOOKEND) : room;
        line.appendChild(decor('pothos', used + PLANT + 14 <= room ? 178 : 62));
      }

      bay.appendChild(el('div', 'board'));
      var rail = el('ol', 'timeline'), groups = [];
      row.forEach(function (i) {
        var g = groups[groups.length - 1];
        if (!g || g.when !== books[i].when) { g = { when: books[i].when, items: [] }; groups.push(g); }
        g.items.push(i);
      });
      groups.forEach(function (g) { g.label = rail.appendChild(el('li', g.when === 'Now' ? 'is-now' : '', g.when)); });
      var links = document.createElementNS(NS, 'svg');
      links.setAttribute('class', 'links');
      links.setAttribute('aria-hidden', 'true');
      rail.appendChild(links);
      bay.appendChild(rail);
      shelf.appendChild(bay);
      targets(row);
      return { rail: rail, groups: groups, links: links };
    });
    if (focused && focused !== document.activeElement && focused.classList.contains('spine')) focused.focus({ preventScroll: true });
  }

  // A long title steps down in size until it fits its spine.
  function fitTitles() {
    spines.forEach(function (s, i) {
      var t = s.querySelector('.spine-title'), size = titleSize(dims[i].T);
      t.style.fontSize = size + 'px';
      while (size > 10.5 && t.scrollHeight > t.clientHeight) { size -= 0.5; t.style.fontSize = size + 'px'; }
      dims[i].title = size;
    });
  }

  /* Plants and the bookend: drawn, not animated. */

  function decor(kind, drop) {
    var n = el('div', 'decor ' + kind);
    n.setAttribute('aria-hidden', 'true');
    n.innerHTML = kind === 'pothos' ? pothos(drop) : kind === 'sapling' ? sapling() : bookend();
    return n;
  }
  function bookend() {
    return '<svg viewBox="0 0 34 62" width="34" height="62"><path class="stone" d="M0 0A34 62 0 0 1 34 62H0Z"/><path class="stone-light" d="M0.8 1A33 61 0 0 1 33 61" fill="none"/></svg>';
  }
  function leaf(x, y, turn, size, tone) {
    return '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + turn.toFixed(0) + ') scale(' + size.toFixed(2) + ')">' +
      '<path class="leaf l' + tone + '" d="M0 1C-3 -3 -8 -1 -7 5C-6 10 -2 13 0 17C2 13 6 10 7 5C8 -1 3 -3 0 1Z"/><path class="vein" d="M0 2V13"/></g>';
  }
  // A pothos: a low mound of leaves in the pot, and vines hanging over the edge.
  function pothos(drop) {
    var out = '', leaves = '';
    [[24, 62, 14, 118], [38, 64, 40, 178], [52, 62, 62, 92]].forEach(function (v, k) {
      var x0 = v[0], y0 = v[1], x1 = v[2], len = v[3] * drop / 178, bend = k === 1 ? 5 : (k ? 7 : -7);
      function at(t) {
        // Out over the rim, then straight down under its own weight.
        var e = 1 - Math.pow(1 - Math.min(1, t * 3.2), 2);
        return { x: x0 + (x1 - x0 + bend) * e + Math.sin(t * 7 + k) * 2.2, y: y0 - 5 * Math.sin(Math.min(1, t * 6) * Math.PI) + len * t };
      }
      var d = '';
      for (var j = 0; j <= 24; j++) { var p = at(j / 24); d += (j ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }
      out += '<path class="stem" d="' + d + '"/>';
      var n = Math.round(len / 15);
      for (j = 1; j <= n; j++) {
        p = at(j / n);
        leaves += leaf(p.x, p.y, j === n ? 0 : (j % 2 ? 48 : -48), 0.94 - 0.34 * j / n, (j + k) % 3);
      }
    });
    var mound = '';
    [[20, 56, 112, .9], [56, 56, -112, .9], [26, 48, 142, 1], [50, 48, -142, 1], [38, 44, 180, 1.05], [30, 56, 158, .95], [47, 57, -158, .95], [22, 60, 72, .85], [54, 60, -72, .85], [38, 57, 176, .85]]
      .forEach(function (m, j) { mound += leaf(m[0], m[1], m[2], m[3], j % 3); });
    return '<svg viewBox="0 0 76 98" width="76" height="98"><path class="pot" d="M16 60H60L56 95Q55.500 98 52 98H24Q20.500 98 20 95Z"/><path class="pot-shade" d="M46 60H60L56 95Q55.500 98 52 98H42Z"/><path class="pot-rim" d="M14 58H62V65H14Z"/>' + mound + out + leaves + '</svg>';
  }
  // The homepage's tree, as a sapling: each branch splits in two, a bit smaller.
  function sapling() {
    var wood = '', leaves = '', k = 0, H = Math.min(150, OPENING - 44);
    (function grow(x, y, a, len, w, depth) {
      var x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len;
      wood += '<path d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" stroke-width="' + w.toFixed(1) + '"/>';
      if (depth < 2) [-0.9, 0.9].forEach(function (s) { k++; leaves += '<ellipse class="leaf l' + (k % 3) + '" rx="2.600" ry="5" transform="translate(' + ((x + x2) / 2 + Math.sin(a + s) * 4).toFixed(1) + ' ' + ((y + y2) / 2 - Math.cos(a + s) * 4).toFixed(1) + ') rotate(' + ((a + s) * 57.3).toFixed(0) + ')"/>'; });
      if (!depth) {
        [-1, 0, 1].forEach(function (s) { k++; leaves += '<ellipse class="leaf l' + (k % 3) + '" rx="3" ry="5.600" transform="translate(' + (x2 + Math.sin(a + s) * 4).toFixed(1) + ' ' + (y2 - Math.cos(a + s) * 4).toFixed(1) + ') rotate(' + ((a + s) * 57.3).toFixed(0) + ')"/>'; });
        return;
      }
      grow(x2, y2, a - 0.3 + depth * 0.012, len * 0.76, w * 0.7, depth - 1);
      grow(x2, y2, a + 0.31 - (depth % 2) * 0.05, len * 0.7, w * 0.68, depth - 1);
    })(38, H - 32, 0, (H - 34) * 0.25, 4, 4);
    return '<svg viewBox="0 0 76 ' + H + '" width="76" height="' + H + '"><g class="bark">' + wood + '</g>' + leaves +
      '<g transform="translate(0 ' + (H - 34) + ')"><path class="pot b" d="M20 0H56L53 31Q52.600 34 49 34H27Q23.400 34 23 31Z"/><path class="pot-shade" d="M44 0H56L53 31Q52.600 34 49 34H41Z"/></g></svg>';
  }

  // Every book aims for a target 44px wide (L1). A thin one borrows what its
  // neighbors can spare, and the end ones reach past themselves. Targets meet
  // but never overlap, so a tap always picks the nearest book.
  function targets(row) {
    var MIN = 44, at = [], x = 0, i;
    row.forEach(function (b) { var T = dims[b].T; at.push({ l: x - GAP / 2, r: x + T + GAP / 2, x: x, T: T }); x += T + GAP; });
    if (!at.length) return;
    function w(c) { return c.r - c.l; }
    var last = at.length - 1;
    at[0].l = Math.min(at[0].l - 7, at[0].r - MIN);
    at[last].r = Math.max(at[last].r + 7, at[last].l + MIN);
    for (i = 0; i <= last; i++) {
      var c = at[i], need = MIN - w(c);
      if (need <= 0) continue;
      var a = i > 0 ? Math.max(0, w(at[i - 1]) - MIN) : 0;
      var b = i < last ? Math.max(0, w(at[i + 1]) - MIN) : 0;
      var fromA = Math.min(a, Math.max(need / 2, need - b)), fromB = Math.min(b, need - fromA);
      c.l -= fromA; if (i > 0) at[i - 1].r -= fromA;
      c.r += fromB; if (i < last) at[i + 1].l += fromB;
    }
    at.forEach(function (c, k) {
      var h = spines[row[k]].querySelector('.hit');
      h.style.left = (c.l - c.x) + 'px';
      h.style.right = (c.x + c.T - c.r) + 'px';
    });
  }

  // The book under the cursor (or keyboard focus) says its name, level and easy
  // to read, above the books on its shelf (L2).
  var name = el('div', 'spine-name');
  name.setAttribute('aria-hidden', 'true');
  shelf.parentNode.appendChild(name);
  function showName(i) {
    var s = spines[i], wrap = shelf.parentNode;
    name.textContent = books[i].title;
    var w = wrap.getBoundingClientRect(), o = s.parentNode.getBoundingClientRect();
    var x = o.left + s.offsetLeft + s.offsetWidth / 2 - w.left - name.offsetWidth / 2;
    name.style.left = Math.max(16, Math.min(wrap.clientWidth - name.offsetWidth - 16, x)) + 'px';
    name.style.top = (o.top - w.top + 2) + 'px';
    name.classList.add('shown');
    shelf.classList.add('is-choosing');
  }
  function hideName() {
    name.classList.remove('shown');
    shelf.classList.remove('is-choosing');
  }
  spines.forEach(function (s, i) {
    s.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') showName(i); });
    s.addEventListener('pointerleave', hideName);
    s.addEventListener('focus', function () { if (s.matches(':focus-visible')) showName(i); });
    s.addEventListener('blur', hideName);
  });

  // The labels on a shelf's front edge. Each sits as near its books as the
  // others allow, with a fine inlaid line from it up to a bracket under them.
  function align() {
    bays.forEach(function (bay) {
      var DROP = 17, gap = 16, base = bay.rail.getBoundingClientRect().left, room = bay.rail.clientWidth;
      var widths = bay.groups.map(function (g) { return g.label.offsetWidth; });
      var spans = bay.groups.map(function (g) {
        var a = spines[g.items[0]], z = spines[g.items[g.items.length - 1]], o = a.parentNode.getBoundingClientRect().left - base;
        return { l: o + a.offsetLeft, r: o + z.offsetLeft + z.offsetWidth };
      });
      // Labels that would overlap move apart together, so none strays further than it must.
      var runs = [];
      spans.forEach(function (sp, n) {
        var want = (sp.l + sp.r - widths[n]) / 2;
        var run = { want: want, w: widths[n], count: 1, sum: want, items: [n] };
        while (runs.length) {
          var p = runs[runs.length - 1];
          if (p.want + p.w + gap <= run.want) break;
          runs.pop();
          run = { w: p.w + gap + run.w, count: p.count + run.count, sum: p.sum + run.sum - run.count * (p.w + gap), items: p.items.concat(run.items) };
          run.want = run.sum / run.count;
        }
        runs.push(run);
      });
      bay.links.textContent = '';
      // Kept on the shelf, and still clear of each other once they are.
      var min = 12, max = room - 12;
      runs.forEach(function (run) { run.x = Math.max(min, run.want); min = run.x + run.w + gap; });
      runs.slice().reverse().forEach(function (run) { run.x = Math.min(run.x, max - run.w); max = run.x - gap; });
      runs.forEach(function (run) {
        var x = run.x;
        run.items.forEach(function (n) {
          var from = (spans[n].l + spans[n].r) / 2, to = x + widths[n] / 2, a = spans[n].l + 1.5, b = spans[n].r - 1.5;
          bay.groups[n].label.style.left = x + 'px';
          var line = document.createElementNS(NS, 'path');
          line.setAttribute('d', 'M' + a + ' 2V6H' + b + 'V2M' + from + ' 6C' + from + ' ' + DROP + ' ' + to + ' 8 ' + to + ' ' + DROP);
          if (bay.groups[n].when === 'Now') line.setAttribute('class', 'is-now');
          bay.links.appendChild(line);
          x += widths[n] + gap;
        });
      });
    });
  }
  build();
  fitTitles();
  align();
  window.addEventListener('resize', function () { if (!flying) build(); align(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitTitles(); align(); });

  // The desk's slot is as big as the biggest cover, so the desk never resizes.
  var maxH = 0, maxW = 0;
  dims.forEach(function (d) { maxH = Math.max(maxH, d.cH); maxW = Math.max(maxW, d.cW); });
  slot.style.width = maxW + 'px';
  slot.style.height = maxH + 'px';
  desk.classList.add('is-empty');

  /* The desk ---------------------------------------------------------------- */

  var open = -1;     // which book is on the desk
  var flying = 0;    // books in the air right now
  var queued = null; // a tap made while a book was in the air, done when it lands

  function putCover(i) {
    var b = books[i], d = dims[i];
    slot.innerHTML = '';
    var c = el('div', 'cover' + (b.status === 'next' ? ' is-next' : ''));
    c.setAttribute('aria-hidden', 'true');
    c.style.setProperty('--c', b.color);
    c.style.setProperty('--k', b.ink);
    c.style.width = d.cW + 'px';
    c.style.height = d.cH + 'px';
    c.style.fontSize = d.font + 'px';
    c.appendChild(el('p', 'cover-title', b.title));
    c.appendChild(el('p', 'cover-author', b.author));
    slot.appendChild(c);
    return c;
  }

  function putInfo(i) {
    var b = books[i];
    info.innerHTML = '';
    info.style.setProperty('--c', b.color);
    info.appendChild(el('h2', null, b.title));
    info.appendChild(el('p', 'by', 'by ' + b.author));
    var state = STATE[b.status] + (b.where ? ' · ' + b.where : '') +
      (b.status === 'read' && b.when ? ' · ' + b.when : '');
    info.appendChild(el('p', 'state' + (b.status === 'read' ? ' is-read' : ''), state));
    // My own take, once I've written one, stands in for the plain summary.
    if (b.note && b.note.trim()) {
      // In quotes, signed by me.
      var q = el('blockquote', 'note');
      q.appendChild(el('p', null, '\u201C' + b.note.trim() + '\u201D'));
      q.appendChild(el('p', 'note-by', '\u2013 Me'));
      info.appendChild(q);
    }
    else info.appendChild(el('p', 'about', b.about));
    var x = el('button', 'close', 'Put it back');
    x.type = 'button';
    x.addEventListener('click', putBack);
    info.appendChild(x);
    // Each line settles in a beat after the one before.
    Array.prototype.forEach.call(info.children, function (n, k) { n.style.setProperty('--i', k); });
  }

  // Fade the card's words out, then run next.
  function clearInfo(next) {
    info.classList.remove('shown');
    info.classList.add('leaving');
    setTimeout(function () {
      info.classList.remove('leaving');
      if (next) next();
    }, reduced ? 0 : 160);
  }

  /* The flying book --------------------------------------------------------- */

  // A small 3D box: front cover, back, spine, page edges, top and bottom.
  function book3d(i) {
    var b = books[i], d = dims[i];
    var box = el('div', 'book3d' + (b.status === 'next' ? ' is-next' : ''));
    box.style.setProperty('--c', b.color);
    box.style.setProperty('--k', b.ink);
    box.style.width = d.W + 'px';
    box.style.height = d.H + 'px';
    box.style.marginLeft = (-d.W / 2) + 'px';
    box.style.marginTop = (-d.H / 2) + 'px';

    function face(cls, w, h, transform) {
      var f = el('div', 'f ' + cls);
      f.style.width = w + 'px';
      f.style.height = h + 'px';
      f.style.left = ((d.W - w) / 2) + 'px';
      f.style.top = ((d.H - h) / 2) + 'px';
      f.style.transform = transform;
      box.appendChild(f);
      return f;
    }

    // The front is drawn at shelf scale and shrinks to desk scale in flight,
    // so its type is sized to match the desk cover once it lands.
    var front = face('front', d.W, d.H, 'translateZ(' + d.T / 2 + 'px)');
    front.style.fontSize = (d.font * d.H / d.cH) + 'px';
    front.appendChild(el('p', 'cover-title', b.title));
    front.appendChild(el('p', 'cover-author', b.author));
    face('back', d.W, d.H, 'rotateY(180deg) translateZ(' + d.T / 2 + 'px)');
    var spine = face('spine-face', d.T, d.H, 'rotateY(-90deg) translateZ(' + d.W / 2 + 'px)');
    letter(spine, i);
    face('pages', d.T, d.H, 'rotateY(90deg) translateZ(' + d.W / 2 + 'px)');
    face('pages', d.W, d.T, 'rotateX(90deg) translateZ(' + d.H / 2 + 'px)');
    face('pages', d.W, d.T, 'rotateX(-90deg) translateZ(' + d.H / 2 + 'px)');

    document.body.appendChild(box);
    return box;
  }

  // Center of an element in page coordinates (so scrolling can't move the target).
  function center(n) {
    var r = n.getBoundingClientRect();
    return { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY };
  }

  // The visible face is kept in the screen plane (depth z) so the book is
  // exactly spine-sized on the shelf and cover-sized on the desk.
  // The lean is around its bottom front edge, foot px below the middle.
  function pose(x, y, z, turn, scale, lean, foot) {
    return 'translate(' + x + 'px,' + y + 'px) perspective(1600px) translateY(' + foot + 'px) rotateX(' + (-lean) + 'deg) translateY(' + (-foot) + 'px) translateZ(' + (-z) + 'px) rotateY(' + turn + 'deg) scale(' + scale + ')';
  }

  // Shelf to desk, or with home=true, desk back to shelf.
  function fly(box, i, shelfPt, deskPt, home, leaning) {
    var d = dims[i];
    var s = d.cH / d.H;
    var foot = d.H / 2;
    var onShelf = pose(shelfPt.x, shelfPt.y, d.W / 2, 90, 1, leaning || 0, foot);
    // Tilted off the shelf toward you, still standing in its place, before it turns.
    var pulled = pose(shelfPt.x, shelfPt.y, d.W / 2, 90, 1, TAKEN, foot);
    var onDesk = pose(deskPt.x, deskPt.y, d.T * s / 2, 0, s, 0, foot);
    var frames = home
      ? [
          { transform: onDesk, offset: 0, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
          { transform: pulled, offset: 0.74, easing: 'cubic-bezier(0.25, 0, 0.15, 1)' },
          { transform: onShelf, offset: 1 }
        ]
      : [
          { transform: onShelf, offset: 0, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
          { transform: pulled, offset: 0.24, easing: 'cubic-bezier(0.45, 0, 0.15, 1)' },
          { transform: onDesk, offset: 1 }
        ];
    box.style.transform = frames[0].transform;
    return box.animate(frames, { duration: home ? 700 : 760, fill: 'forwards' }).finished;
  }

  /* Taking and putting back ------------------------------------------------- */

  function take(i, instant) {
    var s = spines[i];
    open = i;
    if (!instant) document.dispatchEvent(new CustomEvent('book:take', { detail: { spine: s, index: i } }));
    s.setAttribute('aria-pressed', 'true');
    desk.classList.remove('is-empty');
    var cover = putCover(i);

    if (instant || reduced || !document.body.animate) {
      s.classList.add('is-out');
      putInfo(i);
      info.classList.add('shown');
      return;
    }

    cover.classList.add('is-hidden');
    // A book under the cursor is already leaning, so it carries on from there.
    var leaning = 0;
    try { if (s.matches(':focus-visible') || (s.matches(':hover') && window.matchMedia('(hover: hover)').matches)) leaning = LIFTED; } catch (e) {}
    s.classList.add('is-out');   // stands its slot up straight, to measure
    var from = center(s);
    var to = center(cover);
    var box = book3d(i);
    flying++;

    // On a phone the desk can be below the fold: scroll it in while the book flies.
    var r = desk.getBoundingClientRect();
    if (r.bottom > window.innerHeight) {
      window.scrollBy({ top: r.bottom - window.innerHeight + 24, behavior: 'smooth' });
    }

    fly(box, i, from, to, false, leaning).then(function () {
      box.remove();
      landed();
      if (open !== i) return;
      cover.classList.remove('is-hidden');
      putInfo(i);
      // Next frame, so the lines start from hidden and settle in.
      requestAnimationFrame(function () { info.classList.add('shown'); });
    });
  }

  // Send book i from the desk back to its slot.
  function sendHome(i) {
    var s = spines[i];
    s.setAttribute('aria-pressed', 'false');
    document.dispatchEvent(new CustomEvent('book:back', { detail: { spine: s, index: i } }));
    var cover = slot.querySelector('.cover');

    if (reduced || !document.body.animate || !cover) {
      s.classList.remove('is-out');
      if (cover) cover.remove();
      return Promise.resolve();
    }

    var from = center(s);
    var to = center(cover);
    var box = book3d(i);
    cover.remove();
    flying++;
    return fly(box, i, from, to, true).then(function () {
      s.classList.remove('is-out');
      box.remove();
      landed();
    });
  }

  // Taps don't get lost while a book is flying: the latest one waits for the
  // books to land, then happens.
  function landed() {
    flying--;
    if (flying || !queued) return;
    var q = queued;
    queued = null;
    requestAnimationFrame(q);
  }

  function choose(i) {
    hideName();
    if (flying) { queued = function () { choose(i); }; return; }
    if (open === i) { putBack(); return; }
    if (open >= 0) {
      // Handoff: the open book goes home while the new one comes out.
      var prev = open;
      clearInfo(null);
      sendHome(prev);
      take(i);
      return;
    }
    take(i);
  }

  function putBack() {
    if (flying) { queued = putBack; return; }
    if (open < 0) return;
    var i = open;
    open = -1;
    clearInfo(function () { if (open < 0) info.innerHTML = ''; });
    sendHome(i).then(function () {
      if (open < 0) desk.classList.add('is-empty');
      spines[i].focus({ preventScroll: true });
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && open >= 0) putBack();
  });

  // The book I'm reading right now starts out on the desk, open, so the page
  // opens on my words rather than an empty desk.
  var current = books.map(function (b, i) { return b.status === 'reading' ? i : -1; }).filter(function (i) { return i >= 0; })[0];
  if (current != null) take(current, true);
})();
