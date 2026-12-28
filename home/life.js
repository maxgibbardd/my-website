/*
 * life.js: what lives in and around the homepage tree. grove.js draws the
 * tree; this draws, on the same canvas, the things you notice after a moment:
 *
 *   - Leaves hang from each section's twigs, tinted by section (Travel ochre,
 *     Training apricot, Projects green, Kitchen paprika, Library plum), so the
 *     crown quietly shows where each part is. They sway, shiver when their
 *     section is touched, and bud in one section at a time on load.
 *   - Now and then a leaf lets go, rocks down through the air, and lands on
 *     the ground or in the pond, where it floats for a while. A new leaf buds
 *     where it was.
 *   - When the page opens, five birds fly in and land across the crown, one on
 *     each section, and each landing lights that section and its name (H13).
 *   - A small pond by the roots, reeds at its edge, a few tufts of grass.
 *   - An owl on a low branch that watches the cursor and blinks; a woodpecker
 *     on the trunk that pecks in short bursts; a squirrel that sometimes runs
 *     in and up the trunk (or back down and away); and the Library's bird,
 *     which drops in on a twig once in a while and leaves again.
 *
 * None of it takes clicks or covers the labels. With prefers-reduced-motion
 * the leaves hang still, nothing falls, the owl and woodpecker sit still and
 * the visitors stay away.
 *
 * Colors: --leaf-<section>, --pond-top, --pond-deep, --pond-line, --reed,
 * --stone from home.css. Animals keep their own natural colors.
 *
 * Interface used by grove.js: reset(), colors(), update(view), under(ctx,
 * view), over(ctx, view), busy().
 */
(function (global) {
  'use strict';

  var NAMES = ['travel', 'training', 'projects', 'kitchen', 'library'];
  var PER_SECTION = [24, 21, 30, 24, 22]; // twigs carrying leaves, per section (H2 v2)
  // Each piece can be switched off on its own, here or with ?off=owl,squirrel
  // in the URL to see the page without them. Keys match EXPERIMENTS.md (H2 to H8).
  var FEATURES = {
    leaves: true,      // H2 section-colored leaves
    falling: true,     // H3 leaves that fall, land, float (needs leaves)
    pond: true,        // H4 pond with reeds and stones
    grass: true,       // H4 grass tufts on the ground
    owl: true,         // H5
    woodpecker: true,  // H6
    squirrel: true,    // H7
    bird: true,        // H8 the Library's bird visiting
    arrival: true      // H13 the birds that fly in and land when the page opens
  };
  ((/[?&]off=([\w,]+)/.exec(global.location.search) || [])[1] || '').split(',').forEach(function (k) {
    if (k in FEATURES) FEATURES[k] = false;
  });
  if (!FEATURES.leaves) FEATURES.falling = false;
  // For checking: ?visit=squirrel|bird|fall makes that happen right away and often.
  var FORCE = (/[?&]visit=(\w+)/.exec(global.location.search) || [])[1] || '';

  function hash(a, b) {
    var x = Math.sin(a * 127.1 + b * 311.7 + 9.13) * 43758.5453;
    return x - Math.floor(x);
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function ease(k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }

  function hex(v, fb) {
    v = String(v || '').trim().replace('#', '');
    if (v.length === 3) v = v.replace(/./g, '$&$&');
    var n = parseInt(v, 16);
    if (v.length !== 6 || isNaN(n)) return hex(fb, '#888888');
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function cssHex(name, fb) {
    return hex(getComputedStyle(document.documentElement).getPropertyValue(name), fb);
  }
  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')';
  }
  function lighten(c, k) {
    return [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
  }

  /* Animal drawings, as path data in their own small coordinate boxes. ---- */

  var P = typeof Path2D !== 'undefined' ? function (d) { return new Path2D(d); } : null;

  // Owl, facing us, feet at (0, 0) on the branch, about 35 units tall.
  var OWL = P && {
    tail: P('M -3 -2 L 0 5.5 L 3 -2 Z'),
    body: P('M 0 -22 C 7 -22 9.6 -14 9 -8.5 C 8.4 -2.6 4.8 0.2 0 0.2 C -4.8 0.2 -8.4 -2.6 -9 -8.5 C -9.6 -14 -7 -22 0 -22 Z'),
    belly: P('M 0 -17.5 C 4.6 -17.5 6.4 -11.5 6 -7.5 C 5.6 -3 3.4 -0.6 0 -0.6 C -3.4 -0.6 -5.6 -3 -6 -7.5 C -6.4 -11.5 -4.6 -17.5 0 -17.5 Z'),
    marks: P('M -3.4 -12.6 L -2.4 -11.4 L -1.4 -12.6 M 1.4 -12.6 L 2.4 -11.4 L 3.4 -12.6 M -1 -9 L 0 -7.8 L 1 -9 M -3.4 -6 L -2.4 -4.8 L -1.4 -6 M 1.4 -6 L 2.4 -4.8 L 3.4 -6'),
    wingL: P('M -8.4 -16.5 C -11.4 -11 -10.2 -4 -6.2 -0.8 C -7.6 -6 -7.8 -11.6 -8.4 -16.5 Z'),
    wingR: P('M 8.4 -16.5 C 11.4 -11 10.2 -4 6.2 -0.8 C 7.6 -6 7.8 -11.6 8.4 -16.5 Z'),
    head: P('M 0 -32 C 5.4 -32 8 -28.6 8 -25 C 8 -20.8 4.6 -18.4 0 -18.4 C -4.6 -18.4 -8 -20.8 -8 -25 C -8 -28.6 -5.4 -32 0 -32 Z'),
    tufts: P('M -6.6 -29.4 L -7.6 -35 L -3.4 -31 Z M 6.6 -29.4 L 7.6 -35 L 3.4 -31 Z'),
    feet: P('M -3.6 -0.6 L -3.6 1.2 M -2.4 -0.6 L -2.2 1.4 M 2.4 -0.6 L 2.2 1.4 M 3.6 -0.6 L 3.6 1.2')
  };

  // Downy woodpecker clinging to the trunk: feet at (0, 0) on the bark, the
  // trunk to its left (-x), head up (-y). About 22 units tall.
  var PECKER = P && {
    tail: P('M 1.2 1 L 0.4 9.5 L 2 9.2 L 3.6 1.4 Z'),
    body: P('M 2.2 -10 C 5.8 -10.4 7.6 -6.6 7.2 -2.8 C 6.8 0.8 4.4 2.4 2 1.8 C 0.6 1.4 0.2 -2 0.4 -5 C 0.6 -7.8 1 -9.8 2.2 -10 Z'),
    belly: P('M 1.4 -9 C 2.6 -8.4 2.8 -3 2.4 1.2 C 1.2 1.4 0.6 0.2 0.5 -3 C 0.5 -6 0.8 -8.4 1.4 -9 Z'),
    back: P('M 4.6 -8.8 C 5.6 -7 5.6 -4 5 -1.4 L 4.2 -1.4 C 4.6 -4 4.6 -7 4 -8.6 Z'),
    head: P('M 3.4 -15.6 C 5.6 -15.6 6.6 -13.8 6.4 -12 C 6.2 -10.2 4.8 -9.4 3.2 -9.4 C 1.6 -9.4 0.6 -10.8 0.8 -12.6 C 1 -14.4 2 -15.6 3.4 -15.6 Z'),
    cheek: P('M 1.2 -12 C 2.6 -11.4 4.4 -11.4 5.8 -12.4 C 5.4 -10.6 3.4 -10 1.6 -10.6 Z'),
    brow: P('M 1.8 -13.6 C 3 -14.2 4.6 -14.2 5.8 -13.4 L 5.6 -12.9 C 4.4 -13.5 3 -13.5 1.9 -13.1 Z'),
    cap: P('M 5.4 -14.6 C 6.4 -13.8 6.6 -12.8 6.3 -12.2 L 5.2 -12.8 Z'),
    beak: P('M 1.1 -12.9 L -2.4 -12.5 L 1.1 -11.8 Z'),
    feet: P('M 1.4 -0.6 L -0.6 -0.2 M 1.4 0.6 L -0.6 1')
  };

  // Squirrel side-on, facing +x, feet at (0, 0). About 22 units long with tail.
  var SQUIRREL = P && {
    tail: P('M -5 -3.4 C -13 -3 -16.4 -11 -12.6 -16.6 C -9.8 -20.8 -4.4 -19.6 -4.8 -15.8 C -5.2 -12.6 -9.4 -13.4 -9.2 -10 C -9 -7.4 -6.6 -6.2 -3.4 -5.8 Z'),
    tailEdge: P('M -12.6 -16.6 C -9.8 -20.8 -4.4 -19.6 -4.8 -15.8'),
    body: P('M -6 -4.6 C -6 -8.6 -1 -9.8 3 -8.6 C 6 -7.8 6.4 -4.4 5 -2.4 C 3.6 -0.6 -1.4 -0.2 -4 -1 C -5.4 -1.6 -6 -3 -6 -4.6 Z'),
    belly: P('M -2 -1.4 C 0.4 -2.6 3 -2.6 4.6 -3 C 4.4 -1.6 2.6 -0.6 0.4 -0.6 C -0.8 -0.6 -1.6 -0.9 -2 -1.4 Z'),
    haunch: P('M -6 -3.6 C -6 -6.6 -2 -7.4 -1 -4.6 C -0.4 -2.6 -1.6 -0.8 -3.6 -0.8 C -5 -0.8 -6 -2 -6 -3.6 Z'),
    head: P('M 4.4 -10.4 C 7 -11.2 9.6 -9.6 10.6 -7.6 C 10.8 -6.6 10 -6 8.8 -5.8 C 7 -5.4 4.8 -5.6 4 -7 C 3.4 -8.2 3.6 -9.8 4.4 -10.4 Z'),
    ear: P('M 5 -10.2 L 5.4 -12.8 L 6.8 -10.6 Z'),
    legF: P('M 4 -3 L 5.2 0 M 2.6 -3 L 3.2 0'),
    legB: P('M -3 -1.4 L -1.4 0 L 0.4 0')
  };

  // The Library's bird (library/critters.js), same drawing: 40 x 31 box, feet at (20, 30).
  var BIRD = P && {
    tail: P('M10.5 16.5 L1 12.4 L1.6 15 L0.6 17.8 L10.2 20.2 Z'),
    legs: P('M17.4 23.5 L16.6 30 M15 30 L18.4 30 M21 23.6 L21 30 M19.6 30 L22.8 30'),
    belly: P('M11.5 19.5 Q19 27.5 27.8 18.6 Q26 24.2 19.4 24.6 Q14 24.6 11.5 19.5 Z'),
    cap: P('M22.2 10.4 Q24 5.6 28.6 6.1 Q31.8 6.7 32.6 9.6 Q28 8.4 22.2 10.4 Z'),
    throat: P('M24.6 14.4 Q28.4 17.4 32.2 13.4 Q31.6 16.8 27.6 17.2 Q25.4 16.8 24.6 14.4 Z'),
    beak: P('M32.4 10.9 L36.6 12.2 L32.5 13.5 Z'),
    wing: P('M13 13.6 Q21 11.4 26.2 15.2 Q22.8 21.6 12.2 21.4 Q10.6 17.6 13 13.6 Z'),
    bars: P('M15.6 15.2 Q20 14 23.6 16 M14.6 17.8 Q19.4 17 22.8 18.6')
  };

  function Life() {
    var leaves = [], fallers = [], ripples = [];
    var pond = null, tufts = [], reeds = [], stones = [];
    var col = {};
    var need = true;
    var last = 0, born = 0;
    var nextFall = 0;
    var hoverWas = -1, shiver = [0, 0, 0, 0, 0];
    var K = 1, L = 10;
    var owl = null, pecker = null, squirrel = null, bird = null;
    var flock = null; // the arrival's birds; made once per visit, kept through resizes
    var reduced = false;

    function readColors() {
      col.leaf = NAMES.map(function (n) { return cssHex('--leaf-' + n, '#9cc27a'); });
      col.pondTop = cssHex('--pond-top', '#22302f');
      col.pondDeep = cssHex('--pond-deep', '#121b1b');
      col.pondLine = cssHex('--pond-line', '#5d7b76');
      col.reed = cssHex('--reed', '#7d7a52');
      col.stone = cssHex('--stone', '#4a3d31');
      col.grass = cssHex('--tree-rest', '#d6c8b1');
      col.ground = cssHex('--ground', '#1b140f');
    }
    readColors();

    function seg(v, g, d, i) {
      var b = v.buckets[g] && v.buckets[g][d];
      if (!b || i >= b.n) return null;
      var o = i * 4, xy = b.xy;
      return [xy[o], xy[o + 1], xy[o + 2], xy[o + 3], b.len];
    }

    function startDepth(v, g) {
      for (var d = 0; d < v.buckets[g].length; d++) if (v.buckets[g][d].n) return d;
      return 1;
    }

    /* Place everything once the tree knows its size. -------------------- */
    function anchor(v) {
      need = false;
      reduced = v.reduced;
      K = clamp(v.scale / 1.6, 0.72, 1.6);
      L = clamp(v.scale * 7.4, 10, 21);       // leaf length (H2 v2: was scale * 6, 8 to 17)
      var twig = clamp(v.scale * 6, 8, 17);  // sets which generation of twig carries them
      leaves = []; fallers = []; ripples = [];

      for (var g = 0; g < v.SECTIONS && FEATURES.leaves; g++) {
        var s = startDepth(v, g), d = s + 3;
        while (d < 12 && v.buckets[g][d + 1].n && v.buckets[g][d].len > twig * 2.2) d++;
        var n = v.buckets[g][d].n, want = Math.min(PER_SECTION[g], n);
        for (var j = 0; j < want; j++) {
          var i = Math.min(n - 1, Math.floor((j + 0.15 + hash(g, j) * 0.7) * n / want));
          // One or two leaves per twig, hanging at different angles.
          var two = hash(j, g + 21) < 0.55;
          for (var m = 0; m < (two ? 2 : 1); m++) leaves.push({
            g: g, d: d, i: i,
            size: (0.82 + hash(j, g + 7) * 0.4) * (m ? 0.82 : 1),
            aspect: [0.42, 0.5, 0.36, 0.58, 0.3][g] * (0.9 + hash(j + 3, g) * 0.2),
            hang: (hash(g + 11, j) - 0.5) * 1.1 + (m ? (hash(j, g + 5) < 0.5 ? -0.9 : 0.9) : 0),
            phase: hash(j, g * 3 + 1) * 6.283,
            grow: reduced ? 1 : 0,
            budAt: reduced ? 0 : 0.35 + g * 0.18 + hash(j, g + 2) * 0.5,
            gone: false, regrowAt: 0
          });
        }
      }

      // The pond sits on the ground beside the roots, on whichever side has room.
      var rb = v.box[v.ROOTS_G], W = v.W, oy = v.oy;
      var pw = clamp(W * 0.16, 130, 260), cx = rb[2] + 34 + pw / 2;
      cx = Math.max(cx, v.ox + W * 0.17 + pw / 2 * 0.2);
      if (cx + pw / 2 > W - 20) {
        cx = rb[0] - 34 - pw / 2;
        if (cx - pw / 2 < 20) cx = null;
      }
      pond = !FEATURES.pond || cx === null || !isFinite(cx) ? null : { cx: cx, w: pw, depth: pw * 0.16, side: cx > v.ox ? 1 : -1 };

      // Reeds at the pond's outer edge and one at the inner, grass along the ground, two stones.
      reeds = []; tufts = []; stones = [];
      if (pond) {
        var outer = pond.cx + pond.side * pond.w * 0.47, inner = pond.cx - pond.side * pond.w * 0.47;
        [[outer, 0], [outer + pond.side * 6 * K, 1], [outer - pond.side * 5 * K, 2], [outer + pond.side * 12 * K, 3], [inner, 4]].forEach(function (r) {
          reeds.push({ x: r[0], h: (30 + hash(r[1], 5) * 22) * K, lean: (hash(r[1], 9) - 0.3) * 0.25 * pond.side, head: r[1] % 2 === 0, phase: r[1] * 1.7 });
        });
        stones.push({ x: inner - pond.side * 9 * K, r: 5.5 * K }, { x: inner - pond.side * 19 * K, r: 3.6 * K });
      }
      [0.12, 0.3, 0.86].forEach(function (f, k) {
        if (!FEATURES.grass) return;
        var x = W * f;
        if (pond && Math.abs(x - pond.cx) < pond.w * 0.75) return;
        if (Math.abs(x - v.ox) < 30) return;
        tufts.push({ x: x, n: 5 + k, h: (7 + k * 2) * K, phase: k * 2.1 });
      });

      owl = FEATURES.owl ? placeOwl(v) : null;
      pecker = !FEATURES.woodpecker ? null : { at: 0.5, side: 1, peckUntil: 0, nextPeck: born + rand(4, 9), hop: 0, hopFrom: 0.5, hopTo: 0.5, hopT: 1 };
      // With the arrival on, the squirrel comes in with the birds and the
      // visiting bird waits until they've gone. A resize (or the fonts
      // arriving) re-anchors everything, so whoever is mid-visit carries on.
      if (!squirrel && FEATURES.squirrel) squirrel = { state: 'away', next: born + (FORCE === 'squirrel' ? 1.5 : FEATURES.arrival ? 0.9 : rand(14, 24)), up: true };
      if (!bird && FEATURES.bird) bird = { state: 'away', next: born + (FORCE === 'bird' ? 1 : FEATURES.arrival ? rand(34, 48) : rand(22, 34)) };
      if (FEATURES.arrival && !reduced) {
        if (!flock) flock = makeFlock();
        flock.forEach(function (b) { b.perch = perchFor(v, b.g); });
      }
      nextFall = born + (FORCE === 'fall' ? 2 : rand(4, 7));
    }

    /* The arrival (H13). One bird per section, in from the left behind the
       site's name, up over the crown, landing left to right like reading the
       menu. They sit for a while, then slip away one at a time. */
    function makeFlock() {
      var list = [];
      for (var g = 0; g < NAMES.length; g++) {
        list.push({
          g: g, state: 'in', face: 1, fly: true, wing: 0,
          t0: born + 0.15 + g * 0.17, dur: 1.45 + g * 0.24,
          y0: 0.42 + (hash(g, 61) - 0.5) * 0.16, beat: 0.9 + hash(g, 62) * 0.25,
          stay: 9 + ((g * 2) % 5) * 1.9 + rand(0, 1.2)
        });
      }
      return list;
    }

    // Where a section's bird lands: a branch end at the edge of its part of the
    // crown, close to its name but never on it.
    function perchFor(v, g) {
      var name = v.names[g], best = null, score = Infinity;
      var hi = v.buckets[g].length - 1;
      while (hi > 1 && (!v.buckets[g][hi].n || v.buckets[g][hi].len < 4.5)) hi--;
      var up = 34 * birdSize(), half = 20 * birdSize();
      for (var i = 0; i < v.buckets[g][hi].n; i++) {
        var q = seg(v, g, hi, i), x = q[2], y = q[3];
        if (x < half + 4 || x > v.W - half - 4) continue;
        var sc = 0;
        if (name) {
          sc = Math.hypot(x - (name[0] + name[2]) / 2, y - (name[1] + name[3]) / 2);
          if (x + half > name[0] && x - half < name[2] && y > name[1] && y - up < name[3]) sc += 1000;
        }
        // On top of the limb, not hanging under it.
        sc += Math.max(0, y - v.box[g][1]) * 0.6;
        if (sc < score) { score = sc; best = { d: hi, i: i }; }
      }
      return best;
    }

    function birdSize() { return Math.max(0.84, K) * 1.2; }

    function updateFlock(v, t) {
      if (!flock) return;
      for (var n = flock.length - 1; n >= 0; n--) {
        var b = flock[n];
        var q = b.perch && seg(v, b.g, b.perch.d, b.perch.i);
        // The finest twigs can be dropped on a slow device; stay where it was.
        if (q) { b.px = q[2]; b.py = q[3]; }
        if (b.px == null) { flock.splice(n, 1); continue; }
        var k = (t - b.t0) / b.dur, was = b.x, wasY = b.y;
        if (b.state === 'in') {
          if (k < 0) { b.x = null; continue; }
          // Quick in, slowing to land.
          var e = 1 - Math.pow(1 - clamp(k, 0, 1), 1.7), m = 1 - e;
          var sx = -30 * K, sy = v.H * b.y0;
          var ax = lerp(sx, b.px, 0.4), ay = Math.min(sy, b.py) - 40 * K;
          var cx = b.px - 90 * K, cy = b.py - 95 * K;
          b.x = m * m * m * sx + 3 * m * m * e * ax + 3 * m * e * e * cx + e * e * e * b.px;
          b.y = m * m * m * sy + 3 * m * m * e * ay + 3 * m * e * e * cy + e * e * e * b.py;
          // Bursts of wingbeats and short glides, then a flare to brake.
          var flare = ease((k - 0.8) / 0.14);
          var glide = (t * b.beat + b.g * 0.37) % 0.62 > 0.46 ? 1 : 0;
          b.wing = lerp(glide ? -0.1 : -0.55 + 0.8 * Math.sin(t * 44 * b.beat), -1.25 + 0.25 * Math.sin(t * 60), flare);
          var dx = b.x - was, dy = b.y - wasY;
          if (was != null && dx * dx + dy * dy > 0.01) b.tilt = lerp(b.tilt || 0, clamp(Math.atan2(dy, Math.abs(dx)), -0.6, 0.5) * (1 - flare) - 0.4 * flare, 0.25);
          if (k >= 1) {
            b.state = 'perch'; b.fly = false; b.landed = t; b.tilt = 0;
            b.next2 = t + rand(0.5, 1.4);
            shiver[b.g] = 1;
            v.greet(b.g);
          }
        } else if (b.state === 'perch') {
          b.x = b.px; b.y = b.py;
          if (t > b.next2) {
            var r = Math.random();
            if (r < 0.4) b.face = -b.face;
            else if (r < 0.75) b.flick = t;
            else b.blink = t;
            b.next2 = t + rand(0.6, 2.6);
          }
          if (t - b.landed > b.stay) {
            b.state = 'out'; b.t0 = t; b.dur = rand(1.3, 1.8); b.fly = true;
            b.fx = b.x; b.fy = b.y;
            b.face = b.fx < v.W / 2 ? -1 : 1;
          }
        } else {
          var u = clamp(k, 0, 1), away = u * u;
          b.x = lerp(b.fx, b.face > 0 ? v.W + 50 : -50, away);
          b.y = lerp(b.fy, v.H * 0.12, away) - Math.sin(u * Math.PI) * 24 * K;
          b.wing = -0.55 + 0.8 * Math.sin(t * 46);
          b.tilt = -0.25;
          if (k >= 1) flock.splice(n, 1);
        }
      }
    }

    // The owl wants a fairly level branch low in an outer section, long enough to sit on.
    function placeOwl(v) {
      var best = null, score = Infinity;
      [0, 3].forEach(function (g) {
        var s = startDepth(v, g);
        for (var d = s + 1; d <= s + 2; d++) {
          var b = v.buckets[g][d];
          for (var i = 0; i < b.n; i++) {
            var q = seg(v, g, d, i);
            var dx = q[2] - q[0], dy = q[3] - q[1];
            var tilt = Math.abs(Math.atan2(dy, Math.abs(dx)));
            if (Math.hypot(dx, dy) < 26 * K) continue;
            var sc = tilt * 3 + (q[1] < v.H * 0.3 ? 2 : 0) + (g === 3 ? 0.15 : 0);
            if (sc < score) { score = sc; best = { g: g, d: d, i: i }; }
          }
        }
      });
      if (!best) return null;
      best.u = 0.55; best.blinkAt = 0; best.look = 0; best.tilt = 0; best.nextTilt = 3;
      return best;
    }

    /* Per-frame update. ------------------------------------------------- */
    function update(v) {
      var t = v.t;
      if (!born) born = t;
      if (need && v.W > 0) { born = born || t; anchor(v); }
      var dt = clamp(t - last, 0, 0.05);
      last = t;

      // A section that's just been touched gives its leaves a shiver.
      if (v.hover !== hoverWas) {
        if (v.hover >= 0 && v.hover < v.SECTIONS) shiver[v.hover] = 1;
        hoverWas = v.hover;
      }
      for (var s = 0; s < shiver.length; s++) shiver[s] *= Math.pow(0.12, dt);

      if (reduced) return;

      leaves.forEach(function (lf) {
        if (!lf.gone && lf.grow < 1 && t - born > lf.budAt) lf.grow = Math.min(1, lf.grow + dt / 0.9);
        if (lf.gone && t > lf.regrowAt) { lf.gone = false; lf.grow = 0; lf.budAt = 0; }
      });

      // Now and then a leaf lets go.
      var hidden = document.hidden;
      if (FEATURES.falling && !hidden && t > nextFall && fallers.length < 4) {
        var pool = leaves.filter(function (lf) { return !lf.gone && lf.grow >= 1 && lf.g !== v.hover; });
        if (pool.length) {
          var lf = pool[Math.floor(Math.random() * pool.length)];
          var q = seg(v, lf.g, lf.d, lf.i);
          if (q) {
            lf.gone = true; lf.regrowAt = t + rand(16, 28);
            var th = leafAngle(lf, t);
            fallers.push({
              x: q[2], y: q[3], x0: q[2], th0: th, th: th, g: lf.g, size: lf.size, aspect: lf.aspect,
              age: 0, state: 'fall', w: rand(1.3, 1.9), ph: rand(0, 6.28),
              amp: rand(12, 24) * K, drift: (pond ? pond.side * rand(3, 16) : rand(-10, 10)) * K, vy: rand(20, 30) * K, a: 1
            });
          }
        }
        nextFall = t + (FORCE === 'fall' ? rand(1, 2) : rand(5, 11));
      }

      for (var f = fallers.length - 1; f >= 0; f--) {
        var p = fallers[f];
        p.age += dt;
        if (p.state === 'fall') {
          var sw = Math.cos(p.w * p.age + p.ph);
          p.y += p.vy * (0.65 + 0.55 * Math.abs(sw)) * dt;
          p.x = p.x0 + p.drift * p.age + p.amp * Math.sin(p.w * p.age + p.ph) * ease(p.age / 1.2);
          var rock = Math.PI / 2 + 0.85 * sw;
          p.th = lerp(p.th0, rock, ease(p.age / 0.8));
          var gy = v.oy - 1;
          if (p.y >= gy) {
            p.y = gy;
            var inPond = pond && Math.abs(p.x - pond.cx) < pond.w * 0.44;
            p.state = inPond ? 'float' : 'rest';
            p.age = 0;
            p.th0 = p.th;
            p.rest = p.th > Math.PI / 2 ? Math.PI / 2 + 0.12 : Math.PI / 2 - 0.12;
            if (inPond) {
              p.y = v.oy + 1.5;
              p.vx = (pond.cx - p.x) * 0.02 + rand(-3, 3);
              ripples.push({ x: p.x, age: 0 });
            }
          }
          if (p.x < -40 || p.x > v.W + 40) fallers.splice(f, 1);
        } else {
          p.th = lerp(p.th0, p.rest, ease(p.age / 0.35));
          if (p.state === 'float') {
            p.x += p.vx * dt;
            p.vx *= Math.pow(0.6, dt);
            var lim = pond.w * 0.42;
            p.x = clamp(p.x, pond.cx - lim, pond.cx + lim);
            p.y = v.oy + 1.5 + Math.sin(t * 2.1 + p.ph) * 0.5;
            p.a = 1 - ease((p.age - 7) / 3);
          } else {
            p.a = 1 - ease((p.age - 5) / 4);
          }
          if (p.a <= 0) fallers.splice(f, 1);
        }
      }
      for (var r = ripples.length - 1; r >= 0; r--) {
        ripples[r].age += dt;
        if (ripples[r].age > 2.2) ripples.splice(r, 1);
      }

      updateFlock(v, t);
      updateOwl(v, t);
      updatePecker(v, t, dt);
      updateSquirrel(v, t, dt);
      updateBird(v, t, dt);
    }

    function leafAngle(lf, t) {
      if (reduced) return lf.hang * 0.6;
      var gust = 0.75 + 0.25 * Math.sin(t * 0.23 + 1.1);
      var sh = shiver[lf.g];
      return lf.hang * 0.6 +
        (0.16 + 0.1 * gust) * Math.sin(t * 1.6 + lf.phase) +
        0.05 * Math.sin(t * 3.7 + lf.phase * 2) +
        sh * 0.45 * Math.sin(t * 17 + lf.phase);
    }

    /* Owl: blinks, watches the cursor, tilts its head now and then. */
    function updateOwl(v, t) {
      if (!owl) return;
      var q = seg(v, owl.g, owl.d, owl.i);
      if (!q) return;
      var x = lerp(q[0], q[2], owl.u);
      var target = 0;
      if (v.ptr.inside && v.ptr.type === 'mouse') target = clamp((v.ptr.x - x) / 260, -1, 1);
      // It watches the birds come in.
      var lead = flock && flock.filter(function (b) { return b.state === 'in' && b.x != null; })[0];
      if (lead) target = clamp((lead.x - x) / 200, -1, 1);
      owl.look += (target - owl.look) * 0.06;
      if (t > owl.blinkAt + 0.16 && Math.random() < 0.004) owl.blinkAt = t;
      if (t > owl.nextTilt) {
        owl.tiltTo = Math.random() < 0.5 ? 0 : rand(-0.22, 0.22);
        owl.nextTilt = t + rand(3, 8);
      }
      owl.tilt += ((owl.tiltTo || 0) - owl.tilt) * 0.08;
    }

    /* Woodpecker: short bursts of pecking, and the odd hitch up or down the bark. */
    function updatePecker(v, t, dt) {
      var p = pecker;
      if (!p) return;
      if (t > p.nextPeck) {
        p.peckFrom = t;
        p.peckUntil = t + Math.floor(rand(4, 8)) * 0.095;
        p.nextPeck = t + rand(6, 14);
        if (Math.random() < 0.35) { p.hopFrom = p.at; p.hopTo = clamp(p.at + rand(-0.08, 0.08), 0.36, 0.62); p.hopT = 0; }
      }
      if (p.hopT < 1) {
        p.hopT = Math.min(1, p.hopT + dt / 0.18);
        p.at = lerp(p.hopFrom, p.hopTo, ease(p.hopT));
      }
    }

    /* Squirrel: in from the side, a pause, up the trunk into the crown; next
       time back down and away. Always on the side away from the pond. */
    function trunk(v) {
      var q = seg(v, v.TRUNK_G, 0, 0);
      if (!q) return null;
      return { x1: q[0], y1: q[1], x2: q[2], y2: q[3], w: v.widthFor(q[4], v.TRUNK_G) };
    }

    function updateSquirrel(v, t, dt) {
      var s = squirrel, tr = trunk(v);
      if (!s || !tr) return;
      var side = pond ? -pond.side : -1;               // the side it runs on
      var edge = side < 0 ? -30 : v.W + 30;
      var foot = tr.x1 + side * (tr.w / 2 + 16 * K);    // where it stops on the ground
      var speed = 190 * K, climb = 120 * K;
      if (s.state === 'away') {
        if (t > s.next && !document.hidden) {
          s.state = s.up ? 'run-in' : 'appear';
          s.x = s.up ? edge : tr.x2; s.y = s.up ? v.oy : tr.y2 + 10;
          s.t0 = t; s.a = s.up ? 1 : 0;
        }
        return;
      }
      s.phase = (s.phase || 0) + dt * 13;
      var dir;
      switch (s.state) {
        case 'run-in':
          dir = foot > s.x ? 1 : -1;
          s.x += dir * speed * dt; s.face = dir; s.pose = 'run';
          if ((dir > 0 && s.x >= foot) || (dir < 0 && s.x <= foot)) { s.x = foot; s.state = 'sit'; s.t0 = t; }
          break;
        case 'sit':
          s.pose = 'sit'; s.face = -side;
          if (t - s.t0 > 1.6) { s.state = 'to-trunk'; }
          break;
        case 'to-trunk':
          var bx = tr.x1 + side * (tr.w / 2);
          s.x += (bx > s.x ? 1 : -1) * speed * 0.6 * dt; s.pose = 'run'; s.face = bx > s.x ? 1 : -1;
          if (Math.abs(s.x - bx) < 3) { s.x = bx; s.state = 'climb-up'; s.y = v.oy; }
          break;
        case 'climb-up':
          s.pose = 'climb'; s.face = -1;
          s.y -= climb * dt;
          s.x = lerp(tr.x1, tr.x2, (v.oy - s.y) / Math.max(1, v.oy - tr.y2)) + side * (tr.w / 2);
          if (s.y <= tr.y2 + 18 * K) { s.state = 'vanish'; s.t0 = t; }
          break;
        case 'vanish':
          s.pose = 'climb'; s.y -= climb * 0.5 * dt; s.a = 1 - (t - s.t0) / 0.35;
          if (s.a <= 0) done(true);
          break;
        case 'appear':
          s.pose = 'climb'; s.face = 1; s.a = Math.min(1, (t - s.t0) / 0.35);
          s.x = tr.x2 + side * (tr.w / 2);
          if (s.a >= 1) s.state = 'climb-down';
          break;
        case 'climb-down':
          s.pose = 'climb'; s.face = 1;
          s.y += climb * dt;
          s.x = lerp(tr.x1, tr.x2, (v.oy - s.y) / Math.max(1, v.oy - tr.y2)) + side * (tr.w / 2);
          if (s.y >= v.oy - 4 * K) { s.y = v.oy; s.state = 'pause'; s.t0 = t; }
          break;
        case 'pause':
          s.pose = 'sit'; s.face = side;
          if (t - s.t0 > 0.9) s.state = 'run-out';
          break;
        case 'run-out':
          dir = side; s.face = dir; s.pose = 'run';
          s.x += dir * speed * dt;
          if (s.x < -40 || s.x > v.W + 40) done(false);
          break;
      }
      function done(wentUp) {
        s.state = 'away'; s.up = !wentUp;
        s.next = t + (FORCE === 'squirrel' ? 3 : rand(28, 55));
      }
    }

    /* The Library's bird: bounds in, lands on a twig, fidgets, leaves. */
    function updateBird(v, t, dt) {
      var b = bird;
      if (!b) return;
      if (b.state === 'away') {
        if (t > b.next && !document.hidden) {
          var g = Math.floor(Math.random() * v.SECTIONS);
          if (owl && g === owl.g) g = (g + 2) % v.SECTIONS;
          var s0 = startDepth(v, g), d = s0 + 2, n = v.buckets[g][d].n;
          b.g = g; b.d = d; b.i = Math.floor(Math.random() * n);
          var q = seg(v, g, d, b.i);
          if (!q) return;
          b.from = Math.random() < 0.5 ? -1 : 1;
          b.sx = b.from < 0 ? -40 : v.W + 40; b.sy = v.H * rand(0.15, 0.4);
          b.state = 'in'; b.t0 = t; b.dur = rand(1.4, 2.0); b.face = -b.from;
        }
        return;
      }
      var q2 = seg(v, b.g, b.d, b.i);
      if (!q2) { b.state = 'away'; return; }
      var px = q2[2], py = q2[3];
      var k;
      if (b.state === 'in') {
        k = (t - b.t0) / b.dur;
        var e = 1 - Math.pow(1 - clamp(k, 0, 1), 2);
        b.x = lerp(b.sx, px, e);
        b.y = lerp(b.sy, py, e) - Math.sin(clamp(k, 0, 1) * Math.PI) * 40 * K - Math.abs(Math.sin(k * 9)) * 6 * K * (1 - k);
        b.wing = k > 0.88 ? 1 : (Math.sin(t * 60) > 0 && (k * 6 % 1) < 0.62 ? 1 : 0.15);
        b.fly = true;
        if (k >= 1) { b.state = 'perch'; b.t0 = t; b.stay = rand(6, 13); b.fly = false; b.flick = 0; b.next2 = t + rand(0.6, 2); }
      } else if (b.state === 'perch') {
        b.x = px; b.y = py;
        if (t > b.next2) {
          var r = Math.random();
          if (r < 0.45) b.face = -b.face;
          else if (r < 0.75) b.flick = t;
          else b.blink = t;
          b.next2 = t + rand(0.5, 2.4);
        }
        if (t - b.t0 > b.stay) {
          b.state = 'out'; b.t0 = t; b.dur = rand(1.1, 1.6);
          b.ex = b.face > 0 ? v.W + 50 : -50; b.ey = v.H * rand(0.05, 0.3); b.fx = px; b.fy = py;
        }
      } else if (b.state === 'out') {
        k = (t - b.t0) / b.dur;
        var e2 = clamp(k, 0, 1); e2 = e2 * e2;
        b.x = lerp(b.fx, b.ex, e2);
        b.y = lerp(b.fy, b.ey, e2) - Math.sin(clamp(k, 0, 1) * Math.PI) * 20 * K;
        b.wing = Math.sin(t * 60) > 0 && (k * 5 % 1) < 0.6 ? 1 : 0.15;
        b.fly = true;
        if (k >= 1) { b.state = 'away'; b.next = t + (FORCE === 'bird' ? 2 : rand(35, 70)); }
      }
    }

    /* Drawing ----------------------------------------------------------- */

    function under(ctx, v) {
      if (need) return;
      var oy = Math.round(v.oy) + 0.5;
      var t = reduced ? 0 : v.t;

      if (pond) {
        var x0 = pond.cx - pond.w / 2, x1 = pond.cx + pond.w / 2, dep = pond.depth;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x0, oy);
        ctx.bezierCurveTo(x0 + pond.w * 0.12, oy + dep * 1.05, x1 - pond.w * 0.16, oy + dep * 1.1, x1, oy);
        ctx.closePath();
        var gr = ctx.createLinearGradient(0, oy, 0, oy + dep);
        gr.addColorStop(0, rgba(col.pondTop, 1));
        gr.addColorStop(1, rgba(col.pondDeep, 1));
        ctx.fillStyle = gr;
        ctx.fill();
        ctx.clip();
        // A few pebbles on the bed.
        ctx.fillStyle = rgba(col.stone, 0.55);
        for (var i = 0; i < 5; i++) {
          var px = lerp(x0 + pond.w * 0.25, x1 - pond.w * 0.25, hash(i, 31));
          ctx.beginPath();
          ctx.ellipse(px, oy + dep * (0.78 + hash(i, 4) * 0.12), (2 + hash(i, 8) * 2.4) * K, (1.2 + hash(i, 9)) * K, 0, 0, 6.283);
          ctx.fill();
        }
        ctx.restore();

        // The surface: a lighter line with a couple of slow glints.
        ctx.strokeStyle = rgba(col.pondLine, 0.85);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x0 + 2, oy); ctx.lineTo(x1 - 2, oy); ctx.stroke();
        ctx.lineCap = 'round';
        for (var gl = 0; gl < 3; gl++) {
          var gx = x0 + pond.w * (0.2 + ((hash(gl, 2) + t * 0.012 * (gl + 1)) % 1) * 0.6);
          var ga = 0.35 + 0.35 * Math.sin(t * 0.9 + gl * 2);
          ctx.strokeStyle = rgba(lighten(col.pondLine, 0.5), ga);
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(gx, oy + 2.5 + gl); ctx.lineTo(gx + (6 + gl * 3) * K, oy + 2.5 + gl); ctx.stroke();
        }
        // Ripples where leaves land.
        ripples.forEach(function (r) {
          for (var ring = 0; ring < 2; ring++) {
            var age = r.age - ring * 0.35;
            if (age <= 0) continue;
            var rx = (3 + age * 22) * K, a = 0.55 * (1 - age / 1.85);
            if (a <= 0) continue;
            ctx.strokeStyle = rgba(lighten(col.pondLine, 0.35), a);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(r.x, oy + 0.5, Math.min(rx, pond.w * 0.45), rx * 0.2, 0, 0, 6.283);
            ctx.stroke();
          }
        });

        // Stones on the bank.
        stones.forEach(function (s) {
          ctx.fillStyle = rgba(col.stone, 1);
          ctx.beginPath();
          ctx.ellipse(s.x, oy - s.r * 0.45, s.r * 1.3, s.r * 0.75, 0, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
        });

        // Reeds, swaying from the base.
        reeds.forEach(function (r) {
          var bend = r.lean + (reduced ? 0 : 0.05 * Math.sin(t * 1.1 + r.phase));
          var tx = r.x + Math.sin(bend) * r.h, ty = oy - Math.cos(bend) * r.h;
          ctx.strokeStyle = rgba(col.reed, 0.9);
          ctx.lineWidth = 1.3 * K;
          ctx.beginPath(); ctx.moveTo(r.x, oy); ctx.quadraticCurveTo(r.x + Math.sin(bend) * r.h * 0.2, oy - r.h * 0.55, tx, ty); ctx.stroke();
          // A blade beside each stalk.
          ctx.lineWidth = 1 * K;
          ctx.beginPath(); ctx.moveTo(r.x + 1, oy);
          ctx.quadraticCurveTo(r.x + 5 * K, oy - r.h * 0.4, r.x + 9 * K + bend * 8, oy - r.h * 0.62); ctx.stroke();
          if (r.head) {
            ctx.fillStyle = rgba([112, 78, 52], 1);
            ctx.save(); ctx.translate(lerp(r.x, tx, 0.86), lerp(oy, ty, 0.86)); ctx.rotate(bend);
            ctx.beginPath(); ctx.ellipse(0, 0, 2 * K, 6 * K, 0, 0, 6.283); ctx.fill();
            ctx.restore();
          }
        });
      }

      // Grass along the ground.
      ctx.strokeStyle = rgba(col.grass, 0.45);
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      tufts.forEach(function (tf) {
        ctx.beginPath();
        for (var b = 0; b < tf.n; b++) {
          var off = (b - (tf.n - 1) / 2) * 2.2 * K;
          var lean = off * 0.09 + (reduced ? 0 : 0.06 * Math.sin(t * 1.3 + tf.phase + b));
          var h = tf.h * (0.6 + hash(b, tf.phase) * 0.5);
          ctx.moveTo(tf.x + off, oy);
          ctx.quadraticCurveTo(tf.x + off + lean * h * 0.3, oy - h * 0.6, tf.x + off + lean * h, oy - h);
        }
        ctx.stroke();
      });
    }

    function drawLeaf(ctx, x, y, th, len, aspect, c, a) {
      var p = len * 0.24, w = len * aspect * 0.5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(th);
      ctx.globalAlpha = a;
      ctx.strokeStyle = rgba(c, 1);
      ctx.lineWidth = Math.max(0.7, len * 0.06);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, p); ctx.stroke();
      ctx.fillStyle = rgba(c, 1);
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.bezierCurveTo(w * 1.25, p + len * 0.18, w * 0.9, p + len * 0.78, 0, p + len);
      ctx.bezierCurveTo(-w * 0.9, p + len * 0.78, -w * 1.25, p + len * 0.18, 0, p);
      ctx.fill();
      // Midrib, a shade darker.
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = Math.max(0.5, len * 0.045);
      ctx.beginPath(); ctx.moveTo(0, p + len * 0.08); ctx.lineTo(0, p + len * 0.86); ctx.stroke();
      ctx.restore();
    }

    function over(ctx, v) {
      if (need) return;
      var t = reduced ? 0 : v.t;
      var anyHover = v.hover >= 0;

      // Leaves on the tree.
      leaves.forEach(function (lf) {
        if (lf.gone || lf.grow <= 0) return;
        var q = seg(v, lf.g, lf.d, lf.i);
        if (!q) return;
        var near = Math.max(v.prox[lf.g], v.hl[lf.g]);
        var c = lighten(col.leaf[lf.g], 0.14 * near + 0.1 * v.hl[lf.g]);
        var a = v.vis[lf.g] * (0.78 + 0.22 * near);
        var g = ease(lf.grow);
        var len = L * lf.size * (0.3 + 0.7 * g) * (1 + 0.08 * v.hl[lf.g]);
        drawLeaf(ctx, q[2], q[3], leafAngle(lf, t), len, lf.aspect, c, a * g);
      });

      // Falling and fallen leaves.
      fallers.forEach(function (p) {
        drawLeaf(ctx, p.x, p.y, p.th, L * p.size, p.aspect, col.leaf[p.g], 0.92 * p.a);
      });

      ctx.globalAlpha = anyHover ? 0.55 : 1;
      drawOwl(ctx, v, t);
      drawPecker(ctx, v, t);
      drawSquirrel(ctx, v, t);
      drawBird(ctx, v, t);
      if (flock) flock.forEach(function (b) { if (b.x != null) paintBird(ctx, b, t, birdSize(), rgba(col.leaf[b.g], 1)); });
      ctx.globalAlpha = 1;
    }

    function drawOwl(ctx, v, t) {
      if (!owl || !OWL) return;
      var q = seg(v, owl.g, owl.d, owl.i);
      if (!q) return;
      var x = lerp(q[0], q[2], owl.u), y = lerp(q[1], q[3], owl.u);
      var bw = v.widthFor(q[4], owl.g);
      var s = K * 1.05;
      ctx.save();
      ctx.translate(x, y - bw * 0.42);
      ctx.scale(s, s);
      fill(ctx, OWL.tail, '#4f3f31');
      fill(ctx, OWL.body, '#6e5843');
      fill(ctx, OWL.belly, '#a8906f');
      ctx.strokeStyle = '#6e5843'; ctx.lineWidth = 0.7; ctx.stroke(OWL.marks);
      fill(ctx, OWL.wingL, '#574533');
      fill(ctx, OWL.wingR, '#574533');
      ctx.save();
      ctx.translate(0, -19);
      ctx.rotate(owl.tilt);
      ctx.translate(0, 19);
      fill(ctx, OWL.tufts, '#574533');
      fill(ctx, OWL.head, '#6e5843');
      var hx = owl.look * 1.4;
      ctx.translate(hx, 0);
      ctx.fillStyle = '#b9a07c';
      circle(ctx, -3.2, -25, 3.7); circle(ctx, 3.2, -25, 3.7);
      var blink = t - owl.blinkAt < 0.14;
      if (blink) {
        ctx.strokeStyle = '#4f3f31'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-4.8, -25); ctx.lineTo(-1.6, -25); ctx.moveTo(1.6, -25); ctx.lineTo(4.8, -25); ctx.stroke();
      } else {
        ctx.fillStyle = '#e8b64a'; circle(ctx, -3.2, -25, 2.15); circle(ctx, 3.2, -25, 2.15);
        ctx.fillStyle = '#1a120c'; circle(ctx, -3.2 + owl.look * 0.7, -25, 1.15); circle(ctx, 3.2 + owl.look * 0.7, -25, 1.15);
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; circle(ctx, -3.6 + owl.look * 0.7, -25.5, 0.35); circle(ctx, 2.8 + owl.look * 0.7, -25.5, 0.35);
      }
      ctx.fillStyle = '#c9a04a';
      ctx.beginPath(); ctx.moveTo(-0.9, -23.2); ctx.lineTo(0.9, -23.2); ctx.lineTo(0, -20.8); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#c9a04a'; ctx.lineWidth = 0.8; ctx.lineCap = 'round'; ctx.stroke(OWL.feet);
      ctx.restore();
    }

    function drawPecker(ctx, v, t) {
      if (!pecker || !PECKER) return;
      var tr = trunk(v);
      if (!tr) return;
      var p = pecker;
      var x = lerp(tr.x1, tr.x2, p.at) + tr.w / 2 * p.side, y = lerp(tr.y1, tr.y2, p.at);
      var ang = Math.atan2(tr.x2 - tr.x1, tr.y1 - tr.y2);
      var peck = 0;
      if (t < p.peckUntil) peck = Math.max(0, Math.sin((t - p.peckFrom) / 0.095 * Math.PI * 2));
      var s = K * 1.35;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.scale(s * p.side, s);
      fill(ctx, PECKER.tail, '#1f1c19');
      ctx.save();
      ctx.rotate(-0.05 * peck);
      fill(ctx, PECKER.body, '#24211e');
      fill(ctx, PECKER.belly, '#e6dfd2');
      fill(ctx, PECKER.back, '#e6dfd2');
      ctx.fillStyle = '#e6dfd2'; circle(ctx, 5.6, -5.6, 0.45); circle(ctx, 6, -3.6, 0.45); circle(ctx, 5.4, -1.8, 0.45);
      ctx.translate(-1.4 * peck, 0.3 * peck);
      fill(ctx, PECKER.head, '#24211e');
      fill(ctx, PECKER.cheek, '#e6dfd2');
      fill(ctx, PECKER.brow, '#e6dfd2');
      fill(ctx, PECKER.cap, '#c8392b');
      fill(ctx, PECKER.beak, '#4a423a');
      ctx.fillStyle = '#0e0c0a'; circle(ctx, 2.9, -12.7, 0.6);
      ctx.restore();
      ctx.strokeStyle = '#4a423a'; ctx.lineWidth = 0.6; ctx.stroke(PECKER.feet);
      ctx.restore();
    }

    function drawSquirrel(ctx, v, t) {
      var s = squirrel;
      if (!s || s.state === 'away' || !SQUIRREL) return;
      var k = K * 1.05;
      ctx.save();
      ctx.globalAlpha *= clamp(s.a == null ? 1 : s.a, 0, 1);
      ctx.translate(s.x, s.y);
      var bob = 0, stretch = 1, tailSw = 0;
      if (s.pose === 'run') { bob = -Math.abs(Math.sin(s.phase)) * 2.2; stretch = 1 + 0.08 * Math.sin(s.phase * 2); tailSw = 0.12 * Math.sin(s.phase); }
      if (s.pose === 'climb') {
        // On the bark, belly in, head up (or down when descending).
        // Feet toward the trunk, nose up the bark (or down it).
        var side = pond ? -pond.side : -1, up = s.face < 0;
        ctx.rotate(side * Math.PI / 2);
        ctx.scale(k * (up ? -side : side), k);
        bob = -Math.abs(Math.sin(s.phase)) * 1.6; tailSw = 0.1 * Math.sin(s.phase);
      } else {
        ctx.scale(k * (s.face || 1), k);
      }
      if (s.pose === 'sit') {
        tailSw = 0.25 * Math.max(0, Math.sin((t - s.t0) * 5)) * (t - s.t0 < 1 ? 1 : 0);
        ctx.rotate(-0.55);
        ctx.translate(2, 1);
      }
      ctx.translate(0, bob);
      ctx.scale(stretch, 1 / stretch);
      ctx.save(); ctx.translate(-4, -5); ctx.rotate(tailSw); ctx.translate(4, 5);
      fill(ctx, SQUIRREL.tail, '#8a6c52');
      ctx.strokeStyle = 'rgba(232,214,190,0.55)'; ctx.lineWidth = 0.9; ctx.stroke(SQUIRREL.tailEdge);
      ctx.restore();
      fill(ctx, SQUIRREL.body, '#9c7a5c');
      fill(ctx, SQUIRREL.belly, '#dcc6a6');
      fill(ctx, SQUIRREL.haunch, '#8f6f53');
      fill(ctx, SQUIRREL.head, '#9c7a5c');
      fill(ctx, SQUIRREL.ear, '#8a6c52');
      ctx.fillStyle = '#1a120c'; circle(ctx, 7.7, -8.5, 0.75); circle(ctx, 10.4, -7.1, 0.45);
      ctx.strokeStyle = '#7a5d45'; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      ctx.stroke(SQUIRREL.legF); ctx.stroke(SQUIRREL.legB);
      ctx.restore();
    }

    function drawBird(ctx, v, t) {
      var b = bird;
      if (!b || b.state === 'away' || b.x == null) return;
      paintBird(ctx, b, t, K * 0.75, '#dccbb2');
    }

    // One bird, side on. breast is the color of its front; b.wing is 0 or 1 for
    // the visitor, or an angle for the arrival's birds.
    function paintBird(ctx, b, t, k, breast) {
      if (!BIRD) return;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(k * (b.face || 1), k);
      if (b.fly && b.tilt) { ctx.translate(0, -12); ctx.rotate(b.tilt); ctx.translate(0, 12); }
      // A little squash as it lands.
      var since = b.landed ? t - b.landed : 1;
      if (since < 0.26) { var sq = 0.2 * Math.sin(since / 0.26 * Math.PI); ctx.scale(1 + sq * 0.6, 1 - sq); }
      ctx.translate(-20, -30);
      // The arrival's birds sit among fine twigs: a rim of ground lifts them off.
      if (b.perch) {
        ctx.strokeStyle = rgba(col.ground, 0.9); ctx.lineWidth = 5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.ellipse(19, 18, 10, 7, 0, 0, 6.283); ctx.stroke();
        ctx.beginPath(); ctx.arc(27.4, 11.6, 5.6, 0, 6.283); ctx.stroke();
        ctx.stroke(BIRD.tail); ctx.stroke(BIRD.belly);
      }
      var flick = b.flick && t - b.flick < 0.18 ? -0.35 : 0;
      ctx.save(); ctx.translate(10.5, 18); ctx.rotate(flick); ctx.translate(-10.5, -18); fill(ctx, BIRD.tail, '#5e4a3a'); ctx.restore();
      if (!b.fly) { ctx.strokeStyle = '#6b5444'; ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.stroke(BIRD.legs); }
      ctx.fillStyle = '#7d6450';
      ctx.beginPath(); ctx.ellipse(19, 18, 10, 7, 0, 0, 6.283); ctx.fill();
      fill(ctx, BIRD.belly, breast);
      ctx.fillStyle = '#7d6450'; circle(ctx, 27.4, 11.6, 5.6);
      fill(ctx, BIRD.cap, '#4f3d30');
      fill(ctx, BIRD.throat, breast);
      fill(ctx, BIRD.beak, '#c9973f');
      if (!(b.blink && t - b.blink < 0.12)) { ctx.fillStyle = '#1d1510'; circle(ctx, 29.6, 10.6, 1.15); }
      ctx.save();
      if (b.fly) { ctx.translate(15, 15); ctx.rotate(b.g != null && b.tilt != null ? b.wing : b.wing > 0.5 ? -1.1 : -0.15); ctx.translate(-15, -15); }
      fill(ctx, BIRD.wing, '#614c3c');
      ctx.strokeStyle = '#cdb79a'; ctx.lineWidth = 0.9; ctx.stroke(BIRD.bars);
      ctx.restore();
      ctx.restore();
    }

    function fill(ctx, path, c) { ctx.fillStyle = c; ctx.fill(path); }
    function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }

    this.reset = function () { need = true; };
    this.colors = readColors;
    this.update = update;
    this.under = under;
    this.over = over;
    this.busy = function () { return false; };
  }

  global.GroveLife = Life;
})(window);
