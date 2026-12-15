/*
 * library.js: builds the shelf and timeline from books.js, and opens a book
 * when its spine is clicked (or chosen with the keyboard).
 */
(function () {
  'use strict';

  var books = window.BOOKS || [];
  var shelf = document.getElementById('shelf');
  var timeline = document.getElementById('timeline');
  var panel = document.getElementById('open-book');
  var spines = [];
  var open = -1;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Spines vary a little in height and width, the way real books do. Fixed per
  // title so the shelf looks the same on every visit.
  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  var narrow = false;
  try { narrow = window.matchMedia('(max-width: 640px)').matches; } catch (e) {}

  var STATE = { read: 'Read', reading: 'Reading now', next: 'Up next' };

  // Group books by their timeline label, in the order the labels first appear.
  var groups = [];
  books.forEach(function (b, i) {
    var g = groups[groups.length - 1];
    if (!g || g.when !== b.when) { g = { when: b.when, items: [] }; groups.push(g); }
    g.items.push(i);
  });

  groups.forEach(function (g) {
    var box = el('div', 'group');
    g.items.forEach(function (i) {
      var b = books[i];
      var h = hash(b.title);
      var s = el('button', 'spine');
      s.type = 'button';
      s.style.setProperty('--c', b.color);
      s.style.setProperty('--k', b.ink);
      // Tall enough for the title, plus a little variety.
      s.style.height = Math.max(210, b.title.length * 8 + 64) + (h % 22) + 'px';
      s.style.width = (narrow ? 40 + (h % 8) : 46 + (h % 14)) + 'px';
      if (b.status === 'next') s.classList.add('is-next');
      if (i === books.length - 2 && books.length > 3) s.classList.add('lean');
      s.setAttribute('aria-label', b.title + ' by ' + b.author + ', ' + STATE[b.status].toLowerCase());
      s.appendChild(el('span', 'spine-title', b.title));
      if (b.status === 'reading') s.appendChild(el('span', 'ribbon'));
      s.addEventListener('click', function () { toggle(i); });
      spines[i] = s;
      box.appendChild(s);
    });
    shelf.appendChild(box);

    var li = el('li', g.when === 'Now' ? 'is-now' : '', g.when);
    timeline.appendChild(li);
  });

  // Line each timeline label up under its group of books.
  function align() {
    var boxes = shelf.querySelectorAll('.group');
    var labels = timeline.querySelectorAll('li');
    for (var i = 0; i < boxes.length; i++) {
      if (labels[i]) labels[i].style.width = boxes[i].offsetWidth + 'px';
    }
  }
  align();
  window.addEventListener('resize', align);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(align);

  /* Opening and putting back --------------------------------------------- */

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var FLY = 900;          // ms for the trip between shelf and card
  var busy = false;       // ignore clicks while a book is in the air
  var slumped = null;

  function toggle(i) {
    if (busy) return;
    if (open === i) { putBack(); return; }
    if (open >= 0) { settle(open); open = -1; }
    take(i);
  }

  // The book beside the gap slumps into it, like real books do.
  function slump(i) {
    var n = spines[i + 1] || spines[i - 1];
    if (!n) return;
    n.classList.add(spines[i + 1] ? 'slump-left' : 'slump-right');
    slumped = n;
  }

  function unslump() {
    if (slumped) slumped.classList.remove('slump-left', 'slump-right');
    slumped = null;
  }

  // Back on the shelf with no animation (used when switching books).
  function settle(i) {
    spines[i].classList.remove('is-open');
    spines[i].style.visibility = '';
    unslump();
    panel.hidden = true;
  }

  function fill(b) {
    panel.innerHTML = '';
    panel.classList.remove('landed');
    panel.style.setProperty('--c', b.color);
    panel.style.setProperty('--k', b.ink);

    var cover = el('div', 'cover' + (b.status === 'next' ? ' is-next' : ''));
    cover.setAttribute('aria-hidden', 'true');
    cover.appendChild(el('p', 'cover-title', b.title));
    cover.appendChild(el('p', 'cover-author', b.author));
    panel.appendChild(cover);

    var info = el('div', 'book-info');
    info.appendChild(el('h2', null, b.title));
    info.appendChild(el('p', 'by', 'by ' + b.author));
    var state = STATE[b.status] + (b.where ? ' · ' + b.where : '') +
      (b.status === 'read' && b.when ? ' · ' + b.when : '');
    info.appendChild(el('p', 'state' + (b.status === 'read' ? ' is-read' : ''), state));
    info.appendChild(el('p', 'about', b.about));
    if (b.note && b.note.trim()) {
      var note = el('p', 'note');
      note.appendChild(el('span', 'note-label', 'My take'));
      note.appendChild(document.createTextNode(b.note));
      info.appendChild(note);
    }
    var x = el('button', 'close', 'Put it back');
    x.type = 'button';
    x.addEventListener('click', putBack);
    info.appendChild(x);
    panel.appendChild(info);

    // Each line of the card settles in a beat after the one before.
    Array.prototype.forEach.call(info.children, function (c, k) { c.style.setProperty('--i', k); });
    return cover;
  }

  // A stand-in book that flies between the shelf and the card. It turns
  // edge-on halfway, which is where its spine face swaps for its cover.
  function flyer(b) {
    var f = el('div', 'flyer' + (b.status === 'next' ? ' is-next' : ''));
    f.style.setProperty('--c', b.color);
    f.style.setProperty('--k', b.ink);
    var face1 = el('div', 'face face-spine');
    face1.appendChild(el('span', 'spine-title', b.title));
    var face2 = el('div', 'face face-cover');
    face2.appendChild(el('p', 'cover-title', b.title));
    face2.appendChild(el('p', 'cover-author', b.author));
    f.appendChild(face1);
    f.appendChild(face2);
    document.body.appendChild(f);
    return { el: f, spine: face1, cover: face2 };
  }

  // A box centered on (cx, cy) with the size of rect r.
  function at(cx, cy, r) {
    return { left: (cx - r.width / 2) + 'px', top: (cy - r.height / 2) + 'px', width: r.width + 'px', height: r.height + 'px' };
  }

  // Shelf to card. The book lifts out, tips back, then turns edge-on; its size
  // changes only while it's edge-on, so it never looks stretched. With reverse
  // it plays card to shelf.
  function fly(fl, shelfRect, cardRect, reverse) {
    var s = shelfRect, c = cardRect;
    var sx = s.left + s.width / 2, sy = s.top + s.height / 2;
    var cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    var ly = sy - 70;                         // lifted out of the shelf
    function lerp(a, b, t) { return a + (b - a) * t; }
    var p = 'perspective(900px) ';
    var frames = [
      Object.assign(at(sx, sy, s), { transform: p + 'rotateZ(0deg) rotateY(0deg)', offset: 0 }),
      Object.assign(at(sx, ly, s), { transform: p + 'rotateZ(-7deg) rotateY(0deg)', offset: 0.28 }),
      Object.assign(at(lerp(sx, cx, 0.4), lerp(ly, cy, 0.3), s), { transform: p + 'rotateZ(-5deg) rotateY(88deg)', offset: 0.56 }),
      Object.assign(at(lerp(sx, cx, 0.6), lerp(ly, cy, 0.55), c), { transform: p + 'rotateZ(-3deg) rotateY(88deg)', offset: 0.68 }),
      Object.assign(at(cx, cy, c), { transform: p + 'rotateZ(0deg) rotateY(0deg)', offset: 1 })
    ];
    if (reverse) frames = frames.reverse().map(function (f) { f.offset = 1 - f.offset; return f; });
    var timing = { duration: FLY, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' };
    // Faces swap at the edge-on moment.
    var swap = reverse ? 0.38 : 0.62;
    var first = [{ opacity: 1 }, { opacity: 1, offset: swap }, { opacity: 0, offset: swap + 0.01 }, { opacity: 0 }];
    var second = [{ opacity: 0 }, { opacity: 0, offset: swap }, { opacity: 1, offset: swap + 0.01 }, { opacity: 1 }];
    fl.spine.animate(reverse ? second : first, timing);
    fl.cover.animate(reverse ? first : second, timing);
    return fl.el.animate(frames, timing).finished;
  }

  // Make sure the card will be on screen before the book sets off for it.
  function bringIntoView() {
    var r = panel.getBoundingClientRect();
    var over = r.bottom - (window.innerHeight - 24);
    if (over <= 0) return Promise.resolve();
    window.scrollBy({ top: Math.min(over, r.top - 80), behavior: reduced ? 'auto' : 'smooth' });
    return new Promise(function (done) { setTimeout(done, reduced ? 0 : 420); });
  }

  function take(i) {
    var b = books[i];
    var s = spines[i];
    open = i;
    s.classList.add('is-open');
    var cover = fill(b);
    panel.hidden = false;

    if (reduced || !panel.animate) { panel.classList.add('landed'); return; }

    busy = true;
    panel.style.visibility = 'hidden';
    bringIntoView().then(function () {
      var from = s.getBoundingClientRect();
      var to = cover.getBoundingClientRect();
      var fl = flyer(b);
      s.style.visibility = 'hidden';
      slump(i);
      return fly(fl, from, to, false).then(function () {
        panel.style.visibility = '';
        panel.classList.add('landed');
        fl.el.remove();
        busy = false;
      });
    });
  }

  function putBack() {
    if (open < 0 || busy) return;
    var i = open;
    var b = books[i];
    var s = spines[i];
    var cover = panel.querySelector('.cover');

    if (reduced || !panel.animate || !cover) { settle(i); open = -1; s.focus(); return; }

    busy = true;
    var from = cover.getBoundingClientRect();
    var fl = flyer(b);
    panel.hidden = true;               // the page can shift when the card goes,
    var to = s.getBoundingClientRect(); // so find the slot after that
    fly(fl, to, from, true).then(function () {
      fl.el.remove();
      settle(i);
      open = -1;
      busy = false;
      s.focus({ preventScroll: true });
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && open >= 0) putBack();
  });
})();
