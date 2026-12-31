/*
 * music.js: the stereo. A turntable (deck.js), a receiver with a tuner dial and
 * meters, and a shelf of six records.
 *
 * The first record is the year: 52 grooves, one a week, played as a melody. The other
 * five are the top songs, streamed through Spotify's player (spotify.js).
 *
 * The player is always in exactly one state. Every button, record and message from
 * Spotify goes through to(). The states are in MOVES below and in README.md.
 */
(function () {
  'use strict';
  var D = window.MUSIC,
    WEEKS = 52,
    DAY = 86400000,
    YEAR = -1,
    BEAT = 0.34,
    SONG_SECONDS = 14;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var yearKeys = Object.keys(D.years).sort().reverse(),
    year = yearKeys[0];
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var num = function (n) {
    return n.toLocaleString('en-US');
  };
  var plural = function (n, w) {
    return num(n) + ' ' + w + (n === 1 ? '' : 's');
  };
  var fmtDate = function (t) {
    return new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
  };
  var MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  var songs = function () {
    return D.years[year].topSongs.slice(0, 5);
  };
  function secs(s) {
    var p = (s.length || '').split(':');
    return p[1]
      ? p[0] * 60 + +p[1]
      : 120 +
          [].reduce.call(
            s.song,
            function (t, c) {
              return (t * 31 + c.charCodeAt(0)) % 240;
            },
            7
          );
  }

  // on: the record on the deck (YEAR or a song), or null mid-swap. want: the one asked
  // for last. pos: how far into the song, or into the week's beat.
  var on = YEAR,
    want = YEAR,
    week = 0,
    pos = 0,
    behind = 0,
    fresh = true;
  var needle = 1.13,
    lift = 0,
    near = false,
    zoom = 0,
    shown = 0,
    seen = true,
    spin = 0,
    speed = 0,
    job = 0,
    looping = false,
    lastT = 0,
    hot = false;

  /* Geometry --------------------------------------------------------------- */

  // The record's radius is 1.
  var cv = $('deck'),
    deck = window.DeckView && DeckView(cv),
    flat = !deck,
    S = 0,
    dpr = 1;
  if (flat) {
    var fresh_ = cv.cloneNode();
    cv.replaceWith(fresh_);
    cv = fresh_;
    deck = FlatDeck(cv);
  }
  var R_OUT = 0.955,
    R_IN = 0.42,
    STEP = (R_OUT - R_IN) / (WEEKS - 1),
    R_LABEL = 0.33,
    REST = 1.13;
  var radius = function (w) {
    return R_OUT - w * STEP;
  };
  var target = function () {
    return on === YEAR ? radius(week) : R_OUT - (R_OUT - R_IN) * pos;
  };

  // Colors for what's drawn here; music.css has the rest. heat: a groove, quiet to loud.
  // label: the year's record. sleeve: its cover. The others are for the 3D views, as
  // linear RGB.
  var look = {
    heat: [
      [0, 33, 40, 54],
      [0.3, 40, 78, 132],
      [0.68, 112, 180, 245],
      [1, 234, 246, 255]
    ],
    label: ['#e3ebf1', '#14243a'],
    sleeve: ['#1b3554', '#8ecbff'],
    hue: [0.2, 0.52, 1],
    steel: [0.5, 0.52, 0.55],
    floor: [0.0135, 0.0175, 0.027],
    floorLight: [0.4, 0.46, 0.52],
    room: [0.0042, 0.0062, 0.0115]
  };
  function heat(v) {
    v = Math.min(1, v);
    for (var i = 1; i < look.heat.length; i++)
      if (v <= look.heat[i][0]) {
        var a = look.heat[i - 1],
          b = look.heat[i],
          k = (v - a[0]) / (b[0] - a[0]);
        return (
          'rgb(' +
          [1, 2, 3].map(function (j) {
            return Math.round(a[j] + (b[j] - a[j]) * k);
          }) +
          ')'
        );
      }
  }
  function at(hours, h) {
    h -= 0.5;
    var i = Math.floor(h),
      k = h - i;
    k = k * k * (3 - 2 * k);
    return hours[(i + 24) % 24] * (1 - k) + hours[(i + 25) % 24] * k;
  }
  var MAX = (function () {
    var a = [];
    yearKeys.forEach(function (y) {
      D.years[y].grid.forEach(function (w) {
        a.push.apply(a, w);
      });
    });
    a.sort(function (x, y) {
      return x - y;
    });
    return a[Math.floor(a.length * 0.985)] || 1;
  })();
  function circle(c, x, y, r, fill) {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = fill;
    c.fill();
  }
  function groove(c, w, boost) {
    var hours = D.years[year].grid[w],
      N = boost ? 144 : 288,
      q = (Math.PI * 2) / N;
    for (var i = 0; i < N; i++) {
      var v = Math.pow(Math.min(1, at(hours, ((i + 0.5) * 24) / N) / MAX), 0.72);
      c.strokeStyle = heat(v + (boost ? 0.3 : 0));
      c.lineWidth = STEP * (boost ? 1.15 : 0.32 + 0.5 * v);
      c.beginPath();
      c.arc(0, 0, radius(w), i * q - Math.PI / 2 - 0.003, (i + 1) * q - Math.PI / 2 + 0.003);
      c.stroke();
    }
  }

  /* Records and covers ----------------------------------------------------- */
  // A cover's two colors come from the song's album (tools/cover-colors.py). These stand in
  // for any song without them.
  var INKS = {
    2022: [
      ['#d9673f', '#2b120c'],
      ['#2c3e34', '#e7d9b0'],
      ['#e3c9a0', '#5a2a22'],
      ['#4b3a6b', '#f0c8a0'],
      ['#7fa3b5', '#18262f']
    ],
    2023: [
      ['#e7b94c', '#57201a'],
      ['#7c2f35', '#f3cfae'],
      ['#9db08a', '#232c1c'],
      ['#ece4d6', '#3f4a56'],
      ['#e08a4b', '#3b1710']
    ],
    2024: [
      ['#a98a5c', '#23170e'],
      ['#3a4550', '#e2b27c'],
      ['#c9593f', '#fbe3c8'],
      ['#dcdccf', '#2c3a3a'],
      ['#5f7f6a', '#f3ead2']
    ],
    2025: [
      ['#6d4a7a', '#f2d3a4'],
      ['#c7a98a', '#3a231a'],
      ['#24344a', '#d98f6b'],
      ['#d8c7b0', '#6b2a28'],
      ['#4f8088', '#f5e6cf']
    ],
    2026: [
      ['#e2ae3e', '#3a1a10'],
      ['#8fb39a', '#16281f'],
      ['#2f4d68', '#f1dcb8'],
      ['#e9dfd0', '#a8322f'],
      ['#c98399', '#341019']
    ]
  };
  var ink = function (n) {
    return n === YEAR ? look.label : songs()[n].ink || (INKS[year] || INKS[2026])[n];
  };
  var faces = {};
  function fit(c, text, width, px, weight) {
    do {
      c.font = weight + ' ' + px + 'px Fraunces, Georgia, serif';
      px *= 0.94;
    } while (c.measureText(text).width > width && px > 0.03);
  }
  function press(n, px) {
    var q = px || S,
      cn = document.createElement('canvas'),
      c = cn.getContext('2d');
    cn.width = cn.height = Math.ceil(2.02 * q);
    c.setTransform(q, 0, 0, q, cn.width / 2, cn.width / 2);
    circle(c, 0, 0, 1, '#150c0f');
    if (n === YEAR) for (var w = 0; w < WEEKS; w++) groove(c, w);
    else
      // Plain vinyl. The grooves wobble a little, so you can see it turn.
      for (var i = 0; i < 74; i++) {
        var r = 0.955 - i * 0.0073,
          k = 0.5 + 0.5 * Math.sin(i * 0.9 + n * 2) * Math.sin(i * 0.23);
        c.strokeStyle = 'rgba(255,214,200,' + (0.05 + 0.09 * k).toFixed(3) + ')';
        c.lineWidth = 0.0035;
        c.beginPath();
        c.arc(0.0025, 0, r, 0, 7);
        c.stroke();
      }
    var k2 = ink(n);
    circle(c, 0, 0, R_LABEL, k2[0]);
    c.strokeStyle = k2[1];
    c.globalAlpha = 0.3;
    c.lineWidth = 0.004;
    c.beginPath();
    c.arc(0, 0, R_LABEL * 0.91, 0, 7);
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = k2[1];
    c.textAlign = 'center';
    if (n === YEAR) {
      c.font = '600 .15px Fraunces, Georgia, serif';
      c.fillText(year, 0, -0.085);
      c.font = '400 .05px Fraunces, Georgia, serif';
      c.fillText('Max Gibbard', 0, 0.13);
    } else {
      var s = songs()[n];
      fit(c, s.song, 0.47, 0.085, 600);
      c.fillText(s.song, 0, -0.1);
      fit(c, s.artist, 0.44, 0.055, 400);
      c.fillText(s.artist, 0, 0.13);
    }
    circle(c, 0, 0, 0.021, '#150c0f');
    return cn;
  }
  // Each song's cover is a tree grown from its length: the minutes turn one side
  // of every fork, the seconds the other.
  function cover(n) {
    var cn = el('canvas', null, 'cover'),
      Z = 320,
      c = cn.getContext('2d'),
      k = ink(n);
    cn.width = cn.height = Z;
    c.fillStyle = k[0];
    c.fillRect(0, 0, Z, Z);
    if (n === YEAR) {
      c.fillStyle = look.sleeve[0];
      c.fillRect(0, 0, Z, Z);
      c.strokeStyle = look.sleeve[1];
      D.years[year].weeks.forEach(function (w, i) {
        c.lineWidth = 0.6 + 3.4 * Math.min(1.2, w.minutes / 900);
        c.globalAlpha = 0.85;
        c.beginPath();
        c.arc(0, Z, 26 + i * 7.6, -Math.PI / 2, 0);
        c.stroke();
      });
      c.globalAlpha = 1;
      c.fillStyle = '#eef2f5';
      c.font = '600 74px Fraunces, Georgia, serif';
      c.fillText(year, 18, 76);
      return cn;
    }
    var s = songs()[n],
      t = secs(s),
      L = 0.1 + (Math.floor(t / 60) / 8) * 0.8,
      R = 0.16 + ((t % 60) / 60) * 0.8,
      segs = [],
      box = [1e9, 1e9, -1e9, -1e9];
    (function grow(x, y, len, a, d) {
      var x2 = x + Math.sin(a) * len,
        y2 = y - Math.cos(a) * len;
      segs.push([x, y, x2, y2, d]);
      box = [Math.min(box[0], x2, x), Math.min(box[1], y2, y), Math.max(box[2], x2, x), Math.max(box[3], y2, y)];
      if (d < 9) {
        grow(x2, y2, len * 0.74, a - L, d + 1);
        grow(x2, y2, len * 0.7, a + R, d + 1);
      }
    })(0, 0, 1, 0, 0);
    var z = Math.min(270 / (box[2] - box[0]), 262 / (box[3] - box[1])),
      ox = Z / 2 - ((box[0] + box[2]) / 2) * z,
      oy = Z - box[3] * z;
    c.strokeStyle = k[1];
    c.lineCap = 'round';
    segs.forEach(function (q) {
      c.lineWidth = Math.max(0.8, 11 * Math.pow(0.68, q[4]));
      c.beginPath();
      c.moveTo(ox + q[0] * z, oy + q[1] * z);
      c.lineTo(ox + q[2] * z, oy + q[3] * z);
      c.stroke();
    });
    return cn;
  }

  /* Drawing the deck ------------------------------------------------------- */
  var inked = null,
    settle_ = 0,
    lamp = 0;
  function pic(n) {
    return faces[n] || (faces[n] = press(n));
  }
  function draw() {
    if (!S || !seen) return;
    if (on !== null && inked !== year + ':' + on) {
      inked = year + ':' + on;
      deck.face(pic(on), on !== YEAR);
    }
    deck.draw(scene());
    if (!near) hours();
  }
  function scene() {
    var far = needle;
    if (near && on === YEAR) far += (radius(shown) - needle) * Math.min(1, zoom * 3);
    return {
      t: zoom,
      el: settle_,
      spin: spin,
      needle: far,
      lift: lift,
      record: on !== null,
      year: on === YEAR,
      played: on !== YEAR && pos > 0,
      power: lamp,
      hot: hot,
      light: document.documentElement.getAttribute('data-theme') === 'light',
      look: look,
      unseen: zoom > 0.86
    };
  }
  // The hours round the year's record, printed on the wood. They only hold while it's still.
  function hours() {
    var h = $('hours'),
      up = on === YEAR && !spin && state !== 'changing';
    h.classList.toggle('up', up);
    if (!up) return;
    [
      [0, -1.3],
      [1.33, 0],
      [0, 1.17],
      [-1.18, 0]
    ].forEach(function (q, i) {
      var a = deck.project([q[0], -0.115, q[1]]),
        b = deck.project([q[0], -0.115, q[1] + 0.2]),
        turn = i % 2 ? Math.atan2(b[1] - a[1], b[0] - a[0]) + (i === 3 ? Math.PI : 0) : 0;
      h.children[i].style.transform =
        'translate(-50%,' +
        (i ? -50 : -125) +
        '%) translate(' +
        a[0].toFixed(1) +
        'px,' +
        a[1].toFixed(1) +
        'px) rotate(' +
        turn.toFixed(3) +
        'rad)';
    });
  }

  /* Movement --------------------------------------------------------------- */
  // A newer job abandons the older one.
  function tween(id, ms, f) {
    return new Promise(function (done) {
      // There are no frames in a background tab.
      if (document.hidden) {
        if (id === job) {
          f(1);
          done();
        }
        return;
      }
      if (still.matches) ms = 0;
      var t0 = performance.now();
      (function step(now) {
        if (id !== job) return;
        var k = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1;
        f(k < 0.5 ? 2 * k * k : 1 - Math.pow(2 - 2 * k, 2) / 2);
        draw();
        if (k < 1) requestAnimationFrame(step);
        else done();
      })(t0);
    });
  }
  function armTo(id, r) {
    var a = needle,
      to = typeof r === 'function' ? r() : r;
    return tween(id, 200 + Math.abs(to - a) * 800, function (k) {
      needle = a + ((typeof r === 'function' ? r() : r) - a) * k;
    });
  }
  function raise(id, to) {
    var a = lift;
    return a === to
      ? Promise.resolve()
      : tween(id, 110, function (k) {
          lift = a + (to - a) * k;
        });
  }

  var cell = function (n) {
    return $('crate').children[n + 1];
  };
  function slotBox(n) {
    var lp = cell(n).querySelector('.lp'),
      b = (lp || cell(n).querySelector('.sleeve')).getBoundingClientRect(),
      w = b.width * 0.94;
    // Without lp, its cover is still being made.
    return lp
      ? { x: b.left, y: b.top, w: b.width }
      : { x: b.left + b.width * 0.38 + w * 0.67, y: b.top + b.width * 0.05, w: w };
  }
  function copy(n) {
    var c = document.createElement('canvas'),
      f = pic(n);
    c.width = c.height = f.width;
    c.getContext('2d').drawImage(f, 0, 0);
    c.className = 'flying';
    c.style.width = c.style.height = '480px';
    return c;
  }
  // A flying record is a flat picture pulled to four corners: square on at the shelf, tilted
  // like the platter when it gets there, so it lands without a seam.
  var CORNERS = [
    [-1.01, -1.01],
    [1.01, -1.01],
    [1.01, 1.01],
    [-1.01, 1.01]
  ];
  function flatQuad(b, turn) {
    var h = b.w / 2.02,
      C = Math.cos(turn || 0),
      Z = Math.sin(turn || 0);
    return CORNERS.map(function (q) {
      return [b.x + b.w / 2 + (C * q[0] - Z * q[1]) * h, b.y + b.w / 2 + (Z * q[0] + C * q[1]) * h];
    });
  }
  function deckQuad(up, turn) {
    var b = cv.getBoundingClientRect(),
      C = Math.cos(turn),
      Z = Math.sin(turn);
    return CORNERS.map(function (q) {
      var p = deck.project([C * q[0] - Z * q[1], up, Z * q[0] + C * q[1]]);
      return [p[0] + b.left, p[1] + b.top];
    });
  }
  function pull(c, q) {
    var W = 480,
      a = q[0],
      b = q[1],
      d = q[2],
      e = q[3],
      x1 = b[0] - d[0],
      x2 = e[0] - d[0],
      x3 = a[0] - b[0] + d[0] - e[0],
      y1 = b[1] - d[1],
      y2 = e[1] - d[1],
      y3 = a[1] - b[1] + d[1] - e[1],
      k = x1 * y2 - x2 * y1;
    var g_ = (x3 * y2 - x2 * y3) / k,
      h = (x1 * y3 - x3 * y1) / k;
    c.style.transform =
      'matrix3d(' +
      [
        (b[0] - a[0] + g_ * b[0]) / W,
        (b[1] - a[1] + g_ * b[1]) / W,
        0,
        g_ / W,
        (e[0] - a[0] + h * e[0]) / W,
        (e[1] - a[1] + h * e[1]) / W,
        0,
        h / W,
        0,
        0,
        1,
        0,
        a[0],
        a[1],
        0,
        1
      ]
        .map(function (v) {
          return Math.abs(v) < 1e-9 ? 0 : v;
        })
        .join(',') +
      ')';
  }
  function put(c, b) {
    pull(c, flatQuad(b));
  }
  var soft = function (k) {
    k = Math.min(1, Math.max(0, k));
    return k * k * (3 - 2 * k);
  };
  // way 1: from the shelf onto the deck. way -1: off the deck and home.
  function fly(c, n, way, ms, from, turn) {
    if (document.hidden || still.matches) {
      c.remove();
      return Promise.resolve();
    }
    if (!c.isConnected) document.body.append(c);
    return new Promise(function (done) {
      var t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, Math.max(0, (now - t0) / ms)),
          p = way > 0 ? k : 1 - k,
          s = soft(p / 0.86),
          up = 0.5 * soft((1 - p) / 0.34);
        var A = flatQuad(from || slotBox(n), (turn || 0) * s),
          B = deckQuad(up, (turn || 0) * s);
        pull(
          c,
          A.map(function (q, i) {
            return [q[0] + (B[i][0] - q[0]) * s, q[1] + (B[i][1] - q[1]) * s];
          })
        );
        if (k < 1 && !document.hidden) requestAnimationFrame(step);
        else {
          done();
          if (way > 0) {
            c.style.opacity = 0;
            setTimeout(function () {
              c.remove();
            }, 160);
          } else c.remove();
        }
      })(t0);
    });
  }
  // A record slides clear of its cover before it flies, and back in behind it when it's home.
  var homing = null,
    leaving = null;
  function slots() {
    [].forEach.call($('crate').children, function (li, i) {
      li.classList.toggle('out', on === i - 1 || homing === i - 1 || (on === null && leaving === i - 1));
      li.classList.toggle('pull', homing === i - 1 || leaving === i - 1);
      li.firstChild.setAttribute('aria-pressed', want === i - 1);
    });
  }

  /* The player ------------------------------------------------------------- */

  // One state at a time, and the only ways out of each. go is what the button says: whether
  // it should be playing once it can.
  var MOVES = {
    paused: ['changing', 'waiting', 'playing'],
    changing: ['paused', 'waiting', 'playing', 'stuck'],
    waiting: ['changing', 'playing', 'paused', 'stuck'],
    playing: ['changing', 'waiting', 'paused'],
    stuck: ['changing', 'waiting', 'playing', 'paused']
  };
  var state = 'paused',
    go = false,
    patience = 0,
    stall = 0,
    hiss = 0;
  function to(next) {
    if (next === state) {
      icon();
      return;
    }
    if (MOVES[state].indexOf(next) < 0) return;
    state = next;
    clearTimeout(patience);
    clearTimeout(stall);
    if (next !== 'changing') go = next === 'playing' || next === 'waiting';
    clearTimeout(hiss);
    if (next === 'waiting') {
      crackleOn();
      hiss = setTimeout(quiet, 4000);
      patience = setTimeout(function () {
        to('stuck');
      }, 22000);
    } else quiet();
    icon();
    offline();
    loop();
  }
  // Play a record. The button, the shelf and the end of a song all come here.
  function play(n, held, from) {
    wake();
    if (n !== want) {
      hush();
      want = n;
      pos = 0;
      fresh = true;
      if (n === YEAR) week = 0;
      go = true;
      to('changing');
      words();
      swap(held, from);
      return;
    }
    if (held) held.remove();
    go = true;
    icon();
    if (state === 'changing' || state === 'playing' || state === 'waiting') return;
    if (on === YEAR ? week >= WEEKS - 1 : pos >= 1) {
      week = on === YEAR ? 0 : week;
      pos = 0;
      fresh = true;
      to('changing');
      settle(++job);
    } else start();
  }
  function pause() {
    go = false;
    hush();
    if (state === 'changing') icon();
    else to('paused');
  }
  function start() {
    var s = on === YEAR ? null : songs()[on],
      first = fresh;
    fresh = false;
    if (!s) {
      to('playing');
      note(week, 1);
      words();
    } else if (!s.spotify || !sp) to('playing');
    else {
      to('waiting');
      if (!sp.play(s.spotify, first, s.also)) to('stuck');
      offline();
    }
  }
  // The arm comes down where the music will start.
  async function settle(id) {
    if (near) needle = target();
    else {
      await raise(id, 1);
      await armTo(id, target);
      await raise(id, 0);
    }
    if (go) start();
    else to('paused');
  }

  /* Changing the year ------------------------------------------------------ */

  // A year is a box set and its cover is the lid. The songs slide in behind it, the box is
  // swapped for the next year's, the lid opens, and the new songs come out.
  var wait = function (ms) {
    return new Promise(function (r) {
      setTimeout(r, still.matches || document.hidden ? 0 : ms);
    });
  };
  function move(e, frames, ms, delay, ease) {
    if (!e || still.matches || document.hidden) return Promise.resolve();
    var a = e.animate(frames, {
      duration: ms,
      delay: delay || 0,
      easing: ease || 'cubic-bezier(.45,0,.2,1)',
      fill: 'both'
    });
    return Promise.race([a.finished.catch(function () {}), wait(ms + (delay || 0) + 400)]).then(function () {
      return a;
    });
  }
  var SHUT = 'perspective(560px) rotateY(0deg)',
    OPEN = 'perspective(560px) rotateY(-76deg)';
  function lid(open, delay) {
    return move(
      cell(YEAR).querySelector('.cover'),
      open ? [{ transform: SHUT }, { transform: OPEN }] : [{ transform: OPEN }, { transform: SHUT }],
      open ? 240 : 210,
      delay
    );
  }
  function inBox(li) {
    var a = cell(YEAR);
    return 'translate(' + (a.offsetLeft - li.offsetLeft) + 'px,' + (a.offsetTop - li.offsetTop) + 'px)';
  }
  function covers() {
    return [].slice.call($('crate').children, 1);
  }
  async function gather() {
    var ul = $('crate'),
      all = covers();
    all.forEach(function (li) {
      li.classList.remove('there');
    });
    ul.classList.add('boxing', 'mute');
    if (ul.scrollLeft > 2) {
      ul.scrollTo({ left: 0, behavior: still.matches ? 'auto' : 'smooth' });
      await wait(260);
    }
    lid(true);
    await wait(100);
    await Promise.all(
      all.map(function (li, i) {
        return move(
          li.querySelector('.sleeve'),
          [{ transform: 'none' }, { transform: inBox(li) }],
          380,
          (all.length - 1 - i) * 32
        );
      })
    );
    await lid(false);
    ul.classList.add('boxed'); // shut: they're in it now
  }
  async function unbox() {
    var ul = $('crate'),
      all = covers();
    lid(true)
      .then(function () {
        return wait(380);
      })
      .then(function () {
        return lid(false);
      });
    await wait(120);
    var out = all.map(function (li, i) {
      return move(
        li.querySelector('.sleeve'),
        [{ transform: inBox(li) }, { transform: 'none' }],
        520,
        i * 70,
        'cubic-bezier(.3,.7,.2,1)'
      ).then(function (a) {
        if (a) a.cancel();
        li.classList.add('there');
      });
    });
    ul.classList.remove('boxed');
    Promise.all(out).then(function () {
      ul.classList.remove('boxing', 'mute');
    });
    await wait(180);
  }

  // Trade records until the one on the deck is the one asked for last: arm up and away, the
  // old one home to its cover, the new one down.
  var swapping = null,
    turnTo = null; // a year picked, not yet on the page
  function swap(held, from) {
    if (swapping) {
      if (held) held.remove();
      return;
    }
    var id = ++job;
    swapping = (async function () {
      var shut = null;
      if (near) await leave(false, 700);
      do {
        if (turnTo) shut = gather();
        await raise(id, 1);
        await armTo(id, REST);
        while (on !== want || turnTo) {
          var old = on,
            turn = Math.atan2(Math.sin(spin), Math.cos(spin)),
            off = old === null ? null : copy(old);
          on = null;
          if (off) {
            document.body.append(off);
            pull(off, deckQuad(0, turn));
          }
          if (turnTo) {
            homing = old;
            slots();
            draw();
            shut = shut || gather();
            if (off) await fly(off, old, -1, 560, null, turn);
            homing = null;
            await shut;
            shut = null;
            slots();
            await move(
              cell(YEAR).querySelector('.sleeve'),
              [{ transform: 'none' }, { transform: 'translateX(-170%)' }],
              200,
              0,
              'cubic-bezier(.5,0,.8,.4)'
            );
            var y = turnTo;
            turnTo = null;
            old = off = null;
            show(y);
            $('crate').classList.add('boxing', 'mute', 'boxed');
            await Promise.all([
              pressed,
              move(
                cell(YEAR).querySelector('.sleeve'),
                [{ transform: 'translateX(-170%)' }, { transform: 'none' }],
                340,
                0,
                'cubic-bezier(.2,.8,.2,1)'
              ).then(function (a) {
                if (a) a.cancel();
              })
            ]);
            await unbox();
          }
          var next = want,
            carried = held,
            start = held ? from : null;
          held = null;
          homing = old;
          slots();
          draw();
          if (carried) cell(next).classList.add('out');
          else cell(next).classList.add('pull');
          var back =
            off &&
            fly(off, old, -1, 560, null, turn).then(function () {
              homing = null;
              slots();
              if (leaving === null) cell(next).classList.toggle('pull', !carried);
            });
          await Promise.all([
            back,
            new Promise(function (r) {
              setTimeout(r, still.matches ? 0 : 180);
            }).then(function () {
              leaving = next;
              slots();
              return fly(carried || copy(next), next, 1, carried ? 380 : 640, start);
            })
          ]);
          homing = leaving = null;
          on = next;
          spin = speed = 0;
          slots();
          draw();
        }
        await armTo(id, target);
      } while (on !== want || turnTo);
      if (held) held.remove();
      await raise(id, 0);
    })();
    swapping.then(function () {
      swapping = null;
      if (on !== want || turnTo) swap();
      else if (go) start();
      else to('paused');
    });
  }

  function run(now) {
    if (!looping) return;
    var dt = Math.min(0.1, (now - lastT) / 1000),
      turning = state === 'playing' || state === 'waiting';
    lastT = now;
    // Down by the needle the record turns in slow motion. The year stops the way it's read,
    // midnight at the back.
    var top = turning ? (200 * Math.PI) / 180 : 0,
      low = turning ? 0.075 : 0,
      home = false;
    speed += (top + (low - top) * Math.min(1, zoom * 1.7) - speed) * Math.min(1, dt * 5);
    if (on === YEAR && !turning && spin && !near) {
      var left = Math.PI * 2 - spin;
      speed = Math.max(0.3, Math.min(Math.max(speed, 2.6), left * 3));
      home = true;
      if (speed * dt >= left - 0.004) spin = speed = 0;
    }
    if (!still.matches) spin = (spin + speed * dt) % (Math.PI * 2);
    var glow = (go ? 1 : 0) - lamp;
    lamp = Math.abs(glow) < 0.02 ? (go ? 1 : 0) : lamp + glow * Math.min(1, dt * 14);
    if (state === 'playing') {
      if (on === YEAR) {
        pos += dt / BEAT;
        if (pos >= 1) {
          pos = 0;
          if (week < WEEKS - 1) {
            week++;
            note(week, 1);
            words();
          } else {
            ending();
            pause();
          }
        }
        needle = radius(Math.min(WEEKS - 1, week + pos));
      } else {
        // Spotify says where the song is; between its updates, keep moving at the song's own pace.
        var s = songs()[on],
          real = s.spotify && sp;
        // A small difference is made up by running a touch fast or slow, never by stepping back.
        var long = real ? (sp.length || 180000) / 1000 : SONG_SECONDS,
          catchUp = (Math.max(-0.3, Math.min(0.3, behind * long * 0.8)) * dt) / long;
        behind -= catchUp;
        pos = Math.min(real ? 0.999 : 1, pos + dt / long + catchUp);
        if (pos >= 1) next();
      }
    }
    var gap = on === null || state === 'changing' || on === YEAR ? 0 : target() - needle;
    needle += gap * Math.min(1, dt * 9);
    var far = near && follow(dt);
    if (!near) draw();
    else if (!moving) drawNear(now);
    if (turning || far || home || Math.abs(glow) >= 0.02 || Math.abs(gap) > 0.0005 || speed > (near ? 0.002 : 0.02))
      requestAnimationFrame(run);
    else {
      looping = false;
      speed = 0;
    }
  }
  function loop() {
    if (!looping) {
      looping = true;
      lastT = performance.now();
      requestAnimationFrame(run);
    }
  }
  function next() {
    if (on < songs().length - 1) play(on + 1);
    else {
      pos = 1;
      pause();
    }
  }

  function goWeek(w, sound) {
    w = Math.max(0, Math.min(WEEKS - 1, Math.round(w)));
    if (w === week && want === YEAR) return;
    if (go) pause();
    week = w;
    pos = 0;
    if (want !== YEAR) {
      want = YEAR;
      to('changing');
      words();
      swap();
    } else words();
    if (sound) {
      wake();
      note(w, 0.9);
    }
    if (on === YEAR && !swapping) {
      job++;
      to('paused');
      lift = 0;
      needle = radius(w);
      if (near) loop();
      else draw();
    }
  }

  /* The view from the side ------------------------------------------------- */
  var view = window.NeedleView && NeedleView($('close')),
    moving = false,
    trip = 0,
    sharp = 1,
    slow = 0,
    lastNear = 0;
  // Which groove the needle is in. A song's grooves run inward with the arm. The year's are
  // its weeks, so the needle hops from one to the next.
  function follow(dt) {
    var d = on === YEAR ? week - shown : 0;
    shown = on === YEAR ? (Math.abs(d) < 0.004 ? week : shown + d * Math.min(1, dt * 16)) : 0;
    return shown !== (on === YEAR ? week : 0);
  }
  function drawNear(now) {
    if (!moving && (!seen || now - lastNear < 12)) return; // off the screen, or a screen faster than 60 a second
    draw();
    if (zoom < 0.5) {
      $('close').style.opacity = 0;
      lastNear = now;
      return;
    }
    var b = $('close'),
      q = Math.min(2, Math.max(2, window.devicePixelRatio || 1)) * sharp;
    // If this machine can't keep up, draw fewer pixels.
    var ms = now - lastNear;
    lastNear = now;
    slow = ms > 34 && ms < 400 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 8 && sharp > 0.4) {
      sharp *= 0.78;
      slow = 0;
    }
    view.size(Math.round(b.clientWidth * q), Math.round(b.clientHeight * q));
    $('close').style.opacity = Math.min(1, Math.max(0, (zoom - 0.56) / 0.24));
    view.draw({
      look: look,
      camera: deck.camera,
      spin: spin,
      needle: needle,
      week: on === YEAR ? shown : null,
      hop: Math.min(1, Math.abs(week - shown) * 2.5)
    });
  }
  function viewButton() {
    $('view-text').textContent = near ? 'Back up' : 'Down to the needle';
    $('view-icon').setAttribute(
      'd',
      near ? 'M12 19V5M6 11l6-6 6 6' : 'M4 5h9l2 4h-9zM12 9l-1 7M3 19l3-3 3 3 2-3 2 3 3-3 3 3'
    );
    $('deckbox').classList.toggle('near', near);
  }
  function travel(to, all) {
    var id = ++trip,
      from = zoom,
      t0 = performance.now(),
      ms = still.matches || document.hidden ? 0 : (all || 1900) * Math.abs(to - from);
    moving = true;
    return new Promise(function (done) {
      (function step(now) {
        if (id !== trip) return;
        var k = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1;
        zoom = from + (to - from) * k;
        drawNear(now);
        if (k < 1) requestAnimationFrame(step);
        else {
          moving = false;
          done();
        }
      })(t0);
    });
  }
  function approach() {
    if (state === 'changing' || near) return;
    near = true;
    shown = on === YEAR ? week : 0;
    sharp = 1;
    slow = 0;
    lastNear = performance.now();
    view.face(press(on, 2048 / 2.02), on !== YEAR);
    moving = true;
    $('hours').classList.remove('up');
    viewButton();
    loop();
    travel(1);
  }
  function leave(now, ms) {
    if (!near) return Promise.resolve();
    function end() {
      near = moving = false;
      zoom = 0;
      $('close').style.opacity = 0;
      viewButton();
      draw();
      loop();
    }
    if (now) {
      trip++;
      end();
      return Promise.resolve();
    }
    return travel(0, ms).then(end);
  }
  if (window.IntersectionObserver)
    new IntersectionObserver(function (e) {
      var was = seen;
      seen = e[e.length - 1].isIntersecting;
      if (seen && !was) {
        if (near) loop();
        else draw();
      }
    }).observe($('deckbox'));
  deck.again = function () {
    inked = null;
    draw();
  };
  if (view && !flat) {
    $('view').hidden = false;
    viewButton();
    $('view').addEventListener('click', function () {
      if (near) leave();
      else approach();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && near) leave();
    });
    $('close').addEventListener('webglcontextlost', function () {
      leave(true);
      $('view').hidden = true;
    });
  }

  /* Sound ------------------------------------------------------------------ */

  // Everything but the songs is made here.
  var ac,
    out,
    crackle,
    SCALE = [0, 2, 4, 7, 9];
  // Has to be called from a click or key press, or the browser won't allow sound.
  function wake() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        out = ac.createDynamicsCompressor();
        out.connect(ac.destination);
        // The room it's played in: half a second of soft early sound, then a tail.
        var room = ac.createConvolver(),
          wet = ac.createGain(),
          len = (ac.sampleRate * 2.6) | 0,
          ir = ac.createBuffer(2, len, ac.sampleRate);
        [0, 1].forEach(function (ch) {
          var q = ir.getChannelData(ch),
            low = 0;
          for (var k = 0; k < len; k++) {
            var at_ = k / len,
              soft_ = 0.5 - 0.42 * at_;
            low += (Math.random() * 2 - 1 - low) * soft_;
            q[k] = low * Math.pow(1 - at_, 3.2) * Math.min(1, k / 500);
          }
        });
        room.buffer = ir;
        wet.gain.value = 0.55;
        ac.bus = ac.createGain();
        ac.bus.connect(out);
        ac.bus.connect(room);
        room.connect(wet).connect(out);
        var n = ac.sampleRate * 5,
          b = ac.createBuffer(1, n, ac.sampleRate),
          d = b.getChannelData(0),
          i,
          j;
        for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.05;
        for (i = 0; i < 70; i++) {
          var p = (Math.random() * (n - 90)) | 0,
            v = 0.3 + Math.random() * 0.7;
          for (j = 0; j < 80; j++) d[p + j] += (Math.random() * 2 - 1) * v * Math.exp(-j / 12);
        }
        var src = ac.createBufferSource(),
          lp = ac.createBiquadFilter();
        src.buffer = b;
        src.loop = true;
        lp.type = 'lowpass';
        lp.frequency.value = 3800;
        crackle = ac.createGain();
        crackle.gain.value = 0;
        src.connect(lp).connect(crackle).connect(out);
        src.start();
      }
      ac.resume();
    } catch (e) {
      ac = null;
    }
  }
  // A soft piano: a felt hammer on a string, so the high partials are quiet and die first.
  function piano(midi, vol, when) {
    var f = 440 * Math.pow(2, (midi - 69) / 12),
      t = ac.currentTime + (when || 0),
      long = 3.4 * Math.pow(2, (57 - midi) / 24),
      body = ac.createBiquadFilter(),
      side = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    body.type = 'lowpass';
    body.frequency.value = Math.min(4200, 900 + f * 2.6);
    body.Q.value = 0.2;
    if (side.pan) side.pan.value = Math.max(-0.35, Math.min(0.35, (midi - 66) / 40));
    body.connect(side).connect(ac.bus);
    [
      [1, 1],
      [2, 0.42],
      [3, 0.2],
      [4, 0.09],
      [5, 0.045],
      [6, 0.02]
    ].forEach(function (h) {
      var o = ac.createOscillator(),
        a = ac.createGain(),
        n = h[0],
        end = long / (0.55 + 0.45 * n);
      o.frequency.value = f * n * Math.sqrt(1 + 0.0004 * n * n);
      o.detune.value = n === 1 ? 0 : n % 2 ? 1.5 : -1.5;
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(vol * h[1], t + 0.012);
      a.gain.exponentialRampToValueAtTime(vol * h[1] * 0.38, t + 0.16 + end * 0.08);
      a.gain.exponentialRampToValueAtTime(0.0001, t + end);
      o.connect(a).connect(body);
      o.start(t);
      o.stop(t + end + 0.05);
    });
  }
  // The top three weeks share the top note, so one huge week doesn't flatten the rest.
  var level = function (w) {
    var m = D.years[year].weeks.map(function (x) {
        return x.minutes;
      }),
      up = m.slice().sort(function (a, b) {
        return a - b;
      }),
      lo = up[0],
      hi = up[WEEKS - 3];
    return Math.min(1, (m[w] - lo) / (hi - lo || 1));
  };
  var monthOf = function (w) {
    return new Date(Date.UTC(+year, 0, 1 + w * 7)).getUTCMonth();
  };
  // A note a week: the more minutes, the higher. Five notes of A major, so any year is a tune.
  // A quiet rolled chord opens each month, from notes that sit under all five.
  var CHORDS = [
    [45, 52, 61], // A
    [42, 49, 57], // F sharp minor
    [38, 50, 57], // D
    [40, 52, 59] // E, without its third
  ];
  function chord(c, vol) {
    c.forEach(function (m, i) {
      piano(m, vol, i * 0.045);
    });
  }
  function note(w, vol) {
    if (!ac) return;
    var l = level(w),
      i = Math.round(l * 10);
    piano(57 + Math.floor(i / 5) * 12 + SCALE[i % 5], (0.15 + 0.07 * l) * vol);
    if (state === 'playing' && (w === 0 || monthOf(w) !== monthOf(w - 1))) chord(CHORDS[monthOf(w) % 4], 0.075);
  }
  // Home to A when December's over.
  function ending() {
    if (ac) {
      chord([45, 52, 57, 61, 64], 0.08);
      piano(69, 0.13, 0.24);
    }
  }
  function crackleOn() {
    if (ac) crackle.gain.setTargetAtTime(0.09, ac.currentTime, 0.08);
  }

  // What Spotify reports, for the song that's on. The crackle is only ever for the wait.
  var sp =
    window.SpotifyPlayer &&
    SpotifyPlayer($('player'), function (e) {
      if (e.type === 'state') {
        offline();
        if (e.state === 'blocked' && state === 'waiting') to('stuck');
        return;
      }
      if (state === 'changing' || on === YEAR || e.id !== songs()[on].spotify) return;
      if (e.type === 'ended') {
        pos = 1;
        next();
        return;
      }
      if (e.type === 'refused') {
        to('stuck');
        return;
      }
      if (e.type === 'waiting') {
        if (state === 'playing') {
          clearTimeout(stall);
          stall = setTimeout(function () {
            to('waiting');
          }, 700);
        }
        return;
      }
      clearTimeout(stall);
      behind = e.at - pos;
      if (Math.abs(behind) * sp.length > 1500 || state !== 'playing') {
        pos = Math.min(0.999, e.at);
        behind = 0;
      }
      to(e.type);
      loop();
    });
  function offline() {
    var s = want === YEAR ? null : songs()[want],
      off = !!(s && s.spotify && sp && sp.state === 'blocked'),
      no = off || !!(s && s.spotify && state === 'stuck');
    $('offline').hidden = !no;
    $('why').textContent = off ? "Spotify can't load here." : "Spotify won't play this one here.";
    if (no) $('open-song').href = 'https://open.spotify.com/track/' + s.spotify;
    $('player').hidden = off;
    $('drawer').classList.toggle('open', !!(s && s.spotify));
  }
  function hush() {
    if (sp) sp.pause();
    quiet();
  }
  function quiet() {
    if (ac) crackle.gain.setTargetAtTime(0, ac.currentTime, 0.05);
  }

  /* Words ------------------------------------------------------------------ */
  function span(w) {
    var a = Date.UTC(+year, 0, 1 + w * 7),
      b = w === WEEKS - 1 ? Date.UTC(+year, 11, 31) : a + 6 * DAY;
    return (
      fmtDate(a) +
      ' to ' +
      (new Date(a).getUTCMonth() === new Date(b).getUTCMonth() ? new Date(b).getUTCDate() : fmtDate(b))
    );
  }
  function icon() {
    var p = go;
    $('play-icon').setAttribute('d', p ? 'M6 5h4.500v14H6zM13.500 5H18v14h-4.500z' : 'M8 4.500v15L20.500 12z');
    $('play').setAttribute('aria-label', p ? 'Pause' : want === YEAR ? 'Play the year' : 'Play ' + songs()[want].song);
    mini();
  }
  var marks = [],
    cursor;
  function MONTH(s) {
    var m = MONTHS.map(function () {
      return 0;
    });
    s.weeks.forEach(function (n, w) {
      m[monthOf(w)] += n;
    });
    return new Date(Date.UTC(2000, m.indexOf(Math.max.apply(null, m)), 1)).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'long'
    });
  }

  /* The meters ------------------------------------------------------------- */

  // A scale tops out at the year's third biggest week. One huge week pins the needle, and the
  // number under it still says how far past it went.
  var third = function (y, k) {
    return y.weeks
      .map(function (w) {
        return w[k];
      })
      .sort(function (a, b) {
        return b - a;
      })[2];
  };
  var nice = function (v) {
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    return (
      [1, 1.5, 2, 3, 4, 5, 6, 8, 10].filter(function (k) {
        return k * p >= v;
      })[0] * p
    );
  };
  function gauge(i, label, value, top) {
    var m = $('meters').children[i];
    if (!m) {
      m = el('div', null, 'meter');
      var G = svg('svg', { viewBox: '-22 0 204 92', 'aria-hidden': 'true' }),
        at_ = function (k, r) {
          var a = ((k * 96 - 48) * Math.PI) / 180;
          return (80 + Math.sin(a) * r).toFixed(1) + ' ' + (112 - Math.cos(a) * r).toFixed(1);
        };
      G.append(
        svg('path', { class: 'arc', d: 'M' + at_(0, 82) + 'A82 82 0 0 1 ' + at_(0.8, 82) }),
        svg('path', { class: 'arc hi', d: 'M' + at_(0.8, 82) + 'A82 82 0 0 1 ' + at_(1, 82) })
      );
      for (var k = 0; k <= 20; k++)
        G.append(
          svg('path', {
            class: 'tick' + (k > 16 ? ' hi' : ''),
            d: 'M' + at_(k / 20, 82) + 'L' + at_(k / 20, k % 5 ? 87 : 91)
          })
        );
      [0, 0.5, 1].forEach(function (q) {
        var p = at_(q, q === 0.5 ? 97 : 93).split(' ');
        G.append(
          svg('text', { x: p[0], y: p[1], class: 'num', 'text-anchor': q === 0.5 ? 'middle' : q ? 'start' : 'end' })
        );
      });
      G.append(svg('path', { class: 'hand', d: 'M80 92V27' }));
      m.append(G, el('p'));
      m.lastChild.append(el('b'), document.createTextNode(' '), el('span'));
      $('meters').append(m);
    }
    m.querySelectorAll('.num').forEach(function (t, j) {
      t.textContent = num((top * j) / 2);
    });
    m.querySelector('.hand').style.transform = 'rotate(' + (Math.min(1.04, value / top) * 96 - 48).toFixed(1) + 'deg)';
    m.querySelector('b').textContent = num(value);
    m.querySelector('span').textContent = label.toLowerCase();
  }

  /* The tape counter ------------------------------------------------------- */

  // A wheel for every digit. They roll when the year changes.
  function reels(list) {
    var dl = $('numbers');
    if (!dl.firstChild)
      list.forEach(function (p) {
        var d = el('div'),
          dd = el('dd'),
          box = el('span', null, 'reel');
        box.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < 5; i++) {
          var w = el('span', null, 'wheel'),
            s = el('span');
          for (var k = 0; k < 10; k++) s.append(el('i', k));
          w.append(s);
          box.append(w);
        }
        dd.append(el('span', null, 'sr'), box);
        d.append(el('dt', p[0]), dd);
        dl.append(d);
      });
    list.forEach(function (p, i) {
      var dd = dl.children[i].lastChild,
        t = String(p[1]).padStart(5, '0'),
        lead = 5 - String(p[1]).length;
      dd.firstChild.textContent = num(p[1]);
      [].forEach.call(dd.lastChild.children, function (w, k) {
        w.classList.toggle('lead', k < lead);
        w.firstChild.style.transform = 'translateY(' + -t[k] * 10 + '%)';
        w.firstChild.style.transitionDelay = (4 - k) * 60 + 'ms';
      });
    });
  }
  function words() {
    var y = D.years[year];
    if (want === YEAR) {
      var w = y.weeks[week];
      $('when').textContent = span(week);
      $('song').textContent = w.plays ? w.song : 'Nothing played';
      $('artist').textContent = w.plays ? w.artist : '';
    } else {
      var s = songs()[want];
      $('when').textContent = 'Number ' + (want + 1) + ', most in ' + MONTH(s);
      $('song').textContent = s.song;
      $('artist').textContent = s.artist;
    }
    $('week').value = week;
    $('week').setAttribute('aria-valuetext', span(week));
    var tune = want === YEAR ? null : songs()[want].weeks,
      most = tune && Math.max.apply(null, tune);
    $('staff').classList.toggle('tune', !!tune);
    marks.forEach(function (m, i) {
      m.g.classList.toggle('on', !tune && i === week);
      m.g.classList.toggle('lit', !!(tune && tune[i]));
      m.g.style.setProperty('--much', tune ? (tune[i] / most).toFixed(2) : 0);
    });
    if (cursor) cursor.style.transform = 'translateX(' + marks[week].x + 'px)';
    $('stave').classList.toggle('sweep', state === 'playing' && want === YEAR);
    $('knob').style.transform = 'rotate(' + ((week / (WEEKS - 1)) * 300 - 150) + 'deg)';
    if (tune) {
      var s1 = songs()[want];
      gauge(0, 'Plays', s1.plays, nice(songs()[0].plays));
      gauge(1, 'Weeks played', tune.filter(Boolean).length, WEEKS);
    } else {
      var w1 = y.weeks[week];
      gauge(0, 'Minutes', w1.minutes, nice(third(y, 'minutes')));
      gauge(1, 'Songs', w1.songs, nice(third(y, 'songs')));
    }
    cv.setAttribute(
      'aria-label',
      want === YEAR
        ? 'The year as a record: a groove a week, January at the edge. Once around is a day, and brighter is more listening.'
        : 'A record: ' + $('song').textContent
    );
    slots();
    icon();
    offline();
  }

  /* The tuner dial --------------------------------------------------------- */
  var NS = 'http://www.w3.org/2000/svg',
    x0,
    step;
  function svg(tag, at, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in at) e.setAttribute(k, at[k]);
    if (text) e.textContent = text;
    return e;
  }
  function engrave() {
    var s = $('staff'),
      W = $('stave').clientWidth,
      small = W < 600,
      gap = small ? 7 : 10,
      top = small ? 34 : 46,
      base = top + gap * 4,
      H = base + (small ? 38 : 46),
      rx = small ? 2.7 : 5.9;
    if (!W) return;
    s.replaceChildren();
    marks = [];
    s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    s.style.height = H + 'px';
    for (var i = 0; i < 5; i++) s.append(svg('path', { class: 'l', d: 'M0 ' + (top + i * gap + 0.5) + 'H' + W }));
    s.append(
      svg('text', { class: 'c', x: 2, y: base - gap, 'font-size': gap * 4 }, '\uD834\uDD1E'),
      svg('rect', { class: 'g', x: W - 4, y: top, width: 4, height: gap * 4 + 1 }),
      svg('path', { class: 'l', d: 'M' + (W - 8) + ' ' + top + 'V' + base })
    );
    x0 = small ? 26 : 58;
    step = (W - 12 - x0) / WEEKS;
    cursor = svg('path', { class: 'cursor', d: 'M0 2V' + (base + gap * 1.4) });
    var groups = MONTHS.map(function () {
      return [];
    });
    for (var w = 0; w < WEEKS; w++)
      groups[monthOf(w)].push({
        w: w,
        x: x0 + (w + 0.5) * step,
        y: base + gap / 2 - (Math.round(level(w) * 9) * gap) / 2
      });
    groups.forEach(function (gr, mo) {
      var a = gr[0],
        z = gr[gr.length - 1],
        beam =
          Math.min.apply(
            null,
            gr.map(function (n) {
              return n.y;
            })
          ) -
          gap * 2.6;
      if (mo) s.append(svg('path', { class: 'l', d: 'M' + (a.x - step / 2) + ' ' + top + 'V' + base }));
      if (!small || mo % 2 === 0) s.append(svg('text', { class: 'm', x: a.x - rx, y: H - 4 }, MONTHS[mo]));
      s.append(svg('rect', { class: 'g', x: a.x + rx - 1.4, y: beam, width: z.x - a.x + 1.4, height: gap / 2 }));
      gr.forEach(function (n) {
        var e = svg('g', { class: 'n' });
        e.append(
          svg('ellipse', { cx: n.x, cy: n.y, rx: rx, ry: rx * 0.73, transform: 'rotate(-20 ' + n.x + ' ' + n.y + ')' }),
          svg('path', {
            class: 'stem',
            d: 'M' + (n.x + rx - 0.7) + ' ' + (n.y - 1) + 'V' + (beam + 1),
            'stroke-width': small ? 1 : 1.4
          })
        );
        s.append(e);
        marks[n.w] = { g: e, x: n.x };
      });
    });
    s.append(cursor);
  }

  /* The rest of the page --------------------------------------------------- */
  // A cover and the record inside it.
  function fill(n, li) {
    var sl = li.querySelector('.sleeve'),
      lp = el('canvas', null, 'lp'),
      d = Math.min(300, faces[n].width);
    lp.width = lp.height = d;
    var c = lp.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(faces[n], 0, 0, d, d);
    if (n !== YEAR) {
      // Light across the part that shows.
      var s = c.createLinearGradient(d * 0.6, d * 0.2, d, d * 0.75);
      s.addColorStop(0, 'rgba(255,235,225,0)');
      s.addColorStop(0.5, 'rgba(255,235,225,.24)');
      s.addColorStop(1, 'rgba(255,235,225,0)');
      c.globalCompositeOperation = 'source-atop';
      c.beginPath();
      c.arc(d / 2, d / 2, d * 0.48, 0, 7);
      c.arc(d / 2, d / 2, d * 0.165, 7, 0, true);
      c.fillStyle = s;
      c.fill('evenodd');
    }
    sl.replaceChildren(lp, cover(n));
  }
  function crate() {
    var list = [{ song: 'The year', artist: 'A note for every week' }].concat(songs());
    $('crate').replaceChildren.apply(
      $('crate'),
      list.map(function (s, i) {
        var li = el('li'),
          b = el('button'),
          n = i - 1;
        b.type = 'button';
        var spot = el('span', null, 'spot');
        spot.append(el('span', null, 'sleeve'));
        b.append(spot, el('b', s.song), el('small', s.artist));
        li.append(b);
        var down = null,
          held = null,
          at0 = null;
        b.addEventListener('pointerdown', function (ev) {
          if (ev.pointerType === 'mouse' && ev.button === 0 && want !== n) {
            down = [ev.clientX, ev.clientY];
            b.setPointerCapture(ev.pointerId);
          }
        });
        b.addEventListener('pointermove', function (ev) {
          if (!down) return;
          if (!held && Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 7) {
            held = copy(n);
            document.body.append(held);
            li.classList.add('out');
          }
          if (held) {
            var w = 200,
              b0 = cv.getBoundingClientRect();
            at0 = { x: ev.clientX - w / 2, y: ev.clientY - w / 2, w: w };
            put(held, at0);
            hot = deck.pick(ev.clientX - b0.left, ev.clientY - b0.top).r < 1.15;
            draw();
          }
        });
        function drop() {
          if (held) {
            b.dropped = true;
            setTimeout(function () {
              b.dropped = false;
            }, 0);
            var c = held;
            held = null;
            if (hot) {
              hot = false;
              play(n, c, at0);
            } else
              c.animate([{ opacity: 1 }, { opacity: 0 }], 200).finished.then(function () {
                c.remove();
                slots();
              });
            draw();
          }
          down = null;
        }
        b.addEventListener('pointerup', drop);
        b.addEventListener('pointercancel', function () {
          hot = false;
          drop();
        });
        b.addEventListener('click', function () {
          if (!b.dropped) play(n);
        });
        return li;
      })
    );
  }
  // The faces are pressed one at a time, so six of them never hold up the page.
  var pressing = 0,
    pressed = Promise.resolve();
  function repress() {
    if (!S) return;
    var id = ++pressing;
    faces = {};
    inked = null;
    slots();
    draw();
    pressed = new Promise(function (done) {
      (function one(n) {
        if (id !== pressing) return done();
        pic(n);
        fill(n, cell(n));
        if (n < 4) setTimeout(one, 30, n + 1);
        else done();
      })(YEAR);
    });
  }
  // The genres as a graphic equalizer: a light for every percent of the year's minutes.
  function bands(list) {
    var dl = $('genres');
    if (!dl.firstChild)
      list.forEach(function () {
        var d = el('div'),
          dd = el('dd');
        dd.append(el('b'), el('i'));
        d.append(el('dt'), dd);
        dl.append(d);
      });
    list.forEach(function (g, i) {
      var d = dl.children[i],
        dd = d.lastChild;
      d.firstChild.textContent = g.genre.replace('-', '\u2011');
      dd.firstChild.textContent = g.share + '%';
      dd.lastChild.style.setProperty('--of', Math.min(1, g.share / 40));
      dd.lastChild.style.setProperty('--wait', i * 50 + 'ms');
    });
  }

  function show(y) {
    year = y;
    var d = D.years[y],
      by = function (o) {
        return o.song + ', ' + o.artist;
      };
    $('years').value = y;
    $('sample').hidden = !D.sample;
    $('sample').textContent = 'Sample data.';
    reels([
      ['minutes', d.minutes],
      ['songs', d.songs],
      ['artists', d.artists]
    ]);
    $('artists').replaceChildren.apply(
      $('artists'),
      d.topArtists.slice(0, 5).map(function (a) {
        var made =
            a.songs ||
            d.topSongs
              .filter(function (s) {
                return s.artist === a.artist;
              })
              .map(function (s) {
                return s.song;
              }),
          li = el('li'),
          bar = el('i');
        bar.style.setProperty('--of', Math.min(1, a.minutes / 2600));
        li.append(el('b', a.artist), el('small', made.join(' / ')), bar, el('em', plural(a.minutes, 'minute')));
        return li;
      })
    );
    bands(d.genres);
    $('through').textContent = 'Through ' + fmtDate(d.through) + ', ' + y;
    crate();
    engrave();
    repress();
    words();
    $('system').classList.add('lit');
  }
  function size() {
    var w = cv.clientWidth;
    if (!w) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.round(w * dpr),
      ch = Math.round(cv.clientHeight * dpr);
    if (cw === cv.width && ch === cv.height && S) return;
    var was = S;
    cv.width = cw;
    cv.height = ch;
    S = Math.min(560, Math.max(280, cw / 2.5));
    if (Math.abs(S - was) > 40) repress();
    else draw();
  }

  /* Input ------------------------------------------------------------------ */
  function hitAt(ev) {
    var b = cv.getBoundingClientRect(),
      p = near ? {} : deck.pick(ev.clientX - b.left, ev.clientY - b.top),
      r = p.r;
    cv.classList.toggle('press', !!p.button);
    return p.button || r === undefined || r > 1.02 || r < R_LABEL ? null : r;
  }
  function scrub(node, weekAt, touch) {
    var live = false;
    node.addEventListener('pointerdown', function (ev) {
      var w = weekAt(ev);
      if (w === null || (ev.pointerType === 'touch' && !touch)) return;
      live = true;
      node.setPointerCapture(ev.pointerId);
      if (go) pause();
      goWeek(w, true);
    });
    node.addEventListener('pointermove', function (ev) {
      var w = weekAt(ev);
      if (node === cv) cv.style.cursor = w === null ? 'default' : 'pointer';
      if (live && w !== null) goWeek(w, true);
    });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      node.addEventListener(n, function () {
        live = false;
      });
    });
  }
  scrub(cv, function (ev) {
    var r = hitAt(ev);
    return r === null || want !== YEAR ? null : (R_OUT - r) / STEP;
  });
  scrub(
    $('stave'),
    function (ev) {
      return (ev.clientX - $('stave').getBoundingClientRect().left - x0) / step - 0.5;
    },
    true
  );
  function toggle() {
    if (go) pause();
    else play(want);
  }
  cv.addEventListener('click', function (ev) {
    var r = hitAt(ev);
    if (cv.classList.contains('press')) {
      toggle();
      return;
    }
    if (r === null) return;
    if (want === YEAR) goWeek((R_OUT - r) / STEP, true);
    else if (state === 'playing' || state === 'paused') {
      var k = Math.min(0.99, Math.max(0, (R_OUT - r) / (R_OUT - R_IN)));
      if (!songs()[on].spotify || (!fresh && sp.seek(k))) {
        pos = k;
        loop();
      }
    }
  });
  ['pointerover', 'focusin'].forEach(function (n) {
    $('crate').addEventListener(n, function (ev) {
      var b = ev.target.closest('li');
      if (b && b !== $('crate').firstChild && sp && songs()[0].spotify) sp.warm();
    });
  });
  $('week').addEventListener('input', function () {
    if (go) pause();
    goWeek(+this.value, true);
  });
  $('play').addEventListener('click', toggle);

  // The tuning knob. Turn it, drag along the dial, or use the arrow keys.
  (function () {
    for (var i = 0; i <= 30; i++) {
      var a = ((i * 10 - 150) * Math.PI) / 180,
        r1 = i % 5 ? 53 : 51;
      $('ticks').append(
        svg('path', {
          d:
            'M' +
            (60 + Math.sin(a) * r1).toFixed(1) +
            ' ' +
            (60 - Math.cos(a) * r1).toFixed(1) +
            'L' +
            (60 + Math.sin(a) * 58).toFixed(1) +
            ' ' +
            (60 - Math.cos(a) * 58).toFixed(1)
        })
      );
    }
    var k = $('tuning'),
      last = null,
      turned = 0;
    function angle(ev) {
      var b = $('knob').getBoundingClientRect();
      return Math.atan2(ev.clientY - b.top - b.height / 2, ev.clientX - b.left - b.width / 2);
    }
    k.addEventListener('pointerdown', function (ev) {
      last = angle(ev);
      turned = week;
      k.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    k.addEventListener('pointermove', function (ev) {
      if (last === null) return;
      var a = angle(ev),
        d = a - last;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      last = a;
      turned = Math.max(0, Math.min(WEEKS - 1, turned + (d / ((Math.PI * 5) / 3)) * (WEEKS - 1)));
      if (Math.round(turned) !== week || want !== YEAR) goWeek(turned, true);
    });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      k.addEventListener(n, function () {
        last = null;
      });
    });
  })();

  // Scrolled past the receiver, a small way to stop or restart what's playing.
  var away = false,
    played = false;
  function mini() {
    played = played || go;
    $('mini').hidden = !(played && away);
    $('mini-song').textContent = $('song').textContent;
    $('mini-icon').setAttribute('d', $('play-icon').getAttribute('d'));
    $('mini-play').setAttribute('aria-label', $('play').getAttribute('aria-label'));
  }
  if (window.IntersectionObserver)
    new IntersectionObserver(function (e) {
      away = !e[e.length - 1].isIntersecting;
      mini();
    }).observe($('play'));
  $('mini-play').addEventListener('click', toggle);

  yearKeys.forEach(function (y) {
    $('years').append(el('option', y));
  });
  $('years').addEventListener('change', function () {
    var y = this.value;
    if (y === (turnTo || year)) return;
    if (go) pause();
    turnTo = y;
    want = YEAR;
    week = 0;
    pos = 0;
    fresh = true;
    to('changing');
    $('system').classList.remove('lit');
    swap();
    $('live').textContent = y + ', ' + num(D.years[y].minutes) + ' minutes';
  });

  show(year);
  // Arriving: you come down from overhead to standing height as the lamps come on.
  if (!still.matches && !document.hidden && !flat)
    (function () {
      var t0 = performance.now();
      settle_ = 0.62;
      (function step(now) {
        var k = Math.min(1, Math.max(0, (now - t0) / 1500));
        settle_ = 0.62 * Math.pow(1 - k, 3);
        if (!near) draw();
        if (k < 1) requestAnimationFrame(step);
        else settle_ = 0;
      })(t0);
    })();
  new ResizeObserver(function () {
    var first = !S;
    size();
    if (first && S) {
      to('changing');
      settle(++job);
    }
  }).observe(cv);
  new ResizeObserver(function () {
    engrave();
    words();
  }).observe($('stave'));
  document.addEventListener('themechange', function () {
    if (near) drawNear(performance.now());
    else draw();
  });
  if (document.fonts)
    Promise.all([
      document.fonts.load('600 20px Fraunces'),
      document.fonts.load('20px "Noto Music"', '\uD834\uDD1E')
    ]).then(repress, repress);
})();
