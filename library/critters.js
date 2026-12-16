/*
 * critters.js: a little bird that lives on the shelf, and a mouse that
 * sometimes hides behind a book. Both are small and quiet on purpose: things
 * to notice, never the point of the page.
 *
 * The bird perches on top of a book. It moves the way small birds do: still
 * most of the time, then a few quick things in a row (darting head turns, a
 * tail flick, a blink, a preen, a fluff, a tiny hop to turn round). Every so
 * often it hops along a book or three. Every jump starts with a crouch and
 * ends with a squash and a lifted tail; flights bound along in bursts of
 * wingbeats and short glides, and flare to brake before landing. When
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
      '<g class="b-flip"><g class="b-pose">' +
        '<g class="b-tail"><path d="M10.5 16.5 L1 12.4 L1.6 15 L0.6 17.8 L10.2 20.2 Z" fill="#5e4a3a"/></g>' +
        '<g class="b-legs" stroke="#6b5444" stroke-width="1.1" stroke-linecap="round" fill="none">' +
          '<path d="M17.4 23.5 L16.6 30 M15 30 L18.4 30"/><path d="M21 23.6 L21 30 M19.6 30 L22.8 30"/>' +
        '</g>' +
        '<g class="b-breathe">' +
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
      '</g></g>' +
    '</svg>';
  layer.appendChild(bird);

  var poseEl = bird.querySelector('.b-pose');
  var head = bird.querySelector('.b-head');

  var at = null;          // the perch the bird is on
  var pos = { x: 0, y: 0 };
  var facing = 1;         // 1 faces right, -1 left
  var busy = false;       // flying, hopping or turning
  var idleTimer = 0, wanderTimer = 0;

  function place(x, y) {
    pos.x = x; pos.y = y;
    bird.style.transform = 'translate(' + (x - 15).toFixed(1) + 'px,' + (y - 23).toFixed(1) + 'px)';
  }
  function face(dir) {
    facing = dir;
    bird.classList.toggle('left', dir < 0);
  }

  // The body's pose: how far it tips nose-up (pitch, degrees) and how much it
  // squashes or stretches. Squash happens about the feet so it stays planted;
  // the tip happens about the middle of the body, as it does in the air.
  var P = { p: 0, sx: 1, sy: 1 };
  function pose(o) {
    for (var k in o) P[k] = o[k];
    poseEl.setAttribute('transform',
      'rotate(' + (-P.p).toFixed(2) + ' 19 19) translate(20 30) scale(' + P.sx.toFixed(3) + ' ' + P.sy.toFixed(3) + ') translate(-20 -30)');
  }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function tween(to, ms, ease) {
    var from = { p: P.p, sx: P.sx, sy: P.sy };
    ease = ease || easeOut;
    return frames(ms, function (t) {
      var e = ease(t), o = {};
      for (var k in to) o[k] = from[k] + (to[k] - from[k]) * e;
      pose(o);
    });
  }
  function lookAt(deg) { head.style.transform = deg ? 'rotate(' + deg + 'deg)' : ''; }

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

  function same(a, b) {
    if (!a || !b) return false;
    if (a.el || b.el) return a.el === b.el;
    if (a.kind === 'cover') return b.kind === 'cover';    // whichever book is on the desk
    return a.kind === b.kind && Math.abs(a.x - b.x) < 2;
  }
  // The current version of a perch, or nothing if it's gone (its book was
  // taken, or the book on the desk was put back).
  function current(p) { return perches().filter(function (q) { return same(q, p); })[0]; }

  // Somewhere else to go when the perch it's on or heading for disappears.
  function elsewhere(from) {
    var list = perches().filter(function (p) { return !same(p, from); });
    var books = list.filter(function (p) { return p.kind === 'book'; });
    return pick(books.length ? books : list);
  }

  // Called whenever the bird finishes moving, and every so often while it
  // sits: books get taken and put back quickly, so make sure there's still
  // something under its feet.
  function check() {
    if (busy || !at) return;
    var p = current(at);
    if (p) { at = p; if (Math.abs(p.x - pos.x) > 0.5 || Math.abs(p.y - pos.y) > 0.5) place(p.x, p.y); return; }
    var to = elsewhere(at);
    if (!to) return;
    if (reduced) { at = to; place(to.x, to.y); return; }
    fly(to, false, true);
  }

  function refresh() { check(); }

  function settleSomewhere() {
    var list = perches().filter(function (p) { return p.kind === 'book'; });
    if (!list.length) return;
    at = list[list.length - 1];
    place(at.x, at.y);
  }

  /* Small things while sitting ---------------------------------------------- */

  // Real small birds are still most of the time, then do a few quick things
  // in a row. Head turns are darts that hold, not slow sweeps.
  // Head darts give way the moment the bird has somewhere to be.
  function glance(deg) { if (!busy) lookAt(deg); }
  var fidgeting = false;
  var moves = {
    look: function () {
      var n = 2 + Math.floor(Math.random() * 3), chain = Promise.resolve();
      for (var i = 0; i < n; i++) (function () {
        chain = chain.then(function () { glance(pick([-18, -10, -4, 6, 12])); return wait(rand(260, 900)); });
      })();
      return chain.then(function () { glance(0); });
    },
    tail: function () {
      bird.classList.add('tail');
      return tween({ p: -3 }, 70).then(function () {
        bird.classList.remove('tail');
        return tween({ p: 0 }, 160);
      });
    },
    blink: function () {
      bird.classList.add('blink');
      return wait(110).then(function () { bird.classList.remove('blink'); });
    },
    turn: function () { busy = true; return turn().then(function () { busy = false; }); },
    preen: function () {
      // Tuck the beak into the wing for a moment, a couple of little nibbles.
      glance(42);
      return wait(rand(260, 420)).then(function () { glance(34); return wait(140); })
        .then(function () { glance(44); return wait(rand(300, 600)); })
        .then(function () { glance(0); });
    },
    fluff: function () {
      return tween({ sx: 1.08, sy: 1.07 }, 130).then(function () { return wait(rand(200, 360)); })
        .then(function () { return tween({ sx: 0.98, sy: 0.99 }, 90); })
        .then(function () { return tween({ sx: 1, sy: 1 }, 140); });
    }
  };
  var repertoire = ['look', 'look', 'look', 'blink', 'blink', 'tail', 'tail', 'turn', 'preen', 'fluff'];

  function fidget(soon) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (busy || document.hidden) return fidget();
      fidgeting = true;
      moves[pick(repertoire)]().then(function () {
        fidgeting = false;
        // Sometimes one thing leads straight into another.
        fidget(Math.random() < 0.35);
      });
    }, soon ? rand(250, 800) : rand(2400, 7000));
  }

  // Every so often, hop along the shelf: one to three books, the way it's
  // facing more often than not, glancing ahead first.
  function wander() {
    clearTimeout(wanderTimer);
    wanderTimer = setTimeout(function () {
      if (busy || fidgeting || document.hidden || !at || at.kind !== 'book') return wander();
      var dir = Math.random() < 0.7 ? facing : -facing;
      var books = perches().filter(function (p) { return p.kind === 'book' && !same(p, at) && (p.x - at.x) * dir > 0; })
        .sort(function (a, b) { return Math.abs(a.x - at.x) - Math.abs(b.x - at.x); });
      var path = [], from = at, n = 1 + Math.floor(Math.random() * 3);
      for (var i = 0; i < books.length && path.length < n; i++) {
        if (Math.abs(books[i].x - from.x) > 60) break;
        path.push(books[i]); from = books[i];
      }
      if (!path.length) { wander(); return; }
      busy = true;
      lookAt(-6);
      var chain = wait(rand(200, 450)).then(function () { lookAt(0); });
      path.forEach(function (p, i) {
        chain = chain.then(function () {
          // If a book was taken mid-walk and it flew off instead, the walk is over.
          if (i > 0 && !same(at, path[i - 1])) return;
          return hop(p);
        })
          .then(function () { return i < path.length - 1 ? wait(rand(120, 380)) : null; });
      });
      chain.then(function () { busy = false; check(); wander(); });
    }, rand(16000, 30000));
  }

  /* Moving ------------------------------------------------------------------ */

  function frames(ms, step) {
    return new Promise(function (done) {
      var t0 = performance.now();
      (function tick(now) {
        var t = Math.min(1, Math.max(0, (now - t0) / ms));
        step(t);
        if (t < 1) requestAnimationFrame(tick); else done();
      })(t0);
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // Touching down: a squash, the tail lifts for balance, a small rebound.
  function land(big) {
    bird.classList.remove('air', 'tuck');
    bird.classList.add('tailup');
    pose({ p: big ? 6 : 3, sx: big ? 1.12 : 1.08, sy: big ? 0.8 : 0.86 });
    return tween({ p: -1, sx: 0.97, sy: 1.04 }, big ? 110 : 80).then(function () {
      bird.classList.remove('tailup');
      return tween({ p: 0, sx: 1, sy: 1 }, big ? 170 : 120);
    });
  }

  // A crouch before every jump, quicker when startled.
  function crouch(ms) { return tween({ p: -6, sx: 1.07, sy: 0.85 }, ms); }

  // Turning round is a tiny hop on the spot, flipping at the top.
  function turn() {
    lookAt(0);
    return crouch(70).then(function () {
      bird.classList.add('air', 'tuck');
      var y0 = pos.y, x0 = pos.x, flipped = false;
      pose({ p: 0, sx: 0.97, sy: 1.05 });
      return frames(150, function (t) {
        if (!flipped && t > 0.45) { flipped = true; face(-facing); }
        place(x0, y0 - 16 * t * (1 - t));
      });
    }).then(function () { return land(false); });
  }

  // A hop: quick and springy, a real little jump rather than a glide.
  function hop(to) {
    var dir = to.x >= pos.x ? 1 : -1;
    var ready = dir !== facing ? turn().then(function () { return wait(rand(100, 220)); }) : Promise.resolve();
    return ready.then(function () { return crouch(80); }).then(function () {
      var a = { x: pos.x, y: pos.y };
      var d = Math.abs(to.x - a.x), dy = to.y - a.y;
      bird.classList.add('air', 'tuck');
      // A big jump up to a taller book takes a quick flick of the wings.
      if (dy < -24) bird.classList.add('flap');
      var H = 6 + d * 0.08 + Math.max(0, -dy) * 0.6;
      return frames(Math.min(300, 150 + d * 1.5), function (t) {
        place(a.x + (to.x - a.x) * t, a.y + dy * t - 4 * H * t * (1 - t));
        var vy = dy - 4 * H * (1 - 2 * t);           // up is negative
        pose({ p: clamp(-vy * 0.5, -10, 10), sx: 1 - 0.03 * (1 - t), sy: 1 + 0.06 * (1 - t) });
      });
    }).then(function () {
      bird.classList.remove('flap');
      var now = current(to);
      if (!now) return onward(to);
      at = now; place(now.x, now.y);
      return land(false);
    });
  }

  // The spot it was landing on is gone: keep going, straight into a flight
  // somewhere else, without touching down on thin air.
  function onward(gone) {
    bird.classList.remove('air', 'tuck', 'flap', 'glide', 'flare');
    var to = elsewhere(gone);
    busy = false;
    if (!to) { at = gone; return Promise.resolve(); }
    return fly(to, false, true, true);
  }

  // A flight: a jump into a burst of wingbeats, a glide or two with the wings
  // tucked (small birds bound along like this), the body tipping with the
  // path, then wings flared and legs down to brake before it touches down.
  function fly(to, startled, quiet, airborne) {
    busy = true;
    lookAt(0);
    if (!quiet) chirp();
    var dir = to.x >= pos.x ? 1 : -1;
    if (dir !== facing) face(dir);
    var a = { x: pos.x, y: pos.y };
    var dx = to.x - a.x, dist = Math.hypot(dx, to.y - a.y);
    var c1 = { x: a.x + dx * 0.22, y: Math.min(a.y, to.y) - (26 + dist * 0.2) };
    var c2 = { x: to.x - dx * 0.18, y: to.y - (20 + dist * 0.1) };
    var glides = dist > 320 ? [[0.3, 0.44], [0.56, 0.7]] : dist > 170 ? [[0.38, 0.6]] : [];
    var ms = clamp(460 + dist * 1.05, 560, 1250);
    var px = a.x, py = a.y, pitch = 0;
    return (airborne ? Promise.resolve() : crouch(startled ? 50 : 90)).then(function () {
      bird.classList.add('air', 'tuck', 'flap');
      return frames(ms, function (t) {
        var s = 1 - Math.pow(1 - t, 1.8);            // quick launch, slowing to land
        var u = 1 - s;
        var x = u * u * u * a.x + 3 * u * u * s * c1.x + 3 * u * s * s * c2.x + s * s * s * to.x;
        var y = u * u * u * a.y + 3 * u * u * s * c1.y + 3 * u * s * s * c2.y + s * s * s * to.y;
        var gliding = false;
        glides.forEach(function (g) {
          if (t > g[0] && t < g[1]) { gliding = true; y += 5 * Math.sin(Math.PI * (t - g[0]) / (g[1] - g[0])); }
        });
        var flare = t > 0.82;
        bird.classList.toggle('flap', !gliding && !flare);
        bird.classList.toggle('glide', gliding);
        bird.classList.toggle('flare', flare);
        bird.classList.toggle('tuck', !flare);
        var vx = Math.abs(x - px) + 0.001, vy = y - py;
        var want = clamp(-Math.atan2(vy, vx) * 57.3 * 0.6, -22, 20) + (flare ? 24 * (t - 0.82) / 0.18 : 0);
        pitch += (want - pitch) * 0.25;
        pose({ p: pitch, sx: 1, sy: gliding ? 0.96 : 1 });
        px = x; py = y;
        place(x, y);
      });
    }).then(function () {
      bird.classList.remove('flap', 'glide');
      var now = current(to);
      if (!now) return onward(to).then(function () { return 'gone'; });
      at = now; place(now.x, now.y);
      return land(true);
    }).then(function (r) {
      if (r === 'gone') return r;
      return wait(90).then(function () {
        bird.classList.remove('flare');
        busy = false;
        check();
      });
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
        if (to) fly(to, onIt);
      }, onIt ? 60 : 900);
    }
  });

  document.addEventListener('book:back', function () {
    if (reduced || busy || !at || at.kind === 'book') return;
    // Its book is leaving the desk: hop off right away.
    if (at.kind === 'cover') {
      var books0 = perches().filter(function (p) { return p.kind === 'book'; });
      if (books0.length) fly(pick(books0), false, true);
      return;
    }
    // From the desk, wander back to the shelf after a moment.
    setTimeout(function () {
      if (busy || !at || at.kind === 'book') return;
      var books = perches().filter(function (p) { return p.kind === 'book'; });
      if (books.length) fly(pick(books), false, true);
    }, rand(900, 2200));
  });

  /* Start ---------------------------------------------------------------------- */

  function start() {
    settleSomewhere();
    face(-1);
    bird.classList.add('shown');
    setInterval(function () { if (!document.hidden) check(); }, 700);
    if (reduced) return;
    fidget();
    wander();
  }
  window.addEventListener('resize', function () { clearTimeout(start.t); start.t = setTimeout(refresh, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(start, 200); });
  else setTimeout(start, 200);
})();
