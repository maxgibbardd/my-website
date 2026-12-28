/*
 * library.js: the shelf, the timeline, and the desk.
 *
 * Books are drawn to scale from books.js (height in inches, page count), so a
 * thin essay looks thin and a fat novel looks fat.
 *
 * Taking a book: it slides straight up out of its slot, then glides to the desk
 * while turning, so its spine rotates round to its cover the way a real book
 * does in your hand. The flying book is a small 3D box (cover, spine, page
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
  var timeline = $('timeline');
  var desk = $('desk');
  var slot = $('slot');
  var info = $('info');

  var reduced = false, narrow = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    narrow = window.matchMedia('(max-width: 720px)').matches;
  } catch (e) {}

  // Pixels per inch of book: on the shelf, and on the desk.
  var SPINE = 27;
  var COVER = narrow ? 17 : 24;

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

  /* Shelf and timeline ----------------------------------------------------- */

  var spines = [];
  var groups = [];
  books.forEach(function (b, i) {
    var g = groups[groups.length - 1];
    if (!g || g.when !== b.when) { g = { when: b.when, items: [] }; groups.push(g); }
    g.items.push(i);
  });

  groups.forEach(function (g) {
    var box = el('div', 'group');
    g.items.forEach(function (i) {
      var b = books[i], d = dims[i];
      var s = el('button', 'spine' + (b.status === 'next' ? ' is-next' : ''));
      s.type = 'button';
      s.style.setProperty('--c', b.color);
      s.style.setProperty('--k', b.ink);
      s.style.height = d.H + 'px';
      s.style.width = d.T + 'px';
      s.setAttribute('aria-label', b.title + ' by ' + b.author + ', ' + STATE[b.status].toLowerCase());
      s.setAttribute('aria-pressed', 'false');
      s.appendChild(el('span', 'hit'));
      var t = el('span', 'spine-title', b.title);
      t.style.fontSize = titleSize(d.T) + 'px';
      s.appendChild(t);
      if (b.status === 'reading') s.appendChild(el('span', 'ribbon'));
      s.addEventListener('click', function () { choose(i); });
      spines[i] = s;
      box.appendChild(s);
    });
    shelf.appendChild(box);
    timeline.appendChild(el('li', g.when === 'Now' ? 'is-now' : '', g.when));
  });

  // Every book aims for a target 44px wide (L1). A thin one borrows what its
  // neighbors can spare, and the end ones reach past the shelf's edge. On a
  // phone they all get there; with a mouse the thinnest may stop short.
  // Targets meet but never overlap, so a tap always picks the nearest book.
  (function () {
    var MIN = 44, GAP = 3, at = [], x = 0, i;
    dims.forEach(function (d) { at.push({ l: x - GAP / 2, r: x + d.T + GAP / 2, x: x, T: d.T }); x += d.T + GAP; });
    if (!at.length) return;
    function w(c) { return c ? c.r - c.l : Infinity; }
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
      var h = spines[k].querySelector('.hit');
      h.style.left = (c.l - c.x) + 'px';
      h.style.right = (c.x + c.T - c.r) + 'px';
    });
  })();

  // The book under the cursor (or keyboard focus) says its name, level and easy
  // to read, above the shelf (L2).
  var name = el('div', 'spine-name');
  name.setAttribute('aria-hidden', 'true');
  shelf.parentNode.appendChild(name);
  function showName(i) {
    var s = spines[i], wrap = shelf.parentNode;
    name.textContent = books[i].title;
    var r = s.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    var x = r.left + r.width / 2 - w.left + wrap.scrollLeft - name.offsetWidth / 2;
    name.style.left = Math.max(0, Math.min(wrap.scrollWidth - name.offsetWidth, x)) + 'px';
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

  // The books stand together, so the labels under them need more room than the
  // books do. Each label sits as near its books as the others allow, with a line
  // from it up to a bracket under them.
  var NS = 'http://www.w3.org/2000/svg', links = document.createElementNS(NS, 'svg'), DROP = 34;
  links.setAttribute('class', 'links');
  links.setAttribute('aria-hidden', 'true');
  function align() {
    var boxes = [].slice.call(shelf.querySelectorAll('.group')), labels = [].slice.call(timeline.querySelectorAll('li'));
    var gap = narrow ? 14 : 20, widths = labels.map(function (l) { return l.offsetWidth; });
    var need = widths.reduce(function (a, w) { return a + w + gap; }, -gap);
    [shelf, board, timeline].forEach(function (n) { n.style.minWidth = 'max(100%, ' + Math.ceil(need) + 'px)'; });
    var room = timeline.clientWidth, base = timeline.getBoundingClientRect().left;
    var spans = boxes.map(function (b) { var r = b.getBoundingClientRect(); return { l: r.left - base, r: r.right - base }; });
    // Labels that would overlap move apart together, so none strays further than it must.
    var runs = [];
    spans.forEach(function (sp, n) {
      var run = { want: (sp.l + sp.r - widths[n]) / 2, w: widths[n], count: 1, sum: (sp.l + sp.r - widths[n]) / 2, items: [n] };
      while (runs.length) {
        var p = runs[runs.length - 1];
        if (p.want + p.w + gap <= run.want) break;
        runs.pop();
        run = { w: p.w + gap + run.w, count: p.count + run.count, sum: p.sum + run.sum - run.count * (p.w + gap), items: p.items.concat(run.items) };
        run.want = run.sum / run.count;
      }
      runs.push(run);
    });
    while (links.firstChild) links.removeChild(links.firstChild);
    runs.forEach(function (run) {
      var x = Math.max(0, Math.min(room - run.w, run.want));
      run.items.forEach(function (n) {
        var from = (spans[n].l + spans[n].r) / 2, to = x + widths[n] / 2, a = spans[n].l + 1.5, b = spans[n].r - 1.5;
        labels[n].style.left = x + 'px';
        var line = document.createElementNS(NS, 'path');
        line.setAttribute('d', 'M' + a + ' 0V4H' + b + 'V0M' + from + ' 4C' + from + ' ' + (DROP * 0.62) + ' ' + to + ' ' + (DROP * 0.42) + ' ' + to + ' ' + DROP);
        if (groups[n].when === 'Now') line.setAttribute('class', 'is-now');
        links.appendChild(line);
        x += widths[n] + gap;
      });
    });
  }
  var board = shelf.parentNode.querySelector('.board');
  timeline.appendChild(links);
  align();
  window.addEventListener('resize', align);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(align);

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
    var t = el('span', 'spine-title', b.title);
    t.style.fontSize = titleSize(d.T) + 'px';
    spine.appendChild(t);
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
  function pose(x, y, z, turn, scale) {
    return 'translate(' + x + 'px,' + y + 'px) perspective(1600px) translateZ(' + (-z) + 'px) rotateY(' + turn + 'deg) scale(' + scale + ')';
  }

  // Shelf to desk, or with home=true, desk back to shelf.
  function fly(box, i, shelfPt, deskPt, home) {
    var d = dims[i];
    var s = d.cH / d.H;
    var lift = Math.min(d.H * 0.45, 110);
    var onShelf = pose(shelfPt.x, shelfPt.y, d.W / 2, 90, 1);
    var pulled = pose(shelfPt.x, shelfPt.y - lift, d.W / 2, 90, 1);
    var onDesk = pose(deskPt.x, deskPt.y, d.T * s / 2, 0, s);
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
    var from = center(s);
    var to = center(cover);
    var box = book3d(i);
    s.classList.add('is-out');
    flying++;

    // On a phone the desk can be below the fold: scroll it in while the book flies.
    var r = desk.getBoundingClientRect();
    if (r.bottom > window.innerHeight) {
      window.scrollBy({ top: r.bottom - window.innerHeight + 24, behavior: 'smooth' });
    }

    fly(box, i, from, to, false).then(function () {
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
