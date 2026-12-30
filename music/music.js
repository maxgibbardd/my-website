/*
 * music.js: a turntable and a crate of six records.
 *
 * The first record is the year: 52 still grooves, one a week; the angle is the
 * hour of day. Playing it plays the year as a melody: one note a week, higher
 * for more listening. The other five are the top songs. Pick one (or drag it
 * onto the deck) and the records trade places.
 *
 * Songs stream through Spotify's embed player (spotify.js), and the needle
 * follows its position. Where that can't load, there is a link to the song.
 *
 * The player is always in exactly one state (see "The player" below, and the
 * table in README.md); every button, record and message from Spotify goes
 * through it.
 */
(function () {
  'use strict';
  var D = window.MUSIC, WEEKS = 52, DAY = 86400000, YEAR = -1, BEAT = 0.3, SONG_SECONDS = 14;
  var $ = function (id) { return document.getElementById(id); };
  var yearKeys = Object.keys(D.years).sort().reverse(), year = yearKeys[0];
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var num = function (n) { return n.toLocaleString('en-US'); };
  var plural = function (n, w) { return num(n) + ' ' + w + (n === 1 ? '' : 's'); };
  var fmtDate = function (t) { return new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }); };
  var MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  var songs = function () { return D.years[year].topSongs.slice(0, 5); };
  function secs(s) { var p = (s.length || '').split(':'); return p[1] ? p[0] * 60 + +p[1] : 120 + [].reduce.call(s.song, function (t, c) { return (t * 31 + c.charCodeAt(0)) % 240; }, 7); }

  /* on = the record on the deck (YEAR or a song), or null mid-swap; want = the one asked for last.
     pos = how far into the song, or into the week's beat ------------------------- */
  var on = YEAR, want = YEAR, week = 0, pos = 0, fresh = true;
  var needle = 1, lift = 0, spin = 0, speed = 0, job = 0, looping = false, lastT = 0, hot = false;

  /* Geometry: the record's radius is 1 ------------------------------------------ */
  var cv = $('deck'), g = cv.getContext('2d'), X0 = -1.17, Y0 = -1.17, VW = 2.48, S = 0, dpr = 1;
  var R_OUT = 0.955, R_IN = 0.42, STEP = (R_OUT - R_IN) / (WEEKS - 1), R_LABEL = 0.33, REST = 1.13;
  var P = { x: 1.12, y: -0.87 }, ARM = 1.5, REACH = Math.hypot(P.x, P.y), HOME = Math.atan2(-P.y, -P.x);
  var radius = function (w) { return R_OUT - w * STEP; };
  function armAngle(r) { return HOME - Math.acos((REACH * REACH + ARM * ARM - r * r) / (2 * REACH * ARM)); }
  var target = function () { return on === YEAR ? radius(week) : R_OUT - (R_OUT - R_IN) * pos; };

  var STOPS = [[0, 48, 34, 38], [0.3, 128, 48, 58], [0.68, 255, 124, 118], [1, 255, 226, 205]];
  function heat(v) {
    v = Math.min(1, v);
    for (var i = 1; i < STOPS.length; i++) if (v <= STOPS[i][0]) {
      var a = STOPS[i - 1], b = STOPS[i], k = (v - a[0]) / (b[0] - a[0]);
      return 'rgb(' + [1, 2, 3].map(function (j) { return Math.round(a[j] + (b[j] - a[j]) * k); }) + ')';
    }
  }
  function at(hours, h) { h -= 0.5; var i = Math.floor(h), k = h - i; k = k * k * (3 - 2 * k); return hours[(i + 24) % 24] * (1 - k) + hours[(i + 25) % 24] * k; }
  var MAX = (function () { var a = []; yearKeys.forEach(function (y) { D.years[y].grid.forEach(function (w) { a.push.apply(a, w); }); }); a.sort(function (x, y) { return x - y; }); return a[Math.floor(a.length * 0.985)] || 1; })();
  function circle(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); }
  function groove(c, w, boost) {
    var hours = D.years[year].grid[w], N = boost ? 144 : 288, q = Math.PI * 2 / N;
    for (var i = 0; i < N; i++) {
      var v = Math.pow(Math.min(1, at(hours, (i + 0.5) * 24 / N) / MAX), 0.72);
      c.strokeStyle = heat(v + (boost ? 0.3 : 0)); c.lineWidth = STEP * (boost ? 1.15 : 0.32 + 0.5 * v);
      c.beginPath(); c.arc(0, 0, radius(w), i * q - Math.PI / 2 - 0.003, (i + 1) * q - Math.PI / 2 + 0.003); c.stroke();
    }
  }

  /* Records and covers ------------------------------------------------------------ */
  var INKS = [['#e2ae3e', '#3a1a10'], ['#8fb39a', '#16281f'], ['#2f4d68', '#f1dcb8'], ['#e9dfd0', '#a8322f'], ['#c98399', '#341019']];
  var YEAR_INK = ['#f3dfcf', '#34151b'];
  var ink = function (n) { return n === YEAR ? YEAR_INK : INKS[n]; };
  var faces = {};
  function fit(c, text, width, px, weight) { do { c.font = weight + ' ' + px + 'px Fraunces, Georgia, serif'; px *= 0.94; } while (c.measureText(text).width > width && px > 0.03); }
  function press(n, px) {
    var q = px || S, cn = document.createElement('canvas'), c = cn.getContext('2d'); cn.width = cn.height = Math.ceil(2.02 * q);
    c.setTransform(q, 0, 0, q, cn.width / 2, cn.width / 2); circle(c, 0, 0, 1, '#150c0f');
    if (n === YEAR) for (var w = 0; w < WEEKS; w++) groove(c, w);
    else for (var i = 0; i < 74; i++) {       // plain vinyl; the grooves wobble a little, so you can see it turn
      var r = 0.955 - i * 0.0073, k = 0.5 + 0.5 * Math.sin(i * 0.9 + n * 2) * Math.sin(i * 0.23);
      c.strokeStyle = 'rgba(255,214,200,' + (0.05 + 0.09 * k).toFixed(3) + ')'; c.lineWidth = 0.0035; c.beginPath(); c.arc(0.0025, 0, r, 0, 7); c.stroke();
    }
    var k2 = ink(n); circle(c, 0, 0, R_LABEL, k2[0]); c.strokeStyle = k2[1]; c.globalAlpha = 0.3; c.lineWidth = 0.004; c.beginPath(); c.arc(0, 0, R_LABEL * 0.91, 0, 7); c.stroke(); c.globalAlpha = 1;
    c.fillStyle = k2[1]; c.textAlign = 'center';
    if (n === YEAR) { c.font = '600 .15px Fraunces, Georgia, serif'; c.fillText(year, 0, -0.085); c.font = '400 .05px Fraunces, Georgia, serif'; c.fillText('Max Gibbard', 0, 0.13); }
    else { var s = songs()[n]; fit(c, s.song, 0.47, 0.085, 600); c.fillText(s.song, 0, -0.1); fit(c, s.artist, 0.44, 0.055, 400); c.fillText(s.artist, 0, 0.13); }
    circle(c, 0, 0, 0.021, '#150c0f'); return cn;
  }
  // Each song's cover is a tree grown from its length: the minutes turn one side
  // of every fork, the seconds the other.
  function cover(n) {
    var cn = el('canvas', null, 'cover'), Z = 320, c = cn.getContext('2d'), k = ink(n); cn.width = cn.height = Z; c.fillStyle = k[0]; c.fillRect(0, 0, Z, Z);
    if (n === YEAR) {
      c.fillStyle = '#5d1f2b'; c.fillRect(0, 0, Z, Z); c.strokeStyle = '#ff8a86';
      D.years[year].weeks.forEach(function (w, i) { c.lineWidth = 0.6 + 3.4 * Math.min(1.2, w.minutes / 900); c.globalAlpha = 0.85; c.beginPath(); c.arc(0, Z, 26 + i * 7.6, -Math.PI / 2, 0); c.stroke(); });
      c.globalAlpha = 1; c.fillStyle = '#f6e9df'; c.font = '600 74px Fraunces, Georgia, serif'; c.fillText(year, 18, 76);
      return cn;
    }
    var s = songs()[n], t = secs(s), L = 0.1 + Math.floor(t / 60) / 8 * 0.8, R = 0.16 + (t % 60) / 60 * 0.8, segs = [], box = [1e9, 1e9, -1e9, -1e9];
    (function grow(x, y, len, a, d) {
      var x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len; segs.push([x, y, x2, y2, d]);
      box = [Math.min(box[0], x2, x), Math.min(box[1], y2, y), Math.max(box[2], x2, x), Math.max(box[3], y2, y)];
      if (d < 9) { grow(x2, y2, len * 0.74, a - L, d + 1); grow(x2, y2, len * 0.7, a + R, d + 1); }
    })(0, 0, 1, 0, 0);
    var z = Math.min(270 / (box[2] - box[0]), 262 / (box[3] - box[1])), ox = Z / 2 - (box[0] + box[2]) / 2 * z, oy = Z - box[3] * z;
    c.strokeStyle = k[1]; c.lineCap = 'round';
    segs.forEach(function (q) { c.lineWidth = Math.max(0.8, 11 * Math.pow(0.68, q[4])); c.beginPath(); c.moveTo(ox + q[0] * z, oy + q[1] * z); c.lineTo(ox + q[2] * z, oy + q[3] * z); c.stroke(); });
    return cn;
  }

  /* Drawing the deck ---------------------------------------------------------------- */
  function arm(c, a, ox, oy, shadow) {
    var metal = shadow || '#d9cbc2', dark = shadow || '#8d7d78';
    c.save(); c.translate(P.x + ox, P.y + oy); c.rotate(a); c.strokeStyle = metal; c.fillStyle = dark;
    c.fillRect(-0.2, -0.042, 0.11, 0.084); c.lineWidth = 0.024; c.beginPath(); c.moveTo(-0.1, 0); c.lineTo(ARM - 0.13, 0); c.stroke();
    c.fillStyle = metal; c.beginPath(); c.moveTo(ARM - 0.15, -0.02); c.lineTo(ARM - 0.12, -0.036); c.lineTo(ARM, -0.026); c.lineTo(ARM, 0.026); c.lineTo(ARM - 0.12, 0.036); c.lineTo(ARM - 0.15, 0.02); c.fill();
    if (!shadow) { c.fillStyle = '#ff8a86'; c.fillRect(ARM - 0.02, -0.026, 0.02, 0.052); }
    c.restore();
  }
  function draw() {
    if (!S) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(S, 0, 0, S, -X0 * S, -Y0 * S);
    g.save(); g.shadowColor = 'rgba(20,4,8,.45)'; g.shadowBlur = 0.09 * S; g.shadowOffsetY = 0.03 * S; circle(g, 0, 0, 1, '#3a2d2c'); g.restore();
    circle(g, 0, 0, 0.955, '#241a1b'); circle(g, 0, 0, R_LABEL, '#2d2122'); circle(g, 0, 0, 0.018, '#d9cbc2');   // the platter, under the record
    if (on !== null) {
      g.save(); if (on !== YEAR) g.rotate(spin); g.drawImage(faces[on], -1.01, -1.01, 2.02, 2.02); g.restore();
      if (on !== YEAR && pos > 0 && needle < R_OUT) { g.beginPath(); g.arc(0, 0, R_OUT, 0, 7); g.arc(0, 0, Math.max(R_IN, needle), 7, 0, true); g.fillStyle = 'rgba(255,138,134,.2)'; g.fill('evenodd'); }   // played so far
      if (on === YEAR) groove(g, Math.round((R_OUT - Math.min(R_OUT, Math.max(R_IN, needle))) / STEP), true);
      else if (g.createConicGradient) {        // light stays put while the record turns
        var s = g.createConicGradient(-0.5, 0, 0);
        [[0, .15], [.09, 0], [.41, 0], [.5, .15], [.59, 0], [.91, 0], [1, .15]].forEach(function (q) { s.addColorStop(q[0], 'rgba(255,240,230,' + q[1] + ')'); });
        g.beginPath(); g.arc(0, 0, 0.985, 0, 7); g.arc(0, 0, R_LABEL, 7, 0, true); g.fillStyle = s; g.fill('evenodd');
      }
    }
    if (hot) { g.strokeStyle = '#ff8a86'; g.lineWidth = 0.014; g.beginPath(); g.arc(0, 0, 1.03, 0, 7); g.stroke(); }
    if (on === YEAR) {
      var px = Math.max(13, Math.min(16, cv.clientWidth * 0.022)) * dpr / S;
      g.fillStyle = getComputedStyle(document.body).getPropertyValue('--ink-mute'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '400 ' + px + 'px Fraunces, Georgia, serif';
      g.fillText('midnight', 0, -1.08); g.fillText('noon', 0, 1.075);
      g.save(); g.translate(1.075, 0); g.rotate(Math.PI / 2); g.fillText('6 am', 0, 0); g.restore();
      g.save(); g.translate(-1.075, 0); g.rotate(-Math.PI / 2); g.fillText('6 pm', 0, 0); g.restore();
    }
    var a = armAngle(needle), h = lift * 0.03;
    circle(g, P.x, P.y + 0.015, 0.105, 'rgba(20,4,8,.35)'); circle(g, P.x, P.y, 0.1, '#5b4a48');
    arm(g, a, 0.008 + h * 0.5, 0.028 + h, 'rgba(10,3,5,' + (0.42 - 0.14 * lift) + ')'); arm(g, a, 0, 0);
    circle(g, P.x, P.y, 0.05, '#f0e4db'); circle(g, P.x, P.y, 0.02, '#8d7d78');
  }

  /* Movement --------------------------------------------------------------------------- */
  function tween(id, ms, f) {          // a newer job simply abandons the older one
    return new Promise(function (done) {
      if (document.hidden) { if (id === job) { f(1); done(); } return; }     // no frames in a background tab
      if (still.matches) ms = 0; var t0 = performance.now();
      (function step(now) {
        if (id !== job) return; var k = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1;
        f(k < 0.5 ? 2 * k * k : 1 - Math.pow(2 - 2 * k, 2) / 2); draw(); if (k < 1) requestAnimationFrame(step); else done();
      })(t0);
    });
  }
  function armTo(id, r) { var a = needle, to = typeof r === 'function' ? r() : r; return tween(id, 200 + Math.abs(to - a) * 800, function (k) { needle = a + ((typeof r === 'function' ? r() : r) - a) * k; }); }
  function raise(id, to) { var a = lift; return a === to ? Promise.resolve() : tween(id, 110, function (k) { lift = a + (to - a) * k; }); }

  var cell = function (n) { return $('crate').children[n + 1]; };
  function deckBox() { var b = cv.getBoundingClientRect(), k = b.width / VW; return { x: b.left - X0 * k - 1.01 * k, y: b.top - Y0 * k - 1.01 * k, w: 2.02 * k }; }
  function slotBox(n) { var b = cell(n).querySelector('.lp').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width }; }
  function copy(n) { var c = document.createElement('canvas'), f = faces[n]; c.width = c.height = f.width; c.getContext('2d').drawImage(f, 0, 0); c.className = 'flying'; var w = deckBox().w; c.style.width = c.style.height = w + 'px'; c.base = w; return c; }
  function place(c, b, turn) { var h = c.base / 2; return 'translate(' + b.x + 'px,' + b.y + 'px) scale(' + b.w / c.base + ') translate(' + h + 'px,' + h + 'px) rotate(' + (turn || 0) + 'rad) translate(' + -h + 'px,' + -h + 'px)'; }
  function put(c, b) { c.style.transform = place(c, b); }
  function fly(n, from, to, ms, held, turn) {
    var c = held || copy(n);
    if (document.hidden) { c.remove(); return Promise.resolve(); }
    if (!held) document.body.append(c);
    var an = c.animate([{ transform: place(c, from, turn) }, { transform: place(c, to) }], { duration: still.matches ? 0 : ms, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' });
    return an.finished.then(function () { c.remove(); }, function () { c.remove(); });
  }
  function slots() { [].forEach.call($('crate').children, function (li, i) { li.classList.toggle('out', on === i - 1 || (on === null && want === i - 1)); li.firstChild.setAttribute('aria-pressed', want === i - 1); }); }

  /* The player --------------------------------------------------------------------------
     One state at a time, and the only ways out of each. "go" is what the button says:
     whether it should be playing once it can. */
  var MOVES = {
    paused: ['changing', 'waiting', 'playing'],
    changing: ['paused', 'waiting', 'playing', 'stuck'],
    waiting: ['changing', 'playing', 'paused', 'stuck'],
    playing: ['changing', 'waiting', 'paused'],
    stuck: ['changing', 'waiting', 'playing', 'paused']
  };
  var state = 'paused', go = false, patience = 0, stall = 0;
  function to(next) {
    if (next === state) { icon(); return; }
    if (MOVES[state].indexOf(next) < 0) return;
    state = next; clearTimeout(patience); clearTimeout(stall);
    if (next !== 'changing') go = next === 'playing' || next === 'waiting';
    if (next === 'waiting') { crackleOn(); patience = setTimeout(function () { to('stuck'); }, 12000); } else quiet();
    icon(); loop();
  }
  // A record, or the one that's on: the button, the crate and the end of a song all come here.
  function play(n, held, from) {
    wake();
    if (n !== want) { hush(); want = n; pos = 0; fresh = true; if (n === YEAR) week = 0; go = true; to('changing'); words(); swap(held, from); return; }
    if (held) held.remove();
    go = true; icon();
    if (state === 'changing' || state === 'playing' || state === 'waiting') return;
    if (on === YEAR ? week >= WEEKS - 1 : pos >= 1) { week = on === YEAR ? 0 : week; pos = 0; fresh = true; to('changing'); settle(++job); } else start();
  }
  function pause() { go = false; hush(); if (state === 'changing') icon(); else to('paused'); }
  function start() {
    var s = on === YEAR ? null : songs()[on], first = fresh; fresh = false;
    if (!s) { to('playing'); note(week, 1); words(); }
    else if (!s.spotify || !sp) to('playing');
    else { to('waiting'); if (!sp.play(s.spotify, first)) to('stuck'); offline(); }
  }
  async function settle(id) {         // the arm comes down where the music will start
    if (near) needle = target(); else { await raise(id, 1); await armTo(id, target); await raise(id, 0); }
    if (go) start(); else to('paused');
  }

  // Trade records until the one on the deck is the one asked for last: arm up and
  // away, the old one home to its cover, the new one down.
  var swapping = null;
  function swap(held, from) {
    if (swapping) { if (held) held.remove(); return; }
    var id = ++job;
    swapping = (async function () {
      if (near) await leave(false, 700);
      do {
        await raise(id, 1); await armTo(id, REST);
        while (on !== want) {
          var old = on, next = want, start = held ? from : slotBox(next), carried = held, turn = Math.atan2(Math.sin(spin), Math.cos(spin)); held = null;
          on = null; slots(); draw();
          var back = old === null ? null : fly(old, deckBox(), slotBox(old), 420, null, old === YEAR ? 0 : turn);
          cell(next).classList.add('out');
          await Promise.all([back, new Promise(function (r) { setTimeout(r, old === null || still.matches ? 0 : 120); }).then(function () { return fly(next, start, deckBox(), carried ? 220 : 480, carried); })]);
          on = next; spin = speed = 0; slots(); draw();
        }
        await armTo(id, target);
      } while (on !== want);
      if (held) held.remove();
      await raise(id, 0);
    })();
    swapping.then(function () { swapping = null; if (on !== want) swap(); else if (go) start(); else to('paused'); });
  }

  function run(now) {
    if (!looping) return;
    var dt = Math.min(0.1, (now - lastT) / 1000), turning = state === 'playing' || state === 'waiting'; lastT = now;
    // Down by the needle the record turns in slow motion. The year only turns there.
    var top = turning && on !== YEAR ? 200 * Math.PI / 180 : 0, low = turning ? 0.075 : 0;
    speed += (top + (low - top) * Math.min(1, zoom * 1.7) - speed) * Math.min(1, dt * 5);
    if (!still.matches) spin = (spin + speed * dt) % (Math.PI * 2);
    if (state === 'playing') {
      if (on === YEAR) {
        pos += dt / BEAT;
        if (pos >= 1) { pos = 0; if (week < WEEKS - 1) { week++; note(week, 1); words(); } else pause(); }
        needle = radius(Math.min(WEEKS - 1, week + pos));
      } else {
        // Spotify says where the song is; between its updates, keep moving at the song's own pace.
        var s = songs()[on], real = s.spotify && sp;
        pos = Math.min(real ? 0.999 : 1, pos + dt / (real ? (sp.length || 180000) / 1000 : SONG_SECONDS));
        if (pos >= 1) next();
      }
    }
    var gap = on === null || state === 'changing' || on === YEAR ? 0 : target() - needle; needle += gap * Math.min(1, dt * 9);
    var far = near && follow(dt);
    if (!near) draw(); else if (!moving) drawNear(now);
    if (turning || far || Math.abs(gap) > 0.0005 || speed > (near ? 0.002 : 0.02)) requestAnimationFrame(run); else { looping = false; speed = 0; }
  }
  function loop() { if (!looping) { looping = true; lastT = performance.now(); requestAnimationFrame(run); } }
  function next() { if (on < songs().length - 1) play(on + 1); else { pos = 1; pause(); } }

  function goWeek(w, sound) {
    w = Math.max(0, Math.min(WEEKS - 1, Math.round(w)));
    if (w === week && want === YEAR) return;
    if (go) pause();
    week = w; pos = 0;
    if (want !== YEAR) { want = YEAR; to('changing'); words(); swap(); } else words();
    if (sound) { wake(); note(w, 0.9); }
    if (on === YEAR && !swapping) { job++; to('paused'); lift = 0; needle = radius(w); if (near) loop(); else draw(); }
  }

  /* The view from the side ------------------------------------------------------------- */
  var view = window.NeedleView && NeedleView($('close')), near = false, moving = false, zoom = 0, shown = 0, seen = true, trip = 0, sharp = 1, slow = 0, lastNear = 0;
  // Which groove the needle is in. A song's grooves run inward with the arm, like a real record's
  // spiral. The year's are its weeks, so there the needle hops from one to the next.
  function follow(dt) { var d = on === YEAR ? week - shown : 0; shown = on === YEAR ? (Math.abs(d) < 0.004 ? week : shown + d * Math.min(1, dt * 16)) : 0; return shown !== (on === YEAR ? week : 0); }
  function drawNear(now) {
    if (!moving && (!seen || now - lastNear < 12)) return;       // off the screen, or a screen faster than 60 a second
    var b = $('close'), q = Math.min(2, Math.max(2, window.devicePixelRatio || 1)) * sharp;
    // If this machine can't keep up, draw fewer pixels.
    var ms = now - lastNear; lastNear = now; slow = ms > 34 && ms < 400 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 8 && sharp > 0.4) { sharp *= 0.78; slow = 0; }
    view.size(Math.round(b.clientWidth * q), Math.round(b.clientHeight * q));
    view.draw({ t: zoom, spin: spin, needle: needle, week: on === YEAR ? shown : null, hop: Math.min(1, Math.abs(week - shown) * 2.5) });
  }
  function viewButton() {
    $('view-text').textContent = near ? 'Back up' : 'Down to the needle';
    $('view-icon').setAttribute('d', near ? 'M12 19V5M6 11l6-6 6 6' : 'M4 5h9l2 4h-9zM12 9l-1 7M3 19l3-3 3 3 2-3 2 3 3-3 3 3');
    $('deckbox').classList.toggle('near', near);
  }
  function travel(to, all) {
    var id = ++trip, from = zoom, t0 = performance.now(), ms = still.matches || document.hidden ? 0 : (all || 1900) * Math.abs(to - from); moving = true;
    return new Promise(function (done) {
      (function step(now) {
        if (id !== trip) return; var k = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1;
        zoom = from + (to - from) * k; drawNear(now);
        if (k < 1) requestAnimationFrame(step); else { moving = false; done(); }
      })(t0);
    });
  }
  function approach() {
    if (state === 'changing' || near) return;
    near = true; shown = on === YEAR ? week : 0; sharp = 1; slow = 0; lastNear = performance.now();
    view.face(press(on, 2048 / 2.02), on !== YEAR); moving = true; drawNear(lastNear); viewButton(); loop(); travel(1);
  }
  function leave(now, ms) {
    if (!near) return Promise.resolve();
    function end() { near = moving = false; zoom = 0; if (on === YEAR) { spin = 0; speed = 0; } viewButton(); draw(); }
    if (now) { trip++; end(); return Promise.resolve(); }
    // The year has to come back the way it's read, midnight at the top.
    var s0 = spin, z0 = zoom; if (on === YEAR) { var turnBack = function () { if (near && moving) { spin = s0 * Math.min(1, zoom / z0); speed = 0; requestAnimationFrame(turnBack); } }; requestAnimationFrame(turnBack); }
    return travel(0, ms).then(end);
  }
  if (view) {
    $('view').hidden = false; viewButton();
    $('view').addEventListener('click', function () { if (near) leave(); else approach(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && near) leave(); });
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; }).observe($('deckbox'));
    $('close').addEventListener('webglcontextlost', function () { leave(true); $('view').hidden = true; });
  }

  /* Sound, all made here --------------------------------------------------------------- */
  var ac, out, crackle, SCALE = [0, 2, 4, 7, 9];
  function wake() {                  // has to start inside a click or key press
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        out = ac.createDynamicsCompressor(); out.connect(ac.destination);
        var echo = ac.createDelay(1), fb = ac.createGain(), wet = ac.createGain(); echo.delayTime.value = BEAT * 1.5; fb.gain.value = 0.28; wet.gain.value = 0.22;
        ac.bus = ac.createGain(); ac.bus.connect(out); ac.bus.connect(echo); echo.connect(fb).connect(echo); echo.connect(wet).connect(out);
        var n = ac.sampleRate * 5, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i, j;
        for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.05;
        for (i = 0; i < 70; i++) { var p = Math.random() * (n - 90) | 0, v = 0.3 + Math.random() * 0.7; for (j = 0; j < 80; j++) d[p + j] += (Math.random() * 2 - 1) * v * Math.exp(-j / 12); }
        var src = ac.createBufferSource(), lp = ac.createBiquadFilter(); src.buffer = b; src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 3800;
        crackle = ac.createGain(); crackle.gain.value = 0; src.connect(lp).connect(crackle).connect(out); src.start();
      }
      ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(midi, vol, long, when) {
    var f = 440 * Math.pow(2, (midi - 69) / 12), t = ac.currentTime + (when || 0);
    [[1, 1, 'triangle'], [2, 0.22, 'sine'], [4, 0.07, 'sine']].forEach(function (h) {
      var o = ac.createOscillator(), a = ac.createGain(); o.type = h[2]; o.frequency.value = f * h[0];
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(vol * h[1], t + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + long / Math.sqrt(h[0]));
      o.connect(a).connect(ac.bus); o.start(t); o.stop(t + long + 0.05);
    });
  }
  // The top three weeks share the top note, so one huge week doesn't press the rest of the tune flat.
  var level = function (w) { var m = D.years[year].weeks.map(function (x) { return x.minutes; }), up = m.slice().sort(function (a, b) { return a - b; }), lo = up[0], hi = up[WEEKS - 3]; return Math.min(1, (m[w] - lo) / (hi - lo || 1)); };
  var monthOf = function (w) { return new Date(Date.UTC(+year, 0, 1 + w * 7)).getUTCMonth(); };
  function note(w, vol) {            // pentatonic, so any year sounds like a tune; a low note opens each month
    if (!ac) return;
    var i = Math.round(level(w) * 10); tone(57 + Math.floor(i / 5) * 12 + SCALE[i % 5], 0.16 * vol, 1.1);
    if (state === 'playing' && (w === 0 || monthOf(w) !== monthOf(w - 1))) tone([33, 40, 38, 31][monthOf(w) % 4] + 12, 0.17, 2);
  }
  function crackleOn() { if (ac) crackle.gain.setTargetAtTime(0.09, ac.currentTime, 0.08); }

  // What Spotify reports, for the song that's on. The crackle is only ever for the wait.
  var sp = window.SpotifyPlayer && SpotifyPlayer($('player'), function (e) {
    if (e.type === 'state') { offline(); if (e.state === 'blocked' && state === 'waiting') to('stuck'); return; }
    if (state === 'changing' || on === YEAR || e.id !== songs()[on].spotify) return;
    if (e.type === 'ended') { pos = 1; next(); return; }
    if (e.type === 'refused') { to('stuck'); return; }
    if (e.type === 'waiting') { if (state === 'playing') { clearTimeout(stall); stall = setTimeout(function () { to('waiting'); }, 700); } return; }
    clearTimeout(stall);
    var off = e.at - pos; pos = Math.min(0.999, Math.abs(off) * sp.length > 1500 || state !== 'playing' ? e.at : pos + off * 0.2);
    to(e.type); loop();
  });
  function offline() {
    var s = want === YEAR ? null : songs()[want], off = !!(s && s.spotify && sp && sp.state === 'blocked');
    $('offline').hidden = !off; if (off) $('open-song').href = 'https://open.spotify.com/track/' + s.spotify;
    if (s && s.spotify && !off) $('player').hidden = false; else if (off) $('player').hidden = true;
  }
  function hush() { if (sp) sp.pause(); quiet(); }
  function quiet() { if (ac) crackle.gain.setTargetAtTime(0, ac.currentTime, 0.05); }

  /* Words ------------------------------------------------------------------------------- */
  function span(w) {
    var a = Date.UTC(+year, 0, 1 + w * 7), b = w === WEEKS - 1 ? Date.UTC(+year, 11, 31) : a + 6 * DAY;
    return fmtDate(a) + ' to ' + (new Date(a).getUTCMonth() === new Date(b).getUTCMonth() ? new Date(b).getUTCDate() : fmtDate(b));
  }
  function icon() {
    var p = go; $('play-icon').setAttribute('d', p ? 'M6 5h4.500v14H6zM13.500 5H18v14h-4.500z' : 'M8 4.500v15L20.500 12z');
    $('play').setAttribute('aria-label', p ? 'Pause' : want === YEAR ? 'Play the year' : 'Play ' + songs()[want].song);
  }
  var marks = [], cursor;
  function words() {
    var y = D.years[year];
    if (want === YEAR) { var w = y.weeks[week]; $('when').textContent = span(week) + ', ' + plural(w.minutes, 'minute'); $('song').textContent = w.plays ? w.song : 'Nothing played'; $('artist').textContent = w.plays ? w.artist : ''; }
    else { var s = songs()[want]; $('when').textContent = 'Number ' + (want + 1) + ', ' + (s.plays ? plural(s.plays, 'play') : s.length); $('song').textContent = s.song; $('artist').textContent = s.artist; }
    $('week').value = week; $('week').setAttribute('aria-valuetext', span(week));
    marks.forEach(function (m, i) { m.g.classList.toggle('on', want === YEAR && i === week); });
    if (cursor) { cursor.setAttribute('visibility', want === YEAR ? 'visible' : 'hidden'); cursor.setAttribute('d', 'M' + marks[week].x + ' 0V' + cursor.h); }
    cv.setAttribute('aria-label', want === YEAR ? 'The year as a record: a groove a week, January at the edge. Once around is a day, and brighter is more listening.' : 'A record: ' + $('song').textContent);
    slots(); icon(); offline();
  }

  /* The stave, which is also the way through the year ------------------------------------ */
  var NS = 'http://www.w3.org/2000/svg', x0, step;
  function svg(tag, at, text) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); if (text) e.textContent = text; return e; }
  function engrave() {
    var s = $('staff'), W = $('stave').clientWidth, small = W < 700, gap = small ? 7 : 10, top = small ? 34 : 46, base = top + gap * 4, H = base + (small ? 38 : 46), rx = small ? 2.7 : 5.9;
    if (!W) return; s.replaceChildren(); marks = []; s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.style.height = H + 'px';
    for (var i = 0; i < 5; i++) s.append(svg('path', { class: 'l', d: 'M0 ' + (top + i * gap + .5) + 'H' + W }));
    s.append(svg('text', { class: 'c', x: 2, y: base - gap, 'font-size': gap * 4 }, '\uD834\uDD1E'), svg('rect', { class: 'g', x: W - 4, y: top, width: 4, height: gap * 4 + 1 }), svg('path', { class: 'l', d: 'M' + (W - 8) + ' ' + top + 'V' + base }));
    x0 = small ? 26 : 58; step = (W - 12 - x0) / WEEKS;
    cursor = svg('path', { class: 'cursor' }); cursor.h = base + gap * 1.4; s.append(cursor);
    var groups = MONTHS.map(function () { return []; });
    for (var w = 0; w < WEEKS; w++) groups[monthOf(w)].push({ w: w, x: x0 + (w + 0.5) * step, y: base + gap / 2 - Math.round(level(w) * 9) * gap / 2 });
    groups.forEach(function (gr, mo) {
      var a = gr[0], z = gr[gr.length - 1], beam = Math.min.apply(null, gr.map(function (n) { return n.y; })) - gap * 2.6;
      if (mo) s.append(svg('path', { class: 'l', d: 'M' + (a.x - step / 2) + ' ' + top + 'V' + base }));
      if (!small || mo % 2 === 0) s.append(svg('text', { class: 'm', x: a.x - rx, y: H - 4 }, MONTHS[mo]));
      s.append(svg('rect', { class: 'g', x: a.x + rx - 1.4, y: beam, width: z.x - a.x + 1.4, height: gap / 2 }));
      gr.forEach(function (n) {
        var e = svg('g', { class: 'n' });
        e.append(svg('ellipse', { cx: n.x, cy: n.y, rx: rx, ry: rx * 0.73, transform: 'rotate(-20 ' + n.x + ' ' + n.y + ')' }), svg('path', { class: 'stem', d: 'M' + (n.x + rx - 0.7) + ' ' + (n.y - 1) + 'V' + (beam + 1), 'stroke-width': small ? 1 : 1.4 }));
        s.append(e); marks[n.w] = { g: e, x: n.x };
      });
    });
  }

  /* The rest of the page --------------------------------------------------------------------- */
  var ICON = {
    skip: '<path class="f" d="M4 6v12l8-6zM12 6v12l8-6z"/><path d="M21 6v12"/>',
    again: '<path d="M4 11V9.500A3.500 3.500 0 0 1 7.500 6H19M16 3l3 3-3 3M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H5M8 21l-3-3 3-3"/><path d="M11 11l1.500-1v5"/>',
    back: '<path class="f" d="M20 6v12l-8-6zM12 6v12l-8-6z"/><path d="M3 6v12"/>',
    stop: '<rect class="f" x="6" y="6" width="12" height="12" rx="1"/>'
  };
  function fill(n, li) {             // a cover and the record inside it
    var sl = li.querySelector('.sleeve'), lp = el('canvas', null, 'lp'), d = Math.min(300, faces[n].width); lp.width = lp.height = d;
    var c = lp.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(faces[n], 0, 0, d, d);
    if (n !== YEAR) {                // light across the part that shows
      var s = c.createLinearGradient(d * 0.6, d * 0.2, d, d * 0.75); s.addColorStop(0, 'rgba(255,235,225,0)'); s.addColorStop(0.5, 'rgba(255,235,225,.24)'); s.addColorStop(1, 'rgba(255,235,225,0)');
      c.globalCompositeOperation = 'source-atop'; c.beginPath(); c.arc(d / 2, d / 2, d * 0.48, 0, 7); c.arc(d / 2, d / 2, d * 0.165, 7, 0, true); c.fillStyle = s; c.fill('evenodd');
    }
    sl.replaceChildren(lp, cover(n));
  }
  function crate() {
    var list = [{ song: 'The year', artist: 'A note for every week' }].concat(songs());
    $('crate').replaceChildren.apply($('crate'), list.map(function (s, i) {
      var li = el('li'), b = el('button'), n = i - 1; b.type = 'button';
      b.append(el('span', null, 'sleeve'), el('b', s.song), el('small', s.artist)); li.append(b);
      var down = null, held = null, at0 = null;
      b.addEventListener('pointerdown', function (ev) { if (ev.pointerType === 'mouse' && ev.button === 0 && want !== n) down = [ev.clientX, ev.clientY]; });
      b.addEventListener('pointermove', function (ev) {
        if (!down) return;
        if (!held && Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 7) { b.setPointerCapture(ev.pointerId); held = copy(n); document.body.append(held); li.classList.add('out'); }
        if (held) { var w = Math.min(300, held.base * 0.5), dk = deckBox(); at0 = { x: ev.clientX - w / 2, y: ev.clientY - w / 2, w: w }; put(held, at0); hot = Math.hypot(ev.clientX - dk.x - dk.w / 2, ev.clientY - dk.y - dk.w / 2) < dk.w * 0.56; draw(); }
      });
      function drop() {
        if (held) { b.dropped = true; setTimeout(function () { b.dropped = false; }, 0); var c = held; held = null; if (hot) { hot = false; play(n, c, at0); } else fly(n, at0, slotBox(n), 260, c).then(slots); draw(); }
        down = null;
      }
      b.addEventListener('pointerup', drop); b.addEventListener('pointercancel', function () { hot = false; drop(); });
      b.addEventListener('click', function () { if (!b.dropped) play(n); });
      return li;
    }));
  }
  function repress() {
    if (!S) return;
    for (var n = YEAR; n < 5; n++) { faces[n] = press(n); fill(n, cell(n)); }
    slots(); draw();
  }
  function rows(dl, list) { dl.replaceChildren.apply(dl, list.map(function (p) { var d = el('div'), dd = el('dd', p[1]); if (p[2]) dd.append(el('small', p[2])); d.append(el('dt', p[0]), dd); if (p[3]) d.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[p[3]] + '</svg>'); return d; })); }

  function show(y) {
    leave(true); year = y; var d = D.years[y], by = function (o) { return o.song + ', ' + o.artist; };
    $('years').value = y;
    $('sample').hidden = !D.sample; $('sample').textContent = 'Sample data.';
    rows($('numbers'), [['minutes', num(d.minutes)], ['songs', num(d.songs)], ['artists', num(d.artists)]]);
    $('artists').replaceChildren.apply($('artists'), d.topArtists.slice(0, 5).map(function (a) { var made = a.songs || d.topSongs.filter(function (s) { return s.artist === a.artist; }).map(function (s) { return s.song; }), li = el('li', a.artist); li.append(el('small', made.join(' / '))); return li; }));
    rows($('facts'), [['Skipped the most', by(d.skipped), plural(d.skipped.times, 'time'), 'skip'], ['Most plays in one day', by(d.binge), plural(d.binge.plays, 'time') + ' on ' + fmtDate(d.binge.day), 'again'], ['Longest away, then back on repeat', by(d.back), plural(d.back.days, 'day') + ' without it', 'back'], ['Stopped before the end', d.skipRate + '%', 'of everything I put on', 'stop']]);
    $('through').textContent = 'Through ' + fmtDate(d.through) + ', ' + y;
    crate(); engrave(); words(); repress();
  }
  function size() {
    var w = cv.clientWidth; if (!w) return; dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.round(w * dpr); if (cw === cv.width && S) return;
    cv.width = cw; cv.height = Math.round(cv.clientHeight * dpr); S = cw / VW; repress();
  }

  /* Input ------------------------------------------------------------------------------------- */
  function hitAt(ev) { var b = cv.getBoundingClientRect(), k = VW / b.width, r = Math.hypot((ev.clientX - b.left) * k + X0, (ev.clientY - b.top) * k + Y0); return r > 1.02 || r < R_LABEL ? null : r; }
  function scrub(node, weekAt, touch) {
    var live = false;
    node.addEventListener('pointerdown', function (ev) { var w = weekAt(ev); if (w === null || (ev.pointerType === 'touch' && !touch)) return; live = true; node.setPointerCapture(ev.pointerId); if (go) pause(); goWeek(w, true); });
    node.addEventListener('pointermove', function (ev) { var w = weekAt(ev); if (node === cv) cv.style.cursor = w === null ? 'default' : 'pointer'; if (live && w !== null) goWeek(w, true); });
    ['pointerup', 'pointercancel'].forEach(function (n) { node.addEventListener(n, function () { live = false; }); });
  }
  scrub(cv, function (ev) { var r = hitAt(ev); return r === null || want !== YEAR ? null : (R_OUT - r) / STEP; });
  scrub($('stave'), function (ev) { return (ev.clientX - $('stave').getBoundingClientRect().left - x0) / step - 0.5; }, true);
  cv.addEventListener('click', function (ev) { var r = hitAt(ev); if (r === null) return; if (want === YEAR) goWeek((R_OUT - r) / STEP, true); else if (state === 'playing' || state === 'paused') { var k = Math.min(0.99, Math.max(0, (R_OUT - r) / (R_OUT - R_IN))); if (!songs()[on].spotify || (!fresh && sp.seek(k))) { pos = k; loop(); } } });
  ['pointerover', 'focusin'].forEach(function (n) { $('crate').addEventListener(n, function (ev) { var b = ev.target.closest('li'); if (b && b !== $('crate').firstChild && sp && songs()[0].spotify) sp.warm(); }); });
  $('week').addEventListener('input', function () { if (go) pause(); goWeek(+this.value, true); });
  $('play').addEventListener('click', function () { if (go) pause(); else play(want); });

  yearKeys.forEach(function (y) { $('years').append(el('option', y)); });
  $('years').addEventListener('change', async function () {
    if (go) pause();
    while (swapping) await swapping;     // let a record land before every face changes
    var y = this.value; if (y === year) return;
    pos = 0; fresh = true; show(y); needle = target(); draw(); $('live').textContent = y + ', ' + num(D.years[y].minutes) + ' minutes';
  });
  show(year); needle = radius(week = 0); words();
  new ResizeObserver(function () { size(); }).observe(cv);
  new ResizeObserver(function () { engrave(); words(); }).observe($('stave'));
  document.addEventListener('themechange', draw);
  if (document.fonts) Promise.all([document.fonts.load('600 20px Fraunces'), document.fonts.load('20px "Noto Music"', '\uD834\uDD1E')]).then(repress, repress);
})();
