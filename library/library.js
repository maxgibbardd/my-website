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

  function toggle(i) {
    if (open === i) { close(); return; }
    show(i);
  }

  function close() {
    if (open >= 0) spines[open].classList.remove('is-open');
    open = -1;
    panel.hidden = true;
  }

  function show(i) {
    if (open >= 0) spines[open].classList.remove('is-open');
    open = i;
    var b = books[i];
    spines[i].classList.add('is-open');

    panel.innerHTML = '';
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
    x.addEventListener('click', function () { var s = spines[open]; close(); if (s) s.focus(); });
    info.appendChild(x);
    panel.appendChild(info);

    // Restart the settle-in animation for each book.
    panel.hidden = true;
    void panel.offsetWidth;
    panel.hidden = false;
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && open >= 0) { var s = spines[open]; close(); s.focus(); }
  });
})();
