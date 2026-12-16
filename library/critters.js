/*
 * critters.js: a little bird that lives on the shelf, and a mouse that
 * sometimes hides behind a book. Both are small and quiet on purpose: things
 * to notice, never the point of the page.
 *
 * The bird perches on top of a book. Now and then it turns its head, flicks
 * its tail or blinks, and every so often it hops to a neighbouring book. When
 * you take a book off the shelf it flutters up (with one soft chirp, only if
 * the page is allowed to make sound) and settles somewhere else: another book,
 * or the top edge of the desk to look at what you picked. When the book goes
 * back it may wander home.
 *
 * Once in a while, lifting a book uncovers a mouse sitting behind it. It
 * startles, then scurries along the shelf and out of sight. At most twice a
 * visit.
 *
 * library.js tells us what happens with 'book:take' and 'book:back' events.
 * With reduced motion the bird just sits still and the mouse stays hidden.
 */
(function () {
  'use strict';

  var stage = document.querySelector('.stage');
  var shelfWrap = document.querySelector('.shelf-wrap');
  var board = document.querySelector('.board');
  var desk = document.getElementById('desk');
  if (!stage || !board) return;

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  // For checking the page: ?mouse=always uncovers the mouse every time.
  var forceMouse = /[?&]mouse=always\b/.test(location.search);

  var layer = document.createElement('div');
  layer.className = 'critters';
  layer.setAttribute('aria-hidden', 'true');
  stage.appendChild(layer);

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function local(r) { var s = stage.getBoundingClientRect(); return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }; }

  /* The bird --------------------------------------------------------------- */

  // A small songbird seen from the side, about 26px long, feet at (20, 30) of
  // the drawing so it stands exactly on whatever it perches on. Brown back,
  // pale breast, a darker cap, folded wing with two pale bars.
  var bird = document.createElement('div');
  bird.className = 'bird';
  bird.innerHTML =
    '<span class="shadow"></span>' +
    '<svg viewBox="0 0 40 31" width="30" height="23">' +
      '<g class="b-flip">' +
        '<g class="b-tail"><path d="M10.5 16.5 L1 12.4 L1.6 15 L0.6 17.8 L10.2 20.2 Z" fill="#5e4a3a"/></g>' +
        '<g class="b-legs" stroke="#6b5444" stroke-width="1.1" stroke-linecap="round" fill="none">' +
          '<path d="M17.4 23.5 L16.6 30 M15 30 L18.4 30"/><path d="M21 23.6 L21 30 M19.6 30 L22.8 30"/>' +
        '</g>' +
        '<ellipse cx="19" cy="18" rx="10" ry="7" fill="#7d6450"/>' +
        '<path d="M11.5 19.5 Q19 27.5 27.8 18.6 Q26 24.2 19.4 24.6 Q14 24.6 11.5 19.5 Z" fill="#dccbb2"/>' +
        '<g class="b-head">' +
          '<circle cx="27.4" cy="11.6" r="5.6" fill="#7d6450"/>' +
          '<path d="M22.2 10.4 Q24 5.6 28.6 6.1 Q31.8 6.7 32.6 9.6 Q28 8.4 22.2 10.4 Z" fill="#4f3d30"/>' +
          '<path d="M24.6 14.4 Q28.4 17.4 32.2 13.4 Q31.6 16.8 27.6 17.2 Q25.4 16.8 24.6 14.4 Z" fill="#dccbb2"/>' +
          '<path d="M32.4 10.9 L36.6 12.2 L32.5 13.5 Z" fill="#c9973f"/>' +
          '<g class="b-eye"><circle cx="29.6" cy="10.6" r="1.15" fill="#1d1510"/><circle cx="30" cy="10.2" r="0.35" fill="#fff"/></g>' +
        '</g>' +
        '<g class="b-wing"><path d="M13 13.6 Q21 11.4 26.2 15.2 Q22.8 21.6 12.2 21.4 Q10.6 17.6 13 13.6 Z" fill="#614c3c"/>' +
          '<path d="M15.6 15.2 Q20 14 23.6 16" stroke="#cdb79a" stroke-width="0.9" fill="none" stroke-linecap="round"/>' +
          '<path d="M14.6 17.8 Q19.4 17 22.8 18.6" stroke="#cdb79a" stroke-width="0.9" fill="none" stroke-linecap="round"/></g>' +
      '</g>' +
    '</svg>';
  layer.appendChild(bird);

  var at = null;          // the perch the bird is on
  var pos = { x: 0, y: 0 };
  var facing = 1;         // 1 faces right, -1 left
  var busy = false;       // flying or hopping
  var idleTimer = 0, wanderTimer = 0;

  function place(x, y) {
    pos.x = x; pos.y = y;
    bird.style.transform = 'translate(' + (x - 15).toFixed(1) + 'px,' + (y - 23).toFixed(1) + 'px)';
  }
  function face(dir) {
    facing = dir;
    bird.classList.toggle('left', dir < 0);
  }

  // Everywhere the bird can stand: the top of each book on the shelf, a few
  // spots along the top of the desk, and the top of the book on the desk.
  function perches() {
    var list = [];
    document.querySelectorAll('.spine').forEach(function (s) {
      if (s.classList.contains('is-out') || s.classList.contains('is-next')) return;
      var r = local(s.getBoundingClientRect());
      if (r.w < 1) return;
      // Keep perches the visitor can see (the shelf can scroll sideways).
      var w = local(shelfWrap.getBoundingClientRect());
      if (r.x + r.w / 2 < w.x + 10 || r.x + r.w / 2 > w.x + w.w - 10) return;
      list.push({ kind: 'book', el: s, x: r.x + r.w / 2, y: r.y });
    });
    if (desk) {
      var d = local(desk.getBoundingClientRect());
      [0.78, 0.9].forEach(function (f) { list.push({ kind: 'desk', x: d.x + d.w * f, y: d.y }); });
      var cover = desk.querySelector('.cover:not(.is-hidden)');
      if (cover) { var c = local(cover.getBoundingClientRect()); list.push({ kind: 'cover', x: c.x + c.w * 0.6, y: c.y }); }
    }
    return list;
  }

  function same(a, b) { return a && b && (a.el ? a.el === b.el : (a.kind === b.kind && Math.abs(a.x - b.x) < 2)); }

  function refresh() {
    // Keep the bird standing on its perch when the layout moves.
    if (busy || !at) return;
    var p = perches().filter(function (q) { return same(q, at); })[0];
    if (p) { at = p; place(p.x, p.y); }
    else settleSomewhere();
  }

  function settleSomewhere() {
    var list = perches().filter(function (p) { return p.kind === 'book'; });
    if (!list.length) return;
    at = list[list.length - 1];
    place(at.x, at.y);
  }

  /* Small things while sitting ---------------------------------------------- */

  function fidget() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (!busy && !document.hidden) {
        var move = pick(['look', 'look', 'tail', 'blink', 'blink', 'turn']);
        if (move === 'turn') face(-facing);
        else { bird.classList.add(move); setTimeout(function () { bird.classList.remove(move); }, move === 'look' ? 1400 : 360); }
      }
      fidget();
    }, rand(2600, 6500));
  }

  // Every so often, hop to the next book over.
  function wander() {
    clearTimeout(wanderTimer);
    wanderTimer = setTimeout(function () {
      if (!busy && !document.hidden && at && at.kind === 'book') {
        var list = perches().filter(function (p) { return p.kind === 'book' && !same(p, at); });
        var near = list.filter(function (p) { return Math.abs(p.x - at.x) < 60; });
        if (near.length) hop(pick(near));
      }
      wander();
    }, rand(16000, 30000));
  }

  /* Moving ------------------------------------------------------------------ */

  function frames(ms, step) {
    return new Promise(function (done) {
      var t0 = performance.now();
      (function tick(now) {
        var t = Math.min(1, (now - t0) / ms);
        step(t);
        if (t < 1) requestAnimationFrame(tick); else done();
      })(t0);
    });
  }

  // A hop: a small arc, legs tucked in the air.
  function hop(to) {
    busy = true;
    face(to.x >= pos.x ? 1 : -1);
    var a = { x: pos.x, y: pos.y };
    bird.classList.add('hopping');
    var lift = 10 + Math.abs(to.y - a.y) * 0.4;
    return frames(300 + Math.abs(to.x - a.x) * 2, function (t) {
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var y = a.y + (to.y - a.y) * e - Math.sin(Math.PI * t) * lift;
      place(a.x + (to.x - a.x) * e, y);
    }).then(function () {
      bird.classList.remove('hopping');
      at = to; busy = false;
    });
  }

  // A flight: up and over in an arc, wings beating, then a little settle.
  function fly(to, chirpFirst) {
    busy = true;
    if (chirpFirst) chirp();
    face(to.x >= pos.x ? 1 : -1);
    var a = { x: pos.x, y: pos.y };
    var dist = Math.hypot(to.x - a.x, to.y - a.y);
    var lift = 34 + dist * 0.22;
    bird.classList.add('flying');
    return frames(Math.min(1500, 650 + dist * 1.6), function (t) {
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var y = a.y + (to.y - a.y) * e - Math.sin(Math.PI * e) * lift;
      place(a.x + (to.x - a.x) * e, y);
    }).then(function () {
      bird.classList.remove('flying');
      bird.classList.add('landing');
      return wait(260);
    }).then(function () {
      bird.classList.remove('landing');
      at = to; busy = false;
    });
  }

  /* One soft chirp ------------------------------------------------------------ */

  // Two quick, quiet whistles, made on the spot. Browsers only allow sound
  // after the visitor has clicked something, so the first chirp comes after
  // taking a book, and never on load.
  var audio = null;
  function chirp() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var t = audio.currentTime + 0.02;
      [[0, 3400, 4300], [0.11, 3700, 4700]].forEach(function (n) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(n[1], t + n[0]);
        o.frequency.exponentialRampToValueAtTime(n[2], t + n[0] + 0.07);
        g.gain.setValueAtTime(0.0001, t + n[0]);
        g.gain.exponentialRampToValueAtTime(0.03, t + n[0] + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[0] + 0.085);
        o.connect(g).connect(audio.destination);
        o.start(t + n[0]); o.stop(t + n[0] + 0.1);
      });
    } catch (e) {}
  }

  /* The mouse ------------------------------------------------------------------ */

  var mice = 0;
  function mouse(spine) {
    var r = local(spine.getBoundingClientRect());
    var b = local(board.getBoundingClientRect());
    var w = local(shelfWrap.getBoundingClientRect());
    var m = document.createElement('div');
    m.className = 'mouse';
    m.innerHTML =
      '<svg viewBox="0 0 34 16" width="26" height="12">' +
        '<path class="m-tail" d="M3 12.5 Q-2 9 2.5 5.5" stroke="#b39a8c" stroke-width="1" fill="none" stroke-linecap="round"/>' +
        '<ellipse cx="13" cy="11" rx="9.5" ry="4.8" fill="#8f857c"/>' +
        '<ellipse cx="22.6" cy="9.4" rx="5.4" ry="3.9" fill="#8f857c"/>' +
        '<g class="m-ear"><circle cx="20.6" cy="5.2" r="2.6" fill="#8f857c"/><circle cx="20.6" cy="5.4" r="1.5" fill="#d8a9a0"/></g>' +
        '<circle cx="24.6" cy="8.4" r="0.95" fill="#1a1412"/>' +
        '<circle cx="28" cy="10" r="0.9" fill="#d8a9a0"/>' +
        '<g class="m-feet" stroke="#7a7068" stroke-width="1.1" stroke-linecap="round"><path class="m-f1" d="M10 15 L10.6 15.6"/><path class="m-f2" d="M17 15 L17.6 15.6"/></g>' +
      '</svg>';
    layer.appendChild(m);
    // It sits right where the book stood, on the shelf.
    var x = r.x + r.w / 2, y = b.y;
    var dir = (x - w.x < w.x + w.w - x) ? -1 : 1;   // out the nearer end
    m.classList.toggle('left', dir < 0);
    function put(px) { m.style.transform = 'translate(' + (px - 13).toFixed(1) + 'px,' + (y - 12).toFixed(1) + 'px)'; }
    put(x);
    var end = dir < 0 ? w.x - 6 : w.x + w.w + 6;
    // A beat for the book to lift, then it startles, then it's gone.
    return wait(380).then(function () {
      m.classList.add('startle');
      return wait(420);
    }).then(function () {
      m.classList.remove('startle');
      m.classList.add('running');
      var from = x;
      return frames(Math.abs(end - from) * 2.6 + 120, function (t) {
        var e = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
        var px = from + (end - from) * e;
        put(px);
        // Slip out of sight past the end of the shelf.
        var left = dir < 0 ? px - w.x : w.x + w.w - px;
        m.style.opacity = Math.max(0, Math.min(1, left / 14));
      });
    }).then(function () { m.remove(); });
  }

  /* What happens on the shelf ------------------------------------------------ */

  document.addEventListener('book:take', function (ev) {
    var spine = ev.detail && ev.detail.spine;
    if (!spine || reduced) return;
    if ((forceMouse || (mice < 2 && Math.random() < 0.2)) && !spine.classList.contains('is-next')) { mice++; mouse(spine); }
    if (busy) return;
    var onIt = at && at.el === spine;
    // Off it goes when its book is taken; otherwise it sometimes comes to look.
    if (onIt || Math.random() < 0.45) {
      setTimeout(function () {
        if (busy) return;
        var list = perches().filter(function (p) { return !same(p, at) && p.el !== spine; });
        var desks = list.filter(function (p) { return p.kind !== 'book'; });
        var to = (!onIt || Math.random() < 0.5) && desks.length ? pick(desks) : pick(list.filter(function (p) { return p.kind === 'book'; }) .concat(desks));
        if (to) fly(to, true);
      }, onIt ? 60 : 900);
    }
  });

  document.addEventListener('book:back', function () {
    if (reduced || busy || !at || at.kind === 'book') return;
    // Its book is leaving the desk: hop off right away.
    if (at.kind === 'cover') {
      var books0 = perches().filter(function (p) { return p.kind === 'book'; });
      if (books0.length) fly(pick(books0), false);
      return;
    }
    // From the desk, wander back to the shelf after a moment.
    setTimeout(function () {
      if (busy || !at || at.kind === 'book') return;
      var books = perches().filter(function (p) { return p.kind === 'book'; });
      if (books.length) fly(pick(books), false);
    }, rand(900, 2200));
  });

  /* Start ---------------------------------------------------------------------- */

  function start() {
    settleSomewhere();
    face(-1);
    bird.classList.add('shown');
    if (reduced) return;
    fidget();
    wander();
  }
  window.addEventListener('resize', function () { clearTimeout(start.t); start.t = setTimeout(refresh, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(start, 200); });
  else setTimeout(start, 200);
})();
