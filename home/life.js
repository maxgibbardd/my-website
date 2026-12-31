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
 *   - When the page opens, five animals arrive on the tree, one per section, and
 *     each one lights its section and name as it lands (H13, H14). Each is a
 *     quiet hint at what's there: an Arctic tern (Travel, the longest migration
 *     there is), a hummingbird (Training, all speed), a red-bellied woodpecker
 *     (Projects, always building), a black squirrel with an acorn (Kitchen, the
 *     gatherer) and an owl (Library).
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
  var PER_SECTION = [56, 56, 76, 56, 56]; // twigs carrying a cluster of leaves, per section (H15)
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
    acorn: true,       // H20 the squirrel buries an acorn you can dig up (needs arrival)
    feeder: true,      // H17 the hummingbird's feeder (needs arrival)
    arrival: true      // H13, H14 the five animals that arrive when the page opens
  };
  ((/[?&]off=([\w,]+)/.exec(global.location.search) || [])[1] || '').split(',').forEach(function (k) {
    if (k in FEATURES) FEATURES[k] = false;
  });
  if (!FEATURES.leaves) FEATURES.falling = false;
  if (!FEATURES.arrival) FEATURES.feeder = FEATURES.acorn = false;
  // For checking: ?visit=squirrel|bird|fall|hummer makes that happen right away and often.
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
    tail: P('M -3 -3 L -3.6 5 Q 0 7 3.6 5 L 3 -3 Z'),
    body: P('M 0 -22 C 7 -22 9.6 -14 9 -8.5 C 8.4 -2.6 4.8 0.2 0 0.2 C -4.8 0.2 -8.4 -2.6 -9 -8.5 C -9.6 -14 -7 -22 0 -22 Z'),
    belly: P('M 0 -17.5 C 4.6 -17.5 6.4 -11.5 6 -7.5 C 5.6 -3 3.4 -0.6 0 -0.6 C -3.4 -0.6 -5.6 -3 -6 -7.5 C -6.4 -11.5 -4.6 -17.5 0 -17.5 Z'),
    // Fine bars across the belly, and the white bib under the chin.
    marks: P('M -4.6 -13.4 Q 0 -12.2 4.6 -13.4 M -5.4 -11 Q 0 -9.8 5.4 -11 M -5.8 -8.6 Q 0 -7.4 5.8 -8.600 M -5.4 -6.2 Q 0 -5 5.4 -6.2 M -4.4 -3.8 Q 0 -2.8 4.4 -3.8'),
    bib: P('M -4.6 -18.2 Q 0 -13.6 4.6 -18.2 Q 0 -16.6 -4.6 -18.2 Z'),
    wingL: P('M -8.4 -16.5 C -11.4 -11 -10.2 -4 -6.2 -0.8 C -7.6 -6 -7.8 -11.6 -8.4 -16.5 Z'),
    wingR: P('M 8.4 -16.5 C 11.4 -11 10.2 -4 6.2 -0.8 C 7.6 -6 7.8 -11.6 8.4 -16.5 Z'),
    head: P('M 0 -32 C 5.4 -32 8 -28.6 8 -25 C 8 -20.8 4.6 -18.4 0 -18.4 C -4.6 -18.4 -8 -20.8 -8 -25 C -8 -28.6 -5.4 -32 0 -32 Z'),
    tufts: P('M -7 -28.8 C -7.6 -31.6 -8 -33.6 -7.8 -36 C -5.8 -34.8 -4 -33 -2.8 -31 Z M 7 -28.8 C 7.6 -31.6 8 -33.6 7.8 -36 C 5.8 -34.8 4 -33 2.8 -31 Z'),
    feet: P('M -3.6 -0.6 L -3.6 1.2 M -2.4 -0.6 L -2.2 1.4 M 2.4 -0.6 L 2.2 1.4 M 3.6 -0.6 L 3.6 1.2')
  };

  // Red-bellied woodpecker, head up, belly to the bark, feet at (0, 0) on it.
  // Turned on its side with its head swung forward, it's the bird in flight.
  var PECKER = P && {
    tail: P('M 2 1.4 L 0.6 10.2 L 2 9.4 L 2.6 10 L 4.6 2 Z'),
    tailBars: P('M 1.4 5.6 L 2.9 5.9 M 1.2 7.2 L 2.6 7.5'),
    body: P('M 2.2 -10.4 C 5.8 -10.8 7.6 -6.6 7.2 -2.8 C 6.8 0.8 5 3 2.8 2.6 C 0.8 2.2 0.2 -2 0.4 -5 C 0.6 -7.8 1 -10.2 2.2 -10.4 Z'),
    blush: P('M 0.8 -2.4 C 1.8 -1.8 2.2 0.2 2.2 1.8 C 1.2 1.6 0.7 -0.4 0.8 -2.4 Z'),
    mantle: P('M 4 -10.2 C 6.800 -9.4 7.7 -6 7.3 -2.4 C 7 0.8 5.2 4.6 3.4 6.8 C 3 3.6 3.100 0 3.300 -3.4 C 3.4 -6 3.4 -8.4 4 -10.2 Z'),
    head: P('M 3.4 -15.6 C 5.6 -15.6 6.6 -13.8 6.4 -12 C 6.2 -10.2 5 -9 3.2 -9 C 1.6 -9 0.6 -10.6 0.8 -12.6 C 1 -14.4 2 -15.6 3.4 -15.6 Z'),
    cap: P('M 0.9 -13.1 C 1.100 -15 2.4 -15.900 3.8 -15.8 C 6.2 -15.6 7 -13.4 6.8 -11.4 C 6.7 -10.2 6.300 -9.2 5.700 -8.6 L 4.3 -9.2 C 5 -10.8 5 -12.6 3.9 -13.2 C 3 -13.7 2 -13.4 0.9 -13.1 Z'),
    beak: P('M 1.1 -13 L -3 -12.2 L 1.1 -11.500 Z'),
    feet: P('M 1.6 -0.8 L -0.4 -1.4 M 1.6 -0.8 L -0.4 -0.2 M 1.6 0.6 L -0.4 0.4 M 1.6 0.6 L -0.3 1.6')
  };

  // Squirrel side-on, facing +x, feet at (0, 0). About 22 units long with tail.
  var SQUIRREL = P && {
    // An eastern gray's tail: as long as the rest of it, and full.
    tail: P('M -4.4 -2.6 C -14 -1.400 -20 -9 -17 -17.5 C -14.6 -24 -5.4 -25 -4.2 -20 C -3.4 -16.2 -8.2 -15.8 -8.8 -11.8 C -9.2 -8.6 -6.4 -6.8 -3 -6.4 Z'),
    tailCore: P('M -6 -4.2 C -12.600 -4.4 -16 -10 -14 -16.4 C -12.8 -20 -9.6 -21.8 -7.4 -20.8'),
    tailEdge: P('M -14 -5 C -18.8 -9.6 -18.400 -13.6 -17 -17.5 C -14.6 -24 -5.4 -25 -4.2 -20'),
    body: P('M -6 -4.6 C -6 -8.6 -1 -9.8 3 -8.6 C 6 -7.8 6.4 -4.4 5 -2.4 C 3.6 -0.6 -1.4 -0.2 -4 -1 C -5.4 -1.6 -6 -3 -6 -4.6 Z'),
    belly: P('M -2 -1.4 C 0.4 -2.6 3 -2.6 4.6 -3 C 4.4 -1.6 2.6 -0.6 0.4 -0.6 C -0.8 -0.6 -1.6 -0.9 -2 -1.4 Z'),
    haunch: P('M -6 -3.6 C -6 -6.6 -2 -7.4 -1 -4.6 C -0.4 -2.6 -1.6 -0.8 -3.6 -0.8 C -5 -0.8 -6 -2 -6 -3.6 Z'),
    head: P('M 4.4 -10.4 C 7 -11.2 9.6 -9.6 10.6 -7.6 C 10.8 -6.6 10 -6 8.8 -5.8 C 7 -5.4 4.8 -5.6 4 -7 C 3.4 -8.2 3.6 -9.8 4.4 -10.4 Z'),
    ear: P('M 4.8 -10 C 4.4 -12.2 5.2 -13.2 6 -12.8 C 6.8 -12.4 7 -11.4 6.8 -10.4 Z'),
    legF: P('M 4 -3 L 5.2 0 M 2.6 -3 L 3.2 0'),
    legB: P('M -3 -1.4 L -1.4 0 L 0.4 0'),
    back: P('M -4.8 -7 C -3 -8.8 0.4 -9.4 3 -8.6 M 4.8 -10.5 C 6.8 -11 9 -9.8 10 -8.2')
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

  // Arctic tern, facing +x, feet at (0, 0). Long wings, forked tail, black cap.
  var TERN = P && {
    body: P('M -13 -8.5 C -7 -15 7 -17 13 -15.5 C 14.500 -9 3 -3.6 -5 -4.8 C -8.6 -5.4 -11 -7 -13 -8.5 Z'),
    cap: P('M 9.400 -16.4 C 10 -20 16.6 -20.6 17.5 -15.900 C 14.6 -16.4 12 -15.6 9.400 -16.4 Z'),
    bill: P('M 17 -16 L 25.5 -13.8 L 16.6 -13.4 Z'),
    folded: P('M 8 -13.5 C 0 -15.6 -13 -12.4 -26 -8.4 C -13 -6.6 2 -6.4 8 -13.5 Z'),
    tip: P('M -10 -11.9 C -16 -10.900 -21 -9.900 -26 -8.4 C -20 -7.500 -14 -7.3 -9 -7.6 Z'),
    legs: P('M 0 -5 L 0 0 M 3.5 -5 L 3.500 0')
  };

  // Hummingbird, facing +x, feet at (0, 0).
  var HUMMER = P && {
    tail: P('M -4 -6 L -14 -1.4 L -11.5 0.4 L -2.500 -3 Z'),
    body: P('M -6 -4.4 C -5 -11 2 -15 6.500 -13.5 C 9 -8.500 2.500 -1.600 -4 -2.6 Z'),
    belly: P('M -2 -2.8 C 3 -2.6 7.4 -6.5 7 -10.500 C 4 -9 0.5 -6 -2 -2.8 Z'),
    throat: P('M 4.6 -12.6 C 6 -10.2 9.4 -10.4 11 -13.400 C 11 -9 8.4 -7.4 5.8 -8.2 Z'),
    folded: P('M 4 -12 C -1 -12 -8 -7 -12 -3 C -6 -3.8 1 -6 4 -12 Z'),
    legs: P('M 0 -2.6 L 0 0 M 2 -3 L 2 0')
  };

  // The feeder, hanging from (0, 0).
  var FEEDER = P && {
    cap: P('M -2 14 L 2 14 L 3.4 17 L -3.4 17 Z'),
    glass: P('M -3.4 17 C -6 17.6 -6 19 -6 20.500 L -6 31 C -6 33 -4 33.500 -3.500 35 L 3.500 35 C 4 33.500 6 33 6 31 L 6 20.500 C 6 19 6 17.6 3.4 17 Z'),
    water: P('M -5.6 23 L 5.6 23 L 5.6 31 C 5.6 32.8 3.8 33.400 3.300 35 L -3.300 35 C -3.8 33.400 -5.6 32.8 -5.6 31 Z'),
    dish: P('M -9 34.6 L 9 34.6 C 11.6 35.6 11.6 41 8.6 43 C 5 45.4 -5 45.4 -8.6 43 C -11.6 41 -11.6 35.6 -9 34.6 Z')
  };

  function Life() {
    var leaves = [], sorted = [], fallers = [], ripples = [];
    var pond = null, tufts = [], reeds = [], stones = [];
    var col = {};
    var need = true;
    var last = 0, born = 0;
    var nextFall = 0;
    var hoverWas = -1, shiver = [0, 0, 0, 0, 0];
    var K = 1, L = 10;
    var owl = null, pecker = null, squirrel = null, bird = null;
    var stash = { x: 0, h: 0, state: 'none', at: 0, a: 0, nudge: -9 }, soil = [], bump = null; // the buried acorn (H20)
    var feeder = null; // hangs from Training's branches: where
    var flock = null; // who's arriving; made once per visit, kept through resizes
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
      var t = v.t, first = !flock && !kept, wasOwl = owl, wasPecker = pecker;
      if (kept) born = t - 60;   // back from another page: nothing buds or arrives again
      reduced = v.reduced;
      K = clamp(v.scale / 1.6, 0.72, 1.6);
      L = clamp(v.scale * 7.4, 10, 21);       // leaf length (H2 v2: was scale * 6, 8 to 17)
      var twig = clamp(v.scale * 6, 8, 17);  // sets which generation of twig carries them
      leaves = []; fallers = []; ripples = [];

      for (var g = 0; g < v.SECTIONS && FEATURES.leaves; g++) {
        var s = startDepth(v, g), d = s + 3;
        while (d < 12 && v.buckets[g][d + 1].n && v.buckets[g][d].len > twig * 0.9) d++;
        var n = v.buckets[g][d].n, want = Math.min(PER_SECTION[g], n);
        for (var j = 0; j < want; j++) {
          var i = Math.min(n - 1, Math.floor((j + 0.15 + hash(g, j) * 0.7) * n / want));
          // A cluster, like the Library's little tree: three leaves fanned
          // around the twig's tip and one behind them, to one side or the other (H15).
          var twigAt = {};
          for (var m = 0; m < 4; m++) leaves.push({
            twig: twigAt,
            g: g, d: d, i: i,
            u: m < 3 ? 1 : 0.4,
            fan: (m < 3 ? m - 1 : j % 2 ? -0.9 : 0.9) + (hash(j * 5 + m, g + 11) - 0.5) * 0.3,
            tone: (m + j) % 3,
            size: 0.86 + hash(j * 5 + m, g + 7) * 0.32,
            phase: hash(j, g * 3 + 1) * 6.283,
            // Budding happens once, not again when the window changes size.
            grow: reduced || t - born > 2.5 ? 1 : 0,
            budAt: reduced ? 0 : 0.35 + g * 0.18 + hash(j, g + 2) * 0.5,
            gone: false, regrowAt: 0
          });
        }
      }

      leaves.forEach(function (lf) { lf.cos = Math.cos(lf.fan); lf.sin = Math.sin(lf.fan); });
      // Sorted once by section and tone, the way they're drawn.
      sorted = [0, 1, 2, 3, 4].map(function (g) {
        return [0, 1, 2].map(function (k) { return leaves.filter(function (lf) { return lf.g === g && lf.tone === k; }); });
      });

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
      if (owl && wasOwl) ['blinkAt', 'look', 'tilt', 'tiltTo', 'nextTilt', 'landed', 'from'].forEach(function (f) { owl[f] = wasOwl[f]; });
      pecker = !FEATURES.woodpecker ? null : wasPecker || { at: 0.7, side: 1, act: '', from: 0, until: 0, next: born + rand(4, 9), up: true, hopFrom: 0.5, hopTo: 0.5, hopT: 1, landed: -9, phase: 0 };
      // With the arrival on, the squirrel's own visits start after it, and the
      // visiting bird waits until the others have gone. A resize (or the fonts
      // arriving) re-anchors everything, so whoever is mid-visit carries on.
      if (!squirrel && FEATURES.squirrel && !FEATURES.acorn) squirrel = { state: 'away', next: born + (FORCE === 'squirrel' ? 1.5 : FEATURES.arrival ? rand(45, 60) : rand(14, 24)), up: !FEATURES.arrival };
      if (!bird && FEATURES.bird) bird = { state: 'away', next: born + (FORCE === 'bird' ? 1 : FEATURES.arrival ? rand(34, 48) : rand(22, 34)) };
      feeder = FEATURES.feeder ? placeFeeder(v) : null;
      if (kept) { restore(kept, v); kept = null; }
      if (FEATURES.arrival && !reduced) {
        if (!flock) flock = makeFlock();
        flock.forEach(function (b) { if (b.kind === 'tern' || b.kind === 'hummer') b.perch = perchFor(v, b.g); });
      }
      nextFall = (first ? born : t) + (FORCE === 'fall' ? 2 : rand(4, 7));
    }

    /* Leaving for a section and coming back (H23): where everyone is goes into
       this tab's session storage as the page closes, and they're put back in the
       same places when it opens again. Times are kept as "so long ago". A reload,
       a new tab or half an hour away starts the day over. */
    var KEEP = 'grove-life', STALE = 30 * 60e3;
    var CLOCKS = ['t0', 't1', 'at', 'landed', 'next', 'next2', 'nextSip', 'nextHop', 'nextTilt', 'back', 'picked', 'blink', 'flick', 'blinkAt', 'from', 'until', 'nudge'];
    var kept = null;
    (function () {
      try {
        var nav = global.performance.getEntriesByType('navigation')[0];
        var saved = JSON.parse(global.sessionStorage.getItem(KEEP) || 'null');
        if (saved && Date.now() - saved.when < STALE && !(nav && nav.type === 'reload')) kept = saved;
        global.sessionStorage.removeItem(KEEP);
      } catch (e) {}
    })();
    function shifted(o, by, not) {
      var c = {};
      for (var f in o) c[f] = typeof o[f] === 'number' && f !== not && CLOCKS.indexOf(f) >= 0 ? o[f] + by : o[f];
      return c;
    }
    function keep() {
      if (!flock || reduced || need) return;
      var t = last;
      function pack(o) { return o && shifted(o, -t); }
      try {
        global.sessionStorage.setItem(KEEP, JSON.stringify({
          when: Date.now(), flock: flock.map(pack), owl: pack(owl), pecker: pecker && shifted(pecker, -t, 'at'),
          bird: pack(bird), squirrel: pack(squirrel), stash: pack(stash)
        }));
      } catch (e) {}
    }
    global.addEventListener('pagehide', keep);
    function restore(was, v) {
      var t = v.t;
      function unpack(o) { return o && shifted(o, t); }
      if (owl && was.owl) ['blinkAt', 'look', 'tilt', 'tiltTo', 'nextTilt', 'landed', 'from'].forEach(function (f) { owl[f] = f === 'blinkAt' || f === 'nextTilt' || f === 'landed' ? was.owl[f] + t : was.owl[f]; });
      if (pecker && was.pecker) pecker = shifted(was.pecker, t, 'at');   // its 'at' is a place, not a time
      if (bird && was.bird) bird = unpack(was.bird);
      if (squirrel && was.squirrel) squirrel = unpack(was.squirrel);
      if (FEATURES.acorn && was.stash) stash = unpack(was.stash);
      flock = was.flock.map(unpack).filter(function (b) {
        b.again = true;
        if (b.state !== 'in') return true;
        // Left before it got here? Then it's here by now.
        if (b.kind === 'owl' || b.kind === 'pecker') return false;
        b.fly = b.kind === 'hummer'; b.landed = t - 1; b.next2 = t + 1; b.tilt = 0; b.x = null;
        if (b.kind === 'squirrel') { b.state = 'pick'; b.t1 = t; b.dir = 1; b.has = false; }
        else { b.state = 'perch'; b.sips = true; b.sip = 1; b.nextSip = t + 1; }
        return true;
      });
    }

    /* The arrival (H13, H14). One animal per section, landing left to right
       like reading the menu. The tern and the hummingbird visit and go, the
       squirrel slips off into the leaves, and the owl and the woodpecker stay. */
    function makeFlock() {
      return [
        // One at a time (H23): each sets off as the one before is nearly down, and
        // they land about every second and a quarter.
        { kind: 'tern', g: 0, t0: 0.2, dur: 1.6, stay: rand(13, 16) },
        { kind: 'hummer', g: 1, t0: 1.3, dur: 1.75, stay: rand(8, 10) },
        { kind: 'squirrel', g: 3, t0: 2.55, dur: 2.95, stay: rand(16, 20), on: 'squirrel' },
        { kind: 'pecker', g: 2, t0: 2.4, dur: 1.8, on: 'woodpecker' },
        { kind: 'owl', g: 4, t0: 4.1, dur: 2.7, on: 'owl' }
      ].filter(function (b) { return !b.on || FEATURES[b.on]; }).map(function (b) {
        b.t0 += born; b.state = 'in'; b.fly = true; b.face = 1; b.wing = 0; b.tilt = 0;
        return b;
      });
    }

    // Still on its way: its place on the tree is empty until it lands.
    function arriving(kind) {
      return !!flock && flock.some(function (b) { return b.kind === kind && b.state === 'in'; });
    }

    // Where the woodpecker clings: the trunk, or with the arrival the
    // Projects limb.
    function bark(v) {
      if (!FEATURES.arrival) return trunk(v);
      var q = seg(v, 2, startDepth(v, 2), 0);
      return q && { x1: q[0], y1: q[1], x2: q[2], y2: q[3], w: v.widthFor(q[4], 2) };
    }

    // The squirrel's way in: along the ground, up the trunk, out along the
    // Kitchen's limb to a level spot. Worked out each frame, so it sways too.
    function wayIn(v) {
      var tr = trunk(v), d = startDepth(v, 3), stem = seg(v, v.STEM_G + 1, 1, 0), limb = seg(v, 3, d, 0);
      var a = seg(v, 3, d + 1, 0), b = seg(v, 3, d + 1, 1);
      if (!tr || !stem || !limb || !a || !b) return null;
      var from = pond ? -pond.side : -1;
      function tilt(q) { return Math.abs(Math.atan2(q[3] - q[1], Math.abs(q[2] - q[0]))); }
      var last = tilt(a) < tilt(b) ? a : b, u = 0.62;
      var pts = [
        [from < 0 ? -34 : v.W + 34, v.oy, 0], [tr.x1, v.oy, tr.w], [tr.x2, tr.y2, tr.w],
        [stem[2], stem[3], v.widthFor(stem[4], v.STEM_G + 1)],
        [limb[2], limb[3], v.widthFor(limb[4], 3)],
        [lerp(last[0], last[2], u), lerp(last[1], last[3], u), v.widthFor(last[4], 3)]
      ];
      return { pts: pts, from: from, on: [last[2], last[3]] };
    }

    // Put the squirrel this far along its route, feet on the bark.
    function along(b, way, left) {
      var p = way.pts, len = [], i;
      for (i = 1; i < p.length; i++) len[i] = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      for (i = 1; i < p.length - 1 && left > len[i]; i++) left -= len[i];
      var f = clamp(left / (len[i] || 1), 0, 1), th = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]);
      // On the ground and the trunk, which side it's on depends on where it came
      // from; after that it's always on top of the limb.
      var flip = way.from > 0 && i < 3 ? -1 : 1, off = i === 1 ? 0 : p[i][2] / 2;
      b.x = lerp(p[i - 1][0], p[i][0], f) + Math.sin(th) * off * flip;
      b.y = lerp(p[i - 1][1], p[i][1], f) - Math.cos(th) * off * flip;
      // Coming back it faces the other way, feet still on the same side.
      if (b.dir < 0) { th += Math.PI; flip = -flip; }
      // Turn smoothly from one stretch to the next.
      var turn = th - (b.th == null ? th : b.th);
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      b.th = b.flip === flip ? (b.th == null ? th : b.th + turn * 0.35) : th;
      b.flip = flip;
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

    /* The feeder (H17): sugar water on a wire under one of Training's branches.
       It hangs in the emptiest space there, big enough for it and the bird. */
    var WIRE = 15; // from the branch to the bottle's cap
    function placeFeeder(v) {
      var best = null, score = -Infinity, z = feederSize(), s = startDepth(v, 1), segs = [];
      v.buckets.forEach(function (b, g) {
        if (g === v.ROOTS_G) return;
        b.forEach(function (row) {
          if (row.len < 7) return;
          for (var o = 0; o < row.n * 4; o += 4) segs.push([row.xy[o], row.xy[o + 1], row.xy[o + 2], row.xy[o + 3]]);
        });
      });
      for (var d = s + 1; d <= s + 5; d++) {
        for (var i = 0; v.buckets[1][d] && i < v.buckets[1][d].n; i++) {
          [0.55, 0.8, 1].forEach(function (u) {
            var q = seg(v, 1, d, i), x = lerp(q[0], q[2], u), y = lerp(q[1], q[3], u), room = Infinity;
            if (x < 44 * z || x > v.W - 30 * z) return;
            [[0, 20], [-9, 32], [9, 32], [-32, 24], [-42, 42], [-24, 48], [0, 50], [17, 45]].forEach(function (p) {
              segs.forEach(function (l) { room = Math.min(room, away(x + p[0] * z, y + p[1] * z, l)); });
            });
            var sc = Math.min(room / z, 14) - (d - s) * 0.8;
            if (sc > score) { score = sc; best = { d: d, i: i, u: u }; }
          });
        }
      }
      return best;
    }
    function away(x, y, l) {
      var dx = l[2] - l[0], dy = l[3] - l[1], k = clamp(((x - l[0]) * dx + (y - l[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(x - l[0] - dx * k, y - l[1] - dy * k);
    }
    function feederSize() { return Math.max(0.84, K) * 0.82; }
    // Where it hangs now, barely swinging.
    function hanging(v) {
      var q = feeder && seg(v, 1, feeder.d, feeder.i);
      return q && { x: lerp(q[0], q[2], feeder.u), y: lerp(q[1], q[3], feeder.u), th: reduced ? 0 : 0.018 * Math.sin(v.t * 1.1) };
    }

    function birdSize() { return Math.max(0.84, K) * 1.2; }

    // Where each one is headed right now.
    function spotFor(v, b) {
      var q;
      if (b.kind === 'owl') {
        q = owl && seg(v, owl.g, owl.d, owl.i);
        return q && [lerp(q[0], q[2], owl.u), lerp(q[1], q[3], owl.u) - v.widthFor(q[4], owl.g) * 0.42];
      }
      if (b.kind === 'pecker') {
        q = bark(v);
        return q && pecker && [lerp(q.x1, q.x2, pecker.at) + q.w / 2, lerp(q.y1, q.y2, pecker.at)];
      }
      if (b.kind === 'hummer' && feeder) {
        // In the air beside it, with its bill just in the flower.
        var h = hanging(v), z = feederSize(), sx = -28.4 * z, sy = 45.4 * z;
        return h && [h.x + sx * Math.cos(h.th) - sy * Math.sin(h.th), h.y + sx * Math.sin(h.th) + sy * Math.cos(h.th)];
      }
      q = b.perch && seg(v, b.g, b.perch.d, b.perch.i);
      return q && [q[2], q[3]];
    }

    // A point e of the way along a curve through four points.
    function curve(a, b, c, d, e) {
      var m = 1 - e;
      return m * m * m * a + 3 * m * m * e * b + 3 * m * e * e * c + e * e * e * d;
    }

    function land(v, b, t) {
      b.state = 'perch'; b.fly = false; b.landed = t; b.reared = b.tilt; b.tilt = 0; b.next2 = t + rand(0.5, 1.4);
      shiver[b.g] = b.kind === 'owl' ? 0.15 : 1;   // it hardly stirs a leaf
      if (!b.again) v.greet(b.g);
      if (b.kind === 'hummer' && feeder) { b.fly = true; b.sips = true; b.sip = 1; b.nextSip = t + rand(1.4, 2.2); }
      if (b.kind === 'pecker') { pecker.landed = t; pecker.phase = b.phase; pecker.next = t + 0.55; pecker.want = 'drum'; }
      if (b.kind === 'owl') { owl.blinkAt = t + 1.1; owl.landed = t; owl.from = b.wing; owl.look = 0; }
    }

    function updateFlock(v, t) {
      if (!flock) return;
      for (var n = flock.length - 1; n >= 0; n--) {
        var b = flock[n], k = clamp((t - b.t0) / b.dur, 0, 1), was = b.x, wasY = b.y;
        if (b.kind === 'squirrel') { if (!updateGatherer(v, b, t, k)) flock.splice(n, 1); continue; }
        // The finest twigs can be dropped on a slow device; stay where it was.
        var to = spotFor(v, b);
        if (to) { b.px = to[0]; b.py = to[1]; }
        if (b.state === 'away') {
          // Back to the feeder now and then. Its later visits don't light the name.
          b.x = null;
          if (t > b.back && !document.hidden) { b.state = 'in'; b.again = true; b.t0 = t; b.fly = true; b.face = 1; b.stay = rand(7, 12); }
          continue;
        }
        if (b.px == null) { flock.splice(n, 1); continue; }
        if (b.state === 'in') {
          if (t < b.t0) { b.x = null; continue; }
          FLIGHT[b.kind](v, b, t, k);
          if (b.kind === 'tern') {
            // The body follows the path, then rears back to brake.
            var climb = was == null ? 0 : Math.atan2(b.y - wasY, Math.max(1, b.x - was));
            b.tilt = lerp(b.tilt, clamp(climb, -0.5, 0.4) * 0.7 * (1 - b.brake) - 0.06 - 0.72 * b.brake, 0.2);
          }
          if (k >= 1) {
            land(v, b, t);
            // The owl and the woodpecker live here now; their own code takes over.
            if (b.kind === 'owl' || b.kind === 'pecker') flock.splice(n, 1);
          }
        } else if (b.state === 'perch') {
          b.x = b.px; b.y = b.py;
          if (b.kind === 'hummer' && feeder) {
            // It never lands: it hovers, bill in for a drink, slips back to look
            // round, and comes in again.
            if (t > b.nextSip) { b.sips = !b.sips; b.nextSip = t + (b.sips ? rand(1.4, 2.6) : rand(0.6, 1.3)); }
            b.sip += ((b.sips ? 1 : 0) - b.sip) * 0.14;
            var off = 1 - b.sip;
            b.face = 1;
            b.tilt = lerp(-0.14, 0.12, b.sip);
            b.x -= (11 * off + 0.5 * off * Math.sin(t * 9)) * K;
            b.y -= (4 * off - (0.25 + 1.1 * off) * Math.sin(t * 6.5)) * K;
            if (t > b.next2) { b.blink = t; b.next2 = t + rand(1.2, 3); }
          } else if (t > b.next2) {
            if (Math.random() < 0.55) b.face = -b.face; else b.blink = t;
            b.next2 = t + rand(0.6, b.kind === 'hummer' ? 1.4 : 2.8);
          }
          if (t - b.landed > b.stay) {
            b.state = 'out'; b.t0 = t; b.dur = b.kind === 'hummer' ? 0.8 : 2.1; b.fly = true;
            b.fx = b.x; b.fy = b.y; b.face = -1; b.phase = -0.5;
          }
        } else {
          var away = k * k;
          b.x = lerp(b.fx, -70, away);
          b.y = lerp(b.fy, v.H * 0.16, away) - Math.sin(k * Math.PI) * 24 * K;
          b.wing = Math.sin(t * 9); b.tilt = -0.2;
          if (b.kind === 'tern') {
            // Off the twig with quick, deep beats, easing into its cruising stroke.
            var go = 1 - ease(k / 0.55);
            b.x = lerp(b.fx, -80, Math.pow(k, 1.7));
            b.y = lerp(b.fy, Math.min(v.H * 0.16, b.fy - 120 * K), 1 - Math.pow(1 - k, 1.9));
            b.tilt = lerp(-0.16, -0.55, go) * ease(k / 0.07);
            beat(b, t, 0, go);
          }
          if (k >= 1) {
            if (b.kind === 'hummer' && feeder) { b.state = 'away'; b.x = null; b.dur = 1.75; b.back = t + (FORCE === 'hummer' ? 2 : rand(45, 90)); }
            else flock.splice(n, 1);
          }
        }
      }
    }

    /* The tern's wingbeat (H18). Rates are measured ones: a common tern, near
       enough the same bird, beats 3.7 times a second (Wakeling & Hodgson 1992).
       Quickest at take-off, as in pigeons (Berg & Biewener 2010).
       beat() moves it on; phase 0 is the top of the stroke, the first half is
       the downstroke. brake and push run 0 to 1 for landing and taking off. */
    function beat(b, t, brake, push, rate) {
      var dt = clamp(t - (b.at || t), 0, 0.05);
      b.at = t;
      b.phase = (b.phase || 0) + dt * 6.283 * ((rate || 3.7) + 0.9 * push);
      b.brake = brake; b.push = push;
    }

    // Where the wing is in its stroke: how high the arm and the hand are, and
    // how far each is swept back, in radians.
    function stroke(b) {
      var p = b.phase || 0, size = 1 + 0.3 * b.push + 0.15 * b.brake;
      // On the way up the wrist folds and the hand trails, so the wing meets
      // less air; on the way down it's spread flat out.
      var up = Math.pow(Math.max(0, -Math.sin(p - 0.25)), 1.3);
      return {
        arm: 0.16 + 0.22 * b.brake + 0.5 * size * Math.cos(p),
        hand: 0.08 + 0.2 * b.brake + 0.66 * size * Math.cos(p - 0.5) - 0.5 * up,
        armBack: -0.2 + 0.25 * up - 0.15 * b.brake,
        handBack: 0.34 + 0.75 * up - 0.12 * b.brake,
        // The leading edge tips down on the downstroke, which is what pulls it along.
        twist: -0.42 * Math.sin(p - 0.3)
      };
    }

    // The owl's slower, shallower stroke: the wingtip travels about 0.4 of a wing's
    // length each way, and coming up takes longer than going down.
    var GLIDE = { arm: 0.16, hand: 0.12, armBack: -0.14, handBack: 0.1, twist: 0, len: 1 };
    function owlPhase(p) {
      var f = ((p / 6.283) % 1 + 1) % 1;
      return f < 0.44 ? Math.PI * f / 0.44 : Math.PI * (1 + (f - 0.44) / 0.56);
    }
    function owlStroke(phase, size) {
      var p = owlPhase(phase), up = Math.max(0, -Math.sin(p - 0.2));
      return { arm: 0.1 + 0.36 * size * Math.cos(p), hand: 0.06 + 0.5 * size * Math.cos(p - 0.45) - 0.2 * up, armBack: -0.12 + 0.14 * up, handBack: 0.16 + 0.34 * up, twist: -0.3 * Math.sin(p - 0.3), len: 1 };
    }

    var RAISED = { arm: 1.05, hand: 1.2, armBack: -0.1, handBack: 0.4, twist: 0 };
    var SHUT = { arm: 0.1, hand: 0, armBack: 0.9, handBack: 1.5, twist: 0 };
    function between(a, b, k) {
      var o = {};
      for (var key in a) o[key] = lerp(a[key], b[key], k);
      return o;
    }

    // How each one flies in. All of them set x, y, wing and face.
    var FLIGHT = {
      // In fast and level, a shallow dip, then up to the perch, trading speed for
      // height the way birds do to land softly (H18).
      tern: function (v, b, t, k) {
        var e = 1 - Math.pow(1 - k, 1.75);
        b.x = curve(-60, b.px * 0.4 - 20, b.px - 62 * K, b.px, e);
        // Under the name where that hangs beside the branch, over it where it's below.
        var tag = v.names[0], low = !tag || (tag[1] + tag[3]) / 2 < b.py + 34 * K, floor = low && tag ? Math.max(58 * K, tag[3] - b.py + 66 * K) : 58 * K;
        b.y = low ? curve(b.py + floor * 0.55, b.py + floor * 1.25, b.py + floor * 1.2, b.py, e) : curve(b.py - 60 * K, b.py - 40 * K, b.py + 20 * K, b.py, e);
        beat(b, t, ease((k - 0.62) / 0.3), 0);
      },
      // Dart, hang in the air, dart again; a moment at a leaf, then it settles.
      hummer: function (v, b, t, k) {
        var stops = [[-30, v.H * 0.62], [lerp(0, b.px, 0.5), b.py + 70 * K], [b.px + 46 * K, b.py - 74 * K], [b.px - 24 * K, b.py - 24 * K], [b.px, b.py]];
        var at = [0, 0.26, 0.55, 0.82, 1], i = 1;
        while (i < 4 && k > at[i]) i++;
        // Most of each stretch is the dart; the rest is hovering where it got to.
        var u = clamp((k - at[i - 1]) / (at[i] - at[i - 1]) / (i === 4 ? 1 : 0.55), 0, 1);
        u = 1 - Math.pow(1 - u, 3);
        b.x = lerp(stops[i - 1][0], stops[i][0], u) + Math.sin(t * 13) * 1.2 * K;
        b.y = lerp(stops[i - 1][1], stops[i][1], u) + Math.sin(t * 17) * 1.5 * K;
        b.face = i === 3 ? -1 : 1;
        b.tilt = i === 4 ? lerp(-0.6, feeder ? 0.12 : -0.24, u) : lerp(-0.15, -0.6, u);
      },
      // In from the right the way woodpeckers fly (H21): five or so quick beats,
      // then wings shut and a coast through the air like a thrown ball, and
      // again; then up from below to meet the bark. Timings are a hairy
      // woodpecker's, the same weight: 12.2 beats a second, 0.44 s flapping,
      // 0.42 s coasting (Tobalske 1996).
      pecker: function (v, b, t, k) {
        var FLAP = 0.44, COAST = 0.42, s = k * b.dur, e = 1 - Math.pow(1 - k, 1.45), wasX = b.x, wasY = b.y;
        var turn = s < FLAP ? [s / FLAP, 1] : s < FLAP + COAST ? [(s - FLAP) / COAST, -1] : s < 2 * FLAP + COAST ? [(s - FLAP - COAST) / FLAP, 1] : [0, 0];
        b.x = curve(v.W + 40, lerp(v.W, b.px, 0.4), b.px + 74 * K, b.px, e);
        b.y = curve(b.py - 44 * K, b.py - 40 * K, b.py + 74 * K, b.py, e) + turn[1] * 24 * K * 4 * turn[0] * (1 - turn[0]);
        // Shut while it coasts, opening and closing in a twentieth of a second.
        b.fold = turn[1] < 0 ? Math.min(1, Math.min(turn[0], 1 - turn[0]) * COAST / 0.05) : 0;
        var brake = ease((k - 0.76) / 0.2);
        beat(b, t, brake, 0, 12.2);
        // Level in the air, then rearing up until its feet meet the bark.
        var climb = wasX == null ? 0 : Math.atan2(wasY - b.y, Math.max(1, wasX - b.x));
        var to = lerp(-1.5 + clamp(climb, -0.6, 0.9) * 0.6, LEAN, brake);
        b.roll = b.roll == null ? to : lerp(b.roll, to, 0.35);
        if (k >= 1) b.roll = LEAN;
      },
      // Quietly (H22): three slow beats, a long glide on level wings, then up from
      // below the branch, wings wide, to stop just as it gets there. The beat is
      // a great horned owl's: 4 a second (Beratlis et al. 2020).
      owl: function (v, b, t, k) {
        var s = k * b.dur, e = 1 - Math.pow(1 - k, 1.8), wasX = b.x, wasY = b.y;
        b.x = curve(v.W + 70, lerp(v.W, b.px, 0.45), b.px + 84 * K, b.px, e);
        b.y = curve(b.py + 8 * K, b.py + 44 * K, b.py + 84 * K, b.py, e);
        beat(b, t, 0, 0, 4);
        var brake = ease((k - 0.7) / 0.26), glide = ease((s - 0.72) / 0.3);
        b.wing = between(owlStroke(b.phase, 1), GLIDE, glide);
        // Two soft, deep beats as it rears up.
        if (brake > 0) b.wing = between(b.wing, between(owlStroke(b.phase, 1.15), { arm: 0.5, hand: 0.6, armBack: -0.25, handBack: 0.05, twist: -0.3, len: 1 }, 0.45), brake);
        b.bob = 1.6 * Math.sin(owlPhase(b.phase)) * (1 - glide);
        var climb = wasX == null ? 0 : Math.atan2(wasY - b.y, Math.max(1, wasX - b.x));
        var to = lerp(0.08 + clamp(climb, -0.4, 0.6) * 0.6, 1.2, brake);
        b.pitch = b.pitch == null ? to : lerp(b.pitch, to, 0.18);
        b.yaw = lerp(0.42, 0.75, brake); b.brake = brake;
        b.wing.pitch = b.pitch;
      }
    };

    // The squirrel runs in, climbs out to the Kitchen's limb, picks an acorn
    // there, takes it down and buries it, then goes home to its limb. Dig the
    // acorn up and it comes back down to bury it again (H20).
    var PICK = 1.5, NIBBLE = 2, DIG = 2.4;
    function squirrelSize() { return Math.max(0.84, K) * 1.42; }
    function go(b, state, t) { b.state = state; b.t1 = t; }
    function updateGatherer(v, b, t, k) {
      var way = wayIn(v);
      if (!way) return false;
      if (!FEATURES.acorn) return true;
      var dt = clamp(t - (b.at || t), 0, 0.05), size = squirrelSize(), len = [], total = 0, i, p = way.pts;
      b.at = t;
      for (i = 1; i < p.length; i++) { len[i] = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); total += len[i]; }
      var tr = p[1], out = way.from;
      stash.x = tr[0] + out * acornReach(v.W);
      // It digs from the tree's side of the spot, facing away from the tree.
      var spot = Math.abs(stash.x - out * 9.5 * size - p[0][0]), u = t - b.t1;
      function run(to) {
        var d = to - b.s, step = total / 2.7 * dt;
        b.pose = 'run'; b.phase = t * 15;
        b.dir = d < 0 ? -1 : 1;
        if (Math.abs(d) <= step) { b.s = to; return true; }
        b.s += b.dir * step;
        return false;
      }
      if (b.state === 'in') {
        if (t < b.t0) return true;
        b.pose = 'run'; b.dir = 1; b.s = total * k; b.phase = t * 15;
        if (k >= 1) { land(v, b, t); go(b, 'pick', t); }
      } else if (b.state === 'pick') {
        b.s = total; b.pose = 'sit'; b.dir = 1;
        if (u > PICK * 0.75 && !b.has) { b.has = true; b.picked = t; shiver[b.g] = 0.6; }
        if (u > PICK + NIBBLE) go(b, 'down', t);
      } else if (b.state === 'down') {
        if (run(spot)) {
          if (stash.state === 'out' && !b.has) { b.has = true; stash.state = 'none'; }
          go(b, 'dig', t);
        }
      } else if (b.state === 'dig') {
        // Scrabble a hole, drop it in, push the soil back and pat it down.
        b.s = spot; b.dir = -1; b.pose = 'dig'; b.phase = t * 15;
        if (u < DIG * 0.45) {
          stash.h += (0.35 - stash.h) * 0.1;
          if (Math.random() < dt * 26) throwSoil(stash.x, v.oy, -out, 1);
        } else {
          b.has = false; stash.state = 'buried';
          stash.h += (1 - stash.h) * 0.07;
        }
        if (stash.state === 'out') go(b, 'look', t);
        else if (u > DIG) { stash.h = 1; go(b, 'look', t); }
      } else if (b.state === 'look') {
        b.s = spot; b.dir = -1; b.pose = 'sit';
        if (stash.state === 'out') { if (t - stash.at > 1) go(b, 'down', t); } else if (u > 1.3) go(b, 'home', t);
      } else if (b.state === 'home') {
        if (stash.state === 'out') go(b, 'down', t);
        else if (run(total)) go(b, 'rest', t);
      } else {
        // At home on its limb, keeping an eye out.
        b.s = total; b.pose = 'sit'; b.dir = 1;
        if (stash.state === 'out' && t - stash.at > 0.55) go(b, 'down', t);
      }
      along(b, way, b.s);
      return true;
    }

    // Soil flying off to one side.
    function throwSoil(x, y, side, n) {
      for (var i = 0; i < n && soil.length < 40; i++) soil.push({ x: x + rand(-4, 4) * K, y: y - 2, vx: (side ? side * rand(20, 75) : rand(-60, 60)) * K, vy: -rand(50, 120) * K, r: rand(0.7, 1.7) * K, age: 0 });
    }

    // Out it pops. The squirrel does the rest.
    function digUp() {
      if (stash.state !== 'buried' || stash.h < 0.9 || reduced) return;
      stash.state = 'out'; stash.at = last;
      throwSoil(stash.x, stash.y, 0, 12);
    }

    // The bump is a real button, so it works by tap, click and keyboard. It has
    // no words on it; the little mound under it is the drawing.
    function updateBump(v, dt) {
      stash.y = v.oy;
      if (stash.state === 'out') stash.h += (0.4 - stash.h) * 0.25;
      for (var i = soil.length - 1; i >= 0; i--) {
        var c = soil[i];
        c.age += dt; c.vy += 420 * K * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y > v.oy) { c.y = v.oy; c.vx *= 0.5; c.vy = 0; }
        if (c.age > 1.4) soil.splice(i, 1);
      }
      if (!bump) {
        if (stash.state !== 'buried') return;
        bump = document.createElement('button');
        bump.type = 'button'; bump.className = 'bump';
        bump.setAttribute('aria-label', 'Dig up the acorn');
        bump.addEventListener('click', digUp);
        bump.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') stash.nudge = last; });
        bump.addEventListener('focus', function () { stash.nudge = last; });
        document.body.appendChild(bump);
      }
      var ready = stash.state === 'buried' && stash.h > 0.9;
      if (bump.ready !== ready) { bump.ready = ready; bump.setAttribute('aria-disabled', String(!ready)); }
      var at = Math.round(stash.x) + ',' + Math.round(v.oy);
      if (bump.at !== at) { bump.at = at; bump.style.transform = 'translate(' + Math.round(stash.x) + 'px,' + Math.round(v.oy) + 'px) translate(-50%,-70%)'; }
    }

    // The owl wants a fairly level branch low in an outer section, long enough to sit on.
    function placeOwl(v) {
      var best = null, score = Infinity;
      // With the arrival it lives on the Library's limb.
      (FEATURES.arrival ? [4] : [0, 3]).forEach(function (g) {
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
      best.u = 0.55; best.blinkAt = -1; best.look = 0; best.tilt = 0; best.nextTilt = 3;
      return best;
    }

    /* Per-frame update. ------------------------------------------------- */
    function update(v) {
      var t = v.t;
      if (!born) born = t || 0.001;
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
            var th = leafAngle(lf, t, q);
            th = Math.atan2(Math.sin(th), Math.cos(th));
            var fx = lerp(q[0], q[2], lf.u);
            fallers.push({
              x: fx, y: lerp(q[1], q[3], lf.u), x0: fx, th0: th, th: th, g: lf.g, tone: lf.tone, size: lf.size,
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
      if (FEATURES.acorn && FEATURES.squirrel) updateBump(v, dt);
      updateOwl(v, t);
      updatePecker(v, t, dt);
      updateSquirrel(v, t, dt);
      updateBird(v, t, dt);
    }

    // Leaves point out along their twig, fanned to either side, and rustle.
    // 0 hangs straight down.
    function leafAngle(lf, t, q) {
      var out = Math.atan2(q[0] - q[2], q[3] - q[1]) + lf.fan;
      if (reduced) return out;
      return out + 0.07 * Math.sin(t * 1.6 + lf.phase) + 0.03 * Math.sin(t * 3.7 + lf.phase * 2) +
        shiver[lf.g] * 0.3 * Math.sin(t * 17 + lf.phase);
    }

    /* Owl: blinks, watches the cursor, tilts its head now and then. */
    function updateOwl(v, t) {
      if (!owl) return;
      var q = seg(v, owl.g, owl.d, owl.i);
      if (!q) return;
      var x = lerp(q[0], q[2], owl.u);
      var target = 0;
      if (v.ptr.inside && v.ptr.type === 'mouse') target = clamp((v.ptr.x - x) / 260, -1, 1);
      // Just landed, it looks along the tree at the others.
      if (flock && !target && flock.some(function (b) { return b.state !== 'away' && b.state !== 'rest'; })) target = -0.8;
      owl.look += (target - owl.look) * 0.06;
      if (t > owl.blinkAt + 0.16 && Math.random() < 0.004) owl.blinkAt = t;
      if (t > owl.nextTilt) {
        owl.tiltTo = Math.random() < 0.5 ? 0 : rand(-0.22, 0.22);
        owl.nextTilt = t + rand(3, 8);
      }
      owl.tilt += ((owl.tiltTo || 0) - owl.tilt) * 0.08;
    }

    /* Woodpecker (H21). It drums in one-second rolls of 18 or 19 strikes, taps
       slowly at the bark for food, and hitches up the limb: both feet let go at
       once, and it lands propped on its tail. */
    var LEAN = 0.3, DRUM_RATE = 18.5, TAP = 0.36;
    function updatePecker(v, t, dt) {
      var p = pecker;
      if (!p || arriving('pecker')) return;
      if (p.hopT < 1) {
        p.hopT = Math.min(1, p.hopT + dt / 0.2);
        p.at = lerp(p.hopFrom, p.hopTo, ease(p.hopT));
      }
      if (p.act === 'hitch' && p.hopT >= 1 && t > p.nextHop && t < p.until) {
        // Up, with pauses. At the top it backs down the same way, tail first.
        if (p.at > 0.83) p.up = false;
        if (p.at < 0.58) p.up = true;
        p.hopFrom = p.at; p.hopTo = p.at + (p.up ? 0.05 : -0.035); p.hopT = 0;
        p.nextHop = t + rand(0.32, 0.6);
      }
      if (p.act && t > p.until) { p.act = ''; p.next = t + rand(1.8, 5); }
      if (!p.act && t > p.next) {
        var dice = Math.random();
        p.act = p.want || (dice < 0.3 ? 'drum' : dice < 0.65 ? 'tap' : 'hitch');
        p.want = ''; p.from = t; p.nextHop = t;
        p.until = t + (p.act === 'drum' ? 0.22 + rand(0.8, 1.05) : p.act === 'tap' ? TAP * Math.floor(rand(3, 7)) : rand(1, 2));
      }
    }

    // How far it's leaning back from the bark. At 0.2 its bill touches.
    function peckerLean(p, t) {
      var u = t - p.from;
      if (p.act === 'drum') {
        // A short draw back, then a blur of small strikes.
        if (u < 0.22) return lerp(LEAN, 0.36, ease(u / 0.22));
        return 0.2 + 0.075 * Math.abs(Math.sin((u - 0.22) * Math.PI * DRUM_RATE));
      }
      if (p.act === 'tap') {
        // The whole body swings from the hips: slow back, quick in.
        var c = (u % TAP) / TAP;
        return c < 0.6 ? lerp(0.24, 0.46, ease(c / 0.6)) : c < 0.76 ? lerp(0.46, 0.2, (c - 0.6) / 0.16) : lerp(0.2, 0.24, (c - 0.76) / 0.24);
      }
      return LEAN + (p.hopT < 1 ? -0.12 * Math.sin(p.hopT * Math.PI) : 0);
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

    // Where a twig is this frame and which way it points, rustle included.
    var stamp = 0;
    function aim(tw, row, lf, t) {
      var o = lf.i * 4, xy = row.xy;
      tw.seen = stamp;
      tw.x0 = xy[o]; tw.y0 = xy[o + 1]; tw.ex = xy[o + 2] - xy[o]; tw.ey = xy[o + 3] - xy[o + 1];
      var l = Math.sqrt(tw.ex * tw.ex + tw.ey * tw.ey) || 1, ux = tw.ex / l, uy = tw.ey / l;
      var a = reduced ? 0 : 0.07 * Math.sin(t * 1.6 + lf.phase) + 0.03 * Math.sin(t * 3.7 + lf.phase * 2);
      if (!reduced && shiver[lf.g] > 0.01) a += shiver[lf.g] * 0.3 * Math.sin(t * 17 + lf.phase);
      var c = Math.cos(a), s = Math.sin(a);
      tw.dx = ux * c - uy * s; tw.dy = uy * c + ux * s;
    }

    // Where one section's leaves are, for finding a way to fly between them.
    // Worked out when it's asked for, not every frame.
    function where(v, g) {
      v.leaves.length = 0;
      if (need) return;
      stamp++;
      leaves.forEach(function (lf) {
        var row = v.buckets[g][lf.d], tw = lf.twig;
        if (lf.g !== g || lf.gone || lf.grow <= 0 || !row || lf.i >= row.n) return;
        if (tw.seen !== stamp) aim(tw, row, lf, reduced ? 0 : v.t);
        var len = L * 0.66 * lf.size;
        v.leaves.push(tw.x0 + tw.ex * lf.u + (tw.dx * lf.cos - tw.dy * lf.sin) * len * 0.36,
          tw.y0 + tw.ey * lf.u + (tw.dy * lf.cos + tw.dx * lf.sin) * len * 0.36 - len / 2, len, g);
      });
    }

    // Three tones of the section's color: shaded, plain and lit.
    function tone(c, k) {
      return k === 1 ? c : k === 2 ? lighten(c, 0.09) : [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7].map(Math.round);
    }
    // A plump, plain oval, a little out from where it's attached. (dx, dy) is
    // the way it points.
    function oval(ctx, x, y, dx, dy, len) {
      var ax = x - dx * len * 0.14, ay = y - dy * len * 0.14, bx = x + dx * len * 0.86, by = y + dy * len * 0.86;
      var wx = -dy * len * 0.314, wy = dx * len * 0.314;
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(ax + wx, ay + wy, bx + wx, by + wy, bx, by);
      ctx.bezierCurveTo(bx - wx, by - wy, ax - wx, ay - wy, ax, ay);
    }

    function over(ctx, v) {
      if (need) return;
      var t = reduced ? 0 : v.t;
      var anyHover = v.hover >= 0;

      // Leaves on the tree.
      // One path per section and tone, shaded ones underneath, so a full crown
      // costs fifteen fills a frame.
      stamp++;
      for (var g = 0; g < v.SECTIONS; g++) {
        var near = Math.max(v.prox[g], v.hl[g]);
        var a = v.vis[g] * (0.88 + 0.12 * near) * (v.dive && g !== v.into ? v.away : 1);
        if (!a) continue;
        var c = lighten(col.leaf[g], 0.14 * near + 0.1 * v.hl[g]);
        ctx.globalAlpha = a;
        for (var k = 0; k < 3; k++) {
          ctx.beginPath();
          var some = sorted[g] ? sorted[g][k] : [], size = L * 0.66 * (1 + 0.08 * v.hl[g]);
          for (var n = 0; n < some.length; n++) {
            var lf = some[n];
            if (lf.gone || lf.grow <= 0) continue;
            var tw = lf.twig, row = v.buckets[g][lf.d];
            if (!row || lf.i >= row.n) continue;
            if (tw.seen !== stamp) aim(tw, row, lf, t);
            var len = size * lf.size * (lf.grow < 1 ? ease(lf.grow) : 1);
            // The twig's direction turned by the leaf's place in the fan.
            var dx = tw.dx * lf.cos - tw.dy * lf.sin, dy = tw.dy * lf.cos + tw.dx * lf.sin;
            var x = tw.x0 + tw.ex * lf.u, y = tw.y0 + tw.ey * lf.u;
            oval(ctx, x, y, dx, dy, len);
          }
          ctx.fillStyle = rgba(tone(c, k), 1);
          ctx.fill();
        }
      }

      // Falling and fallen leaves.
      if (!v.dive) fallers.forEach(function (p) {
        ctx.globalAlpha = 0.92 * p.a;
        ctx.fillStyle = rgba(tone(col.leaf[p.g], p.tone), 1);
        ctx.beginPath();
        oval(ctx, p.x, p.y, -Math.sin(p.th), Math.cos(p.th), L * 0.72 * p.size);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Flying into a branch (X7): the leaves come along, the animals don't.
      var here = 1 - (v.dive || 0) / 0.7;
      if (here <= 0) return;
      ctx.globalAlpha = (anyHover ? 0.55 : 1) * here;
      drawOwl(ctx, v, t);
      drawSquirrel(ctx, v, t);
      drawBird(ctx, v, t);
      drawFeeder(ctx, v, t);
      if (FEATURES.acorn && FEATURES.squirrel && !reduced) { drawTreeAcorn(ctx, v, t); drawStash(ctx, v, t); }
      if (flock) flock.forEach(function (b) { if (b.x != null) PAINT[b.kind](ctx, b, t); });
      drawPecker(ctx, v, t);
      ctx.globalAlpha = 1;
    }

    // A small glass bottle upside down in a red dish, with a yellow flower on
    // each side to drink from. The sugar water is clear, as it should be.
    function drawFeeder(ctx, v, t) {
      var h = P && hanging(v);
      if (!h) return;
      var z = feederSize(), bird = flock && flock.filter(function (b) { return b.kind === 'hummer' && b.state === 'perch'; })[0];
      ctx.save();
      ctx.translate(h.x, h.y); ctx.rotate(h.th); ctx.scale(z, z);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = '#94816c'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, WIRE - 1); ctx.stroke();
      fill(ctx, FEEDER.glass, 'rgba(206, 220, 214, 0.26)');
      fill(ctx, FEEDER.water, 'rgba(236, 228, 200, 0.34)');
      if (bird && bird.sip > 0.6) {
        // A bubble goes up as it drinks.
        var u = (t * 0.8) % 1;
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.55 * (1 - u)).toFixed(2) + ')';
        circle(ctx, 0.8 + Math.sin(u * 9) * 0.5, 33 - u * 10, 0.8);
      }
      ctx.strokeStyle = 'rgba(150, 164, 156, 0.85)'; ctx.lineWidth = 0.8; ctx.stroke(FEEDER.glass);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)'; ctx.beginPath(); ctx.moveTo(-3.4, 20.5); ctx.lineTo(-3.4, 29); ctx.stroke();
      fill(ctx, FEEDER.cap, '#a34a3b');
      fill(ctx, FEEDER.dish, '#a34a3b');
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)'; ctx.fillRect(-9.6, 38.6, 19.2, 0.9);
      [-6.5, 6.5].forEach(function (x) { ctx.fillStyle = '#d9b25a'; circle(ctx, x, 34.6, 1.9); ctx.fillStyle = '#6d3a26'; circle(ctx, x, 34.4, 0.7); });
      ctx.restore();
    }

    function drawOwl(ctx, v, t) {
      if (!owl || !OWL || arriving('owl')) return;
      var q = seg(v, owl.g, owl.d, owl.i);
      if (!q) return;
      var x = lerp(q[0], q[2], owl.u), y = lerp(q[1], q[3], owl.u);
      var bw = v.widthFor(q[4], owl.g);
      ctx.save();
      ctx.translate(x, y - bw * 0.42);
      var since = owl.landed ? t - owl.landed : 9, from = owl.from;
      if (since < 1.4 && from) {
        // Down, wings still wide; then it turns to face you, folds them away
        // and shakes its feathers into place.
        var turn = ease(since / 0.6), shut = ease((since - 0.12) / 0.55);
        var shake = since > 0.85 ? 0.035 * Math.sin((since - 0.85) * 38) * (1 - ease((since - 0.85) / 0.5)) : 0;
        ctx.rotate(shake);
        paintOwl(ctx, t, { pitch: lerp(from.pitch, 1.571, ease(since / 0.45)), yaw: lerp(0.75, 1.571, turn), wing: shut < 1 ? between(from, { arm: 0, hand: -0.1, armBack: 1.25, handBack: 1.5, twist: 0, len: 0.42 }, shut) : null, shut: ease((since - 0.4) / 0.25), fan: 1 - shut, air: 1 - shut });
      } else paintOwl(ctx, t);
      ctx.restore();
    }

    function owlSize() { return FEATURES.arrival ? Math.max(0.84, K) * 1.2 : K * 1.05; }

    // A great horned owl, feet at the origin. Sitting, it faces you. In the air
    // (o) it has a pitch, 0 level to 1.57 upright, and a yaw, 0 side on to 1.57
    // facing you, and its head stays level whatever the body does.
    function paintOwl(ctx, t, o) {
      var s = owlSize(), coat = '#6b5846', dark = '#4a3b2f', buff = '#b59d7e', rust = '#b0754a';
      o = o || { pitch: 1.571, yaw: 1.571, shut: 1, fan: 0, air: 0 };
      var roll = o.pitch - 1.571, side = -Math.cos(o.yaw), w = o.wing, front = o.yaw > 1;
      ctx.save();
      ctx.scale(s, s);
      if (w) { wing(-1); if (front) wing(1); }
      ctx.save();
      ctx.translate(0, -11); ctx.rotate(roll); ctx.translate(0, 11);
      // The tail: short, and fanned wide to brake.
      ctx.save();
      ctx.translate(0, -3); ctx.scale(1 + 0.9 * o.fan, 1 + 0.45 * o.air); ctx.translate(0, 3);
      fill(ctx, OWL.tail, dark);
      ctx.strokeStyle = buff; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(-3.3, 2.2); ctx.lineTo(3.3, 2.2); ctx.moveTo(-3.4, 4.2); ctx.lineTo(3.4, 4.2); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.scale(1 - 0.2 * o.air, 1);
      fill(ctx, OWL.body, coat);
      ctx.save();
      ctx.clip(OWL.body);
      ctx.translate(side * 5, 0);
      fill(ctx, OWL.belly, buff);
      ctx.strokeStyle = coat; ctx.lineWidth = 0.75; ctx.stroke(OWL.marks);
      fill(ctx, OWL.bib, '#efe7d8');
      ctx.restore();
      if (o.shut > 0) {
        var was = ctx.globalAlpha;
        ctx.globalAlpha = was * o.shut;
        fill(ctx, OWL.wingL, dark); fill(ctx, OWL.wingR, dark);
        ctx.globalAlpha = was;
      }
      ctx.restore();
      // Feathered feet: tucked in the air, swung forward to land.
      if (o.air < 1 || o.fan > 0.5) {
        ctx.save();
        if (o.fan > 0.5 && o.air === 1) { ctx.translate(0, -1); ctx.rotate(-roll); ctx.scale(1, (o.fan - 0.5) * 4); ctx.translate(-3 * o.fan, 1); }
        ctx.strokeStyle = '#cdb793'; ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.stroke(OWL.feet);
        ctx.restore();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(14 * Math.sin(roll), -11 - 14 * Math.cos(roll));
      ctx.rotate(owl.tilt * (1 - o.air));
      ctx.translate(0, 25);
      // The ear tufts lie back in flight.
      ctx.save();
      ctx.translate(0, -29.5); ctx.transform(1, 0, -0.5 * o.air, 1 - 0.6 * o.air, 0, 0); ctx.translate(0, 29.5);
      fill(ctx, OWL.tufts, dark);
      ctx.restore();
      fill(ctx, OWL.head, coat);
      ctx.save();
      ctx.clip(OWL.head);
      // The face, turned with the head: rusty discs with a dark edge.
      var hx = side * 5 + owl.look * 1.4 * (1 + side), squash = 1 + side * 0.35;
      ctx.translate(hx, 0); ctx.scale(squash, 1);
      ctx.fillStyle = dark; circle(ctx, -3.3, -25, 4.3); circle(ctx, 3.3, -25, 4.3);
      ctx.fillStyle = rust; circle(ctx, -3.2, -25, 3.6); circle(ctx, 3.2, -25, 3.6);
      // Pale brows running down to the bill.
      ctx.strokeStyle = '#e2d3b8'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-4.6, -28.8); ctx.quadraticCurveTo(-1.4, -27.4, -0.5, -23.6); ctx.moveTo(4.6, -28.8); ctx.quadraticCurveTo(1.4, -27.4, 0.5, -23.6); ctx.stroke();
      if (t - owl.blinkAt >= 0 && t - owl.blinkAt < 0.16) {
        ctx.strokeStyle = dark; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-4.8, -25); ctx.lineTo(-1.6, -25); ctx.moveTo(1.6, -25); ctx.lineTo(4.8, -25); ctx.stroke();
      } else {
        var gaze = owl.look * 0.7 * (1 + side) + side * 0.8;
        ctx.fillStyle = '#eebc48'; circle(ctx, -3.2, -25, 2.15); circle(ctx, 3.2, -25, 2.15);
        ctx.fillStyle = '#1a120c'; circle(ctx, -3.2 + gaze, -25, 1.15); circle(ctx, 3.2 + gaze, -25, 1.15);
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; circle(ctx, -3.6 + gaze, -25.5, 0.35); circle(ctx, 2.8 + gaze, -25.5, 0.35);
      }
      ctx.restore();
      ctx.fillStyle = '#3b332c';
      ctx.beginPath(); ctx.moveTo(side * 6.4 - 1 + owl.look * 1.4 * (1 + side), -23.8); ctx.lineTo(side * 6.4 + 1 + owl.look * 1.4 * (1 + side), -23.8); ctx.lineTo(side * 7.4 + owl.look * 1.4 * (1 + side), -20.8); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (w && !front) wing(1);
      ctx.restore();

      // A wing in the round, to scale: a spread of twice its length and very
      // broad. World axes: x the way it's facing, y up, z toward you side on.
      function wing(near) {
        var cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), SE = lerp(0.42, 0.15, ease((o.pitch - 0.3) / 1)), CE = Math.sqrt(1 - SE * SE);
        function world(q) { return [q[0] * cp - q[1] * sp, q[0] * sp + q[1] * cp, q[2] * near]; }
        function see(q) {
          var g = world(q), toward = g[0] * sy + g[2] * cy;
          return [-(g[0] * cy - g[2] * sy), -11 - (g[1] * CE - toward * SE)];
        }
        function reach(from, len, high, back) {
          return [from[0] - Math.sin(back) * len, from[1] + Math.cos(back) * Math.sin(high) * len, from[2] + Math.cos(back) * Math.cos(high) * len];
        }
        function behind(q, chord, turn) { return [q[0] - Math.cos(turn) * chord, q[1] - Math.sin(turn) * chord, q[2]]; }
        function mix(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }
        var S = [6.5, 3, 4], W = reach(S, 16 * w.len, w.arm, w.armBack), T = reach(W, 21 * w.len, w.hand, w.handBack), H = [(W[0] + T[0]) / 2 + 1, (W[1] + T[1]) / 2, (W[2] + T[2]) / 2];
        var a = see(S), b = see(W), h = see(H), c = see(T);
        var a2 = see(behind(S, 13, w.twist * 0.2)), b2 = see(behind(W, 14, w.twist * 0.6)), h2 = see(behind(H, 13, w.twist * 0.8)), c2 = see(behind(T, 8, w.twist));
        // Which side of it you see: brown above, pale below.
        var u = world([W[0] - S[0] + (T[0] - W[0]) * 0.5, W[1] - S[1] + (T[1] - W[1]) * 0.5, W[2] - S[2] + (T[2] - W[2]) * 0.5]), f = [cp, sp, 0];
        var n = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]];
        var top = near * (n[0] * sy * CE + n[1] * SE + n[2] * cy * CE) > 0;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(lerp(a[0], b[0], 0.6), lerp(a[1], b[1], 0.6), b[0], b[1]);
        ctx.quadraticCurveTo(h[0], h[1], c[0], c[1]);
        // The round end, then soft bulges, a feather each, back to the body.
        var edge = [mix(c, c2, 1), mix(c2, h2, 0.5), h2, mix(h2, b2, 0.5), b2, mix(b2, a2, 0.5), a2], last = c;
        edge.forEach(function (q, i) {
          var m = mix(last, q, 0.5), out = i ? 0.16 : 0.34, dx = q[0] - last[0], dy = q[1] - last[1], lead = i > 3 ? mix(a, b, 0.5) : h;
          var sign = (dx * (lead[1] - last[1]) - dy * (lead[0] - last[0])) > 0 ? 1 : -1;
          ctx.quadraticCurveTo(m[0] + dy * out * sign, m[1] - dx * out * sign, q[0], q[1]);
          last = q;
        });
        ctx.closePath();
        ctx.fillStyle = top ? (near > 0 ? '#665342' : '#594838') : (near > 0 ? '#a8927a' : '#97836c'); ctx.fill();
        // Barred along its length, and a soft pale fringe behind.
        ctx.strokeStyle = top ? 'rgba(181, 157, 126, 0.55)' : 'rgba(90, 72, 56, 0.55)'; ctx.lineWidth = 0.8; ctx.lineCap = 'round';
        ctx.beginPath();
        [0.42, 0.62, 0.82].forEach(function (d) {
          var p0 = mix(a, a2, d), p1 = mix(b, b2, d), p2 = mix(h, h2, d), p3 = mix(c, c2, d);
          ctx.moveTo(lerp(p0[0], p1[0], 0.35), lerp(p0[1], p1[1], 0.35)); ctx.lineTo(p1[0], p1[1]); ctx.quadraticCurveTo(p2[0], p2[1], lerp(p2[0], p3[0], 0.75), lerp(p2[1], p3[1], 0.75));
        });
        ctx.stroke();
      }
    }

    function drawPecker(ctx, v, t) {
      if (!pecker || !PECKER || arriving('pecker')) return;
      var tr = bark(v);
      if (!tr) return;
      var p = pecker, z = peckerSize();
      var x = lerp(tr.x1, tr.x2, p.at) + tr.w / 2 * p.side, y = lerp(tr.y1, tr.y2, p.at);
      var hop = p.hopT < 1 ? Math.sin(p.hopT * Math.PI) : 0, since = t - p.landed;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(tr.x2 - tr.x1, tr.y1 - tr.y2));
      ctx.scale(z * p.side, z);
      ctx.translate(hop * 1.5, 0);
      // Between jobs it looks about.
      var look = p.act || reduced ? 0 : 0.22 * Math.sin(t * 0.8) * ease((Math.sin(t * 0.53) - 0.2) / 0.3);
      paintPecker(ctx, reduced ? LEAN : peckerLean(p, t), look, since < 0.2 ? between(stroke({ phase: p.phase, brake: 1, push: 0 }), SHUT, ease(since / 0.2)) : null, true);
      ctx.restore();
    }

    function peckerSize() { return Math.max(0.84, K) * 1.75; }

    // A male red-bellied woodpecker: red from bill to nape, a zebra back, pale
    // below. lean tips the whole bird back from the bark, head turns the head
    // (1.4 points the bill straight on, for flying), w opens the wings.
    function paintPecker(ctx, lean, head, w, feet) {
      var pale = '#cdc2b0', dark = '#2a2623', white = '#ece4d6';
      ctx.save();
      if (feet) { ctx.strokeStyle = '#7d7468'; ctx.lineWidth = 0.55; ctx.lineCap = 'round'; ctx.stroke(PECKER.feet); }
      ctx.rotate(lean);
      if (w) wing(-1);
      // The stiff tail stays put against the bark while the body swings.
      ctx.save();
      if (feet) { ctx.translate(3, 1.6); ctx.rotate((LEAN - lean) * 0.8); ctx.translate(-3, -1.6); }
      fill(ctx, PECKER.tail, dark);
      ctx.strokeStyle = white; ctx.lineWidth = 0.5; ctx.stroke(PECKER.tailBars);
      ctx.restore();
      fill(ctx, PECKER.body, pale);
      fill(ctx, PECKER.blush, 'rgba(190, 92, 70, 0.45)');   // the red belly, such as it is
      ctx.save();
      ctx.clip(PECKER.mantle);
      ctx.fillStyle = dark; ctx.fillRect(0, -12, 10, 22);
      ctx.strokeStyle = white; ctx.lineWidth = 0.62; ctx.lineCap = 'butt';
      ctx.beginPath();
      for (var y = -9.4; y < 6; y += 1.5) { ctx.moveTo(2.6, y + 0.5); ctx.quadraticCurveTo(5.4, y - 0.3, 8.2, y + 0.9); }
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(3.8, -10.2); ctx.rotate(head); ctx.translate(-3.8, 10.2);
      fill(ctx, PECKER.beak, '#5a5148');
      fill(ctx, PECKER.head, pale);
      fill(ctx, PECKER.cap, '#c63f2c');
      ctx.fillStyle = '#1a100c'; circle(ctx, 2.7, -12.3, 0.6);
      ctx.restore();
      if (w) wing(1);
      ctx.restore();

      // The same jointed wing as the tern's, but short, broad and round-ended.
      function wing(side) {
        var CA = 0.955, SA = 0.296, CE = 0.976, SE = 0.218;
        function see(q) {
          var z = q[2] * side, toward = q[0] * SA + z * CA;
          return [4.6 + q[1] * CE - toward * SE, -7.4 - (q[0] * CA - z * SA)];
        }
        function reach(from, len, high, back) {
          return [from[0] - Math.sin(back) * len, from[1] + Math.cos(back) * Math.sin(high) * len, from[2] + Math.cos(back) * Math.cos(high) * len];
        }
        function behind(q, chord, turn) { return [q[0] - Math.cos(turn) * chord, q[1] - Math.sin(turn) * chord, q[2]]; }
        function mix(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }
        var S = [0.5, 0, 1], W = reach(S, 8.5, w.arm, w.armBack), T = reach(W, 11.5, w.hand, w.handBack);
        var a = see(S), b = see(W), c = see(T), a2 = see(behind(S, 7.4, w.twist * 0.2)), b2 = see(behind(W, 7.6, w.twist * 0.6)), c2 = see(behind(T, 4.4, w.twist));
        var top = Math.sin(0.218 - side * w.hand) > 0;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.bezierCurveTo(lerp(b[0], c[0], 0.6), lerp(b[1], c[1], 0.6), c[0], c[1], lerp(c[0], c2[0], 0.5), lerp(c[1], c2[1], 0.5));
        ctx.bezierCurveTo(c2[0], c2[1], lerp(c2[0], b2[0], 0.4), lerp(c2[1], b2[1], 0.4), b2[0], b2[1]);
        ctx.lineTo(a2[0], a2[1]); ctx.closePath();
        ctx.fillStyle = top ? dark : '#8f8678'; ctx.fill();
        // Barred across, inside and out.
        ctx.strokeStyle = top ? white : '#c9beac'; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
        ctx.beginPath();
        [[a, a2, b, b2, 0.35], [a, a2, b, b2, 0.7], [b, b2, c, c2, 0.05], [b, b2, c, c2, 0.36], [b, b2, c, c2, 0.66]].forEach(function (n) {
          var f = mix(n[0], n[2], n[4]), g = mix(n[1], n[3], n[4]), h = mix(f, g, 0.18), i = mix(f, g, 0.88);
          ctx.moveTo(h[0], h[1]); ctx.lineTo(i[0], i[1]);
        });
        ctx.stroke();
      }
    }

    function drawSquirrel(ctx, v, t) {
      var s = squirrel;
      if (!s || s.state === 'away' || !SQUIRREL) return;
      var k = K * 1.2;
      ctx.save();
      ctx.globalAlpha *= clamp(s.a == null ? 1 : s.a, 0, 1);
      ctx.translate(s.x, s.y);
      var bob = 0, stretch = 1, tailSw = 0;
      if (s.pose === 'run') { bob = -Math.abs(Math.sin(s.phase)) * 2.2; stretch = 1 + 0.08 * Math.sin(s.phase * 2); tailSw = 0.14 * Math.sin(s.phase) - 0.7; }
      if (s.pose === 'climb') {
        // On the bark, belly in, head up (or down when descending).
        // Feet toward the trunk, nose up the bark (or down it).
        var side = pond ? -pond.side : -1, up = s.face < 0;
        ctx.rotate(side * Math.PI / 2);
        ctx.scale(k * (up ? -side : side), k);
        bob = -Math.abs(Math.sin(s.phase)) * 1.6; tailSw = 0.1 * Math.sin(s.phase) - 0.5;
      } else {
        ctx.scale(k * (s.face || 1), k);
      }
      if (s.pose === 'sit') {
        tailSw = 0.25 * Math.max(0, Math.sin((t - s.t0) * 5)) * (t - s.t0 < 1 ? 1 : 0);
        ctx.rotate(-0.55);
        ctx.translate(2, 1);
      }
      paintSquirrel(ctx, bob, stretch, tailSw);
      ctx.restore();
    }

    // A black squirrel, the kind all over southern Ontario: an eastern gray in its
    // black coat. No pale belly, no ear tufts, and in the light the black is
    // really a very dark brown, rustier in the tail. By night the coat is drawn
    // a little lighter, with a soft sheen, so it shows against the dark (H19).
    function paintSquirrel(ctx, bob, stretch, tailSw, paw) {
      var night = col.ground[0] + col.ground[1] + col.ground[2] < 380;
      var coat = night ? '#51463f' : '#2c2623', dark = night ? '#463b34' : '#231e1b', rust = night ? '#5c4637' : '#3d2d25';
      var sheen = night ? 'rgba(196, 176, 154, 0.5)' : 'rgba(150, 128, 108, 0.5)';
      ctx.save();
      ctx.translate(0, bob);
      ctx.scale(stretch, 1 / stretch);
      ctx.lineCap = 'round';
      ctx.save(); ctx.translate(-4, -5); ctx.rotate(tailSw); ctx.translate(4, 5);
      fill(ctx, SQUIRREL.tail, dark);
      ctx.strokeStyle = rust; ctx.lineWidth = 2.2; ctx.stroke(SQUIRREL.tailCore);
      ctx.strokeStyle = sheen; ctx.lineWidth = 0.6; ctx.stroke(SQUIRREL.tailEdge);
      ctx.restore();
      fill(ctx, SQUIRREL.body, coat);
      fill(ctx, SQUIRREL.belly, rust);
      fill(ctx, SQUIRREL.haunch, dark);
      fill(ctx, SQUIRREL.ear, dark);
      fill(ctx, SQUIRREL.head, coat);
      // Light along its back and brow.
      ctx.strokeStyle = sheen; ctx.lineWidth = 0.6; ctx.stroke(SQUIRREL.back);
      ctx.fillStyle = '#0d0907'; circle(ctx, 7.7, -8.5, 0.85); circle(ctx, 10.4, -7.1, 0.5);
      ctx.fillStyle = 'rgba(255, 246, 230, 0.9)'; circle(ctx, 7.95, -8.8, 0.28);
      ctx.strokeStyle = dark; ctx.lineWidth = 1;
      ctx.stroke(SQUIRREL.legB);
      if (paw) { ctx.translate(3.4, -3); ctx.rotate(paw - 0.5); ctx.translate(-3.4, 3); }
      ctx.stroke(SQUIRREL.legF);
      ctx.restore();
    }

    function drawBird(ctx, v, t) {
      var b = bird;
      if (!b || b.state === 'away' || b.x == null) return;
      paintBird(ctx, b, t, K * 0.75, '#dccbb2');
    }

    // The Library's bird, visiting.
    function paintBird(ctx, b, t, k, breast) {
      if (!BIRD) return;
      var back = '#7d6450';
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(k * (b.face || 1), k);
      if (b.fly && b.tilt) { ctx.translate(0, -12); ctx.rotate(b.tilt); ctx.translate(0, 12); }
      ctx.translate(-20, -30);
      var flick = b.flick && t - b.flick < 0.18 ? -0.35 : 0;
      ctx.save(); ctx.translate(10.5, 18); ctx.rotate(flick); ctx.translate(-10.5, -18); fill(ctx, BIRD.tail, '#5e4a3a'); ctx.restore();
      if (!b.fly) { ctx.strokeStyle = '#6b5444'; ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.stroke(BIRD.legs); }
      ctx.fillStyle = back;
      ctx.beginPath(); ctx.ellipse(19, 18, 10, 7, 0, 0, 6.283); ctx.fill();
      fill(ctx, BIRD.belly, breast);
      ctx.fillStyle = back; circle(ctx, 27.4, 11.6, 5.6);
      fill(ctx, BIRD.cap, '#4f3d30');
      fill(ctx, BIRD.throat, breast);
      fill(ctx, BIRD.beak, '#c9973f');
      if (!(b.blink && t - b.blink < 0.12)) { ctx.fillStyle = '#1d1510'; circle(ctx, 29.6, 10.6, 1.15); }
      ctx.save();
      if (b.fly) { ctx.translate(15, 15); ctx.rotate(b.wing > 0.5 ? -1.1 : -0.15); ctx.translate(-15, -15); }
      fill(ctx, BIRD.wing, '#614c3c');
      ctx.strokeStyle = '#cdb79a'; ctx.lineWidth = 0.9; ctx.stroke(BIRD.bars);
      ctx.restore();
      ctx.restore();
    }

    /* The arrival's animals ----------------------------------------------- */

    // Move to the animal, feet at the origin, facing the way it's going, with a
    // little squash as it lands.
    function stand(ctx, b, t, k, mid) {
      ctx.translate(b.x, b.y);
      ctx.scale(k * b.face, k);
      if (b.fly && b.tilt) { ctx.translate(0, -mid); ctx.rotate(b.tilt); ctx.translate(0, mid); }
      var since = b.landed && !b.fly ? t - b.landed : 1;
      if (since < 0.26) { var sq = 0.2 * Math.sin(since / 0.26 * Math.PI); ctx.scale(1 + sq * 0.6, 1 - sq); }
    }

    // The two that land in the crown are small and muted, so they sit in the
    // leaves instead of on top of them (H16).
    var PAINT = {
      tern: function (ctx, b, t) {
        if (!TERN) return;
        var bill = '#b8643f', edge = 'rgba(70, 86, 94, 0.35)';
        var since = b.fly ? 0 : t - b.landed, shut = b.fly ? 0 : ease((since - 0.3) / 0.35), open = b.fly || shut < 1;
        var w = null, bob = 0, fan = b.fly ? 0.25 * b.push + b.brake : 1 - ease(since / 0.4);
        if (b.fly) {
          w = stroke(b);
          if (b.state === 'out') w = between(SHUT, w, ease((t - b.t0) / 0.16));   // opening as it springs off
          // The wings only hold it up on the way down, so the body sinks and
          // rises a little with each beat: about g over the square of the rate.
          bob = 2.6 * Math.sin(b.phase) * (1 - 0.5 * b.brake);
        } else if (open) {
          // Wings held high for a moment after it lands, then folded away.
          w = shut > 0 ? between(RAISED, SHUT, shut) : between(stroke(b), RAISED, ease(since / 0.2));
        }
        ctx.save();
        stand(ctx, b, t, birdSize() * 0.74, 10);
        ctx.translate(0, bob);
        // Still reared back as its feet touch, then it levels out.
        if (open && !b.fly) { ctx.translate(0, -10); ctx.rotate((b.reared || 0) * (1 - ease(since / 0.32))); ctx.translate(0, 10); }
        if (open) wing(-1);
        // The tail: closed to two streamers in flight, fanned to brake.
        ctx.beginPath();
        ctx.moveTo(-8, -9.6); ctx.lineTo(-31 + 4 * fan, -11.4 - 5 * fan);
        ctx.quadraticCurveTo(-20, -9, -17 - 5 * fan, -8);
        ctx.quadraticCurveTo(-20, -6.8, -30 + 4 * fan, -5.6 + 4 * fan);
        ctx.lineTo(-8, -6); ctx.closePath();
        ctx.fillStyle = '#c9c8c0'; ctx.fill();
        ctx.strokeStyle = edge; ctx.lineWidth = 0.5; ctx.stroke();
        // Legs tucked away in flight, reaching for the twig to land.
        if (!b.fly || b.brake > 0.5) {
          ctx.save();
          if (b.fly) { ctx.translate(1, -5); ctx.rotate(-b.tilt * 0.7); ctx.scale(1, (b.brake - 0.5) * 2); ctx.translate(-1, 5); }
          ctx.strokeStyle = bill; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.stroke(TERN.legs);
          ctx.restore();
        }
        fill(ctx, TERN.body, '#d6d3c9');
        ctx.strokeStyle = edge; ctx.lineWidth = 0.5; ctx.stroke(TERN.body);
        // The head stays level and steady while the body moves under it.
        ctx.save();
        ctx.translate(12, -14 - bob * 0.7);
        if (b.fly) ctx.rotate(-b.tilt * 0.6);
        ctx.translate(-12, 14);
        ctx.fillStyle = '#d6d3c9'; circle(ctx, 13.4, -15, 4.1);
        fill(ctx, TERN.cap, '#3d3b39');
        fill(ctx, TERN.bill, bill);
        if (!(b.blink && t - b.blink < 0.12)) { ctx.fillStyle = '#d6d3c9'; circle(ctx, 14.9, -16.7, 0.45); }
        ctx.restore();
        if (open) wing(1);
        else { fill(ctx, TERN.folded, '#a0a5a3'); fill(ctx, TERN.tip, '#646766'); }
        ctx.restore();

        // One wing in three dimensions, side 1 nearer you and -1 beyond: an arm
        // from the shoulder to the wrist and a longer hand out to the tip. To
        // scale with the body, a tern's wings span more than twice its length.
        // Seen from the side, a touch from in front and above.
        function wing(side) {
          var ARM = 24, HAND = 37, CA = 0.955, SA = 0.296, CE = 0.976, SE = 0.218;
          function see(x, y, z) {
            z *= side;
            var toward = x * SA + z * CA;
            return [3 + x * CA - z * SA, -12.5 - (y * CE - toward * SE)];
          }
          function reach(from, len, high, back) {
            return [from[0] - Math.sin(back) * len, from[1] + Math.cos(back) * Math.sin(high) * len, from[2] + Math.cos(back) * Math.cos(high) * len];
          }
          function behind(p, chord, turn) { return [p[0] - Math.cos(turn) * chord, p[1] - Math.sin(turn) * chord, p[2]]; }
          var S = [4, 0, 2], W = reach(S, ARM, w.arm, w.armBack), T = reach(W, HAND, w.hand, w.handBack);
          var M = [(W[0] + T[0]) / 2 + 1.4, (W[1] + T[1]) / 2, (W[2] + T[2]) / 2];
          var s0 = see.apply(0, S), w0 = see.apply(0, W), t0 = see.apply(0, T), m0 = see.apply(0, M);
          var s1 = see.apply(0, behind(S, 13, w.twist * 0.2)), w1 = see.apply(0, behind(W, 11, w.twist * 0.6)), m1 = see.apply(0, behind(M, 8, w.twist));
          // Gray above, pale below, depending on which side of it faces you.
          var tint = function (high) { return Math.sin(0.218 - side * high) > 0 ? (side > 0 ? '#adb2af' : '#9ca19f') : (side > 0 ? '#cfcfc7' : '#bdbeb7'); };
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(w0[0], w0[1]); ctx.quadraticCurveTo(m0[0], m0[1], t0[0], t0[1]);
          ctx.quadraticCurveTo(m1[0], m1[1], w1[0], w1[1]); ctx.closePath();
          ctx.fillStyle = tint(w.hand); ctx.fill();
          ctx.strokeStyle = edge; ctx.lineWidth = 0.5; ctx.stroke();
          // The thin dark line along the back of the flight feathers.
          ctx.beginPath(); ctx.moveTo(t0[0], t0[1]); ctx.quadraticCurveTo(m1[0], m1[1], w1[0], w1[1]);
          ctx.strokeStyle = 'rgba(72, 76, 76, 0.7)'; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(s0[0], s0[1]); ctx.lineTo(w0[0], w0[1]); ctx.lineTo(w1[0], w1[1]); ctx.lineTo(s1[0], s1[1]); ctx.closePath();
          ctx.fillStyle = tint(w.arm); ctx.fill();
        }
      },

      hummer: function (ctx, b, t) {
        if (!HUMMER) return;
        ctx.save();
        stand(ctx, b, t, birdSize() * 0.66, 8);
        fill(ctx, HUMMER.tail, '#3f5b4c');
        if (!b.fly) { ctx.strokeStyle = '#4a423a'; ctx.lineWidth = 0.8; ctx.stroke(HUMMER.legs); }
        fill(ctx, HUMMER.body, '#5b8068');
        fill(ctx, HUMMER.belly, '#cdc6b2');
        ctx.fillStyle = '#5b8068'; circle(ctx, 7.6, -13.6, 3.7);
        fill(ctx, HUMMER.throat, rgba(tone(col.leaf[1], 0), 1));   // its throat is Training's apricot
        ctx.strokeStyle = '#857565'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(10.8, -14); ctx.quadraticCurveTo(16, -15, 21.5, -14.2); ctx.stroke();
        if (!(b.blink && t - b.blink < 0.12)) { ctx.fillStyle = '#14100c'; circle(ctx, 8.8, -14.4, 0.85); }
        if (b.fly) {
          // Too fast to see: two soft fans, flickering.
          var fl = Math.sin(t * 70);
          ctx.fillStyle = 'rgba(190, 204, 192, 0.32)';
          ctx.save(); ctx.translate(2, -11); ctx.rotate(-1.15 + fl * 0.22);
          ctx.beginPath(); ctx.ellipse(9.5, 0, 10, 3.4, 0, 0, 6.283); ctx.fill(); ctx.restore();
          ctx.save(); ctx.translate(1, -11); ctx.rotate(-2.1 - fl * 0.22);
          ctx.beginPath(); ctx.ellipse(9.5, 0, 10, 3.4, 0, 0, 6.283); ctx.fill(); ctx.restore();
        } else fill(ctx, HUMMER.folded, '#435549');
        ctx.restore();
      },

      pecker: function (ctx, b, t) {
        if (!PECKER) return;
        var z = peckerSize(), up = ease((b.roll + 1.5) / (1.5 + LEAN));   // 0 level, 1 upright
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(z, z);
        paintPecker(ctx, b.roll, lerp(1.4, 0, up), b.fold > 0.95 ? null : between(stroke(b), SHUT, b.fold), b.brake > 0.7);
        ctx.restore();
      },

      owl: function (ctx, b, t) {
        if (!owl || !OWL) return;
        ctx.save();
        ctx.translate(b.x, b.y + (b.bob || 0) * owlSize());
        paintOwl(ctx, t, { pitch: b.pitch, yaw: b.yaw, wing: b.wing, shut: 0, fan: b.brake, air: 1 });
        ctx.restore();
      },

      squirrel: function (ctx, b, t) {
        if (!SQUIRREL) return;
        var k = squirrelSize(), sit = b.pose === 'sit', u = t - (b.t1 || 0), picking = b.state === 'pick' && !b.has;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(sit && b.state !== 'look' ? 0 : b.th);
        ctx.scale(k, k * b.flip);
        if (sit) {
          // Up on its haunches. Picking, it leans in and tugs.
          var tug = picking ? 0.2 * ease(u / 0.4) - (u > 0.5 ? 0.09 * Math.abs(Math.sin(u * 13)) : 0) : 0;
          ctx.rotate(-0.55 + tug); ctx.translate(2, 1);
          var flick = Math.sin(t * 0.9) > 0.93 ? 0.16 * Math.sin(t * 24) : 0;
          paintSquirrel(ctx, 0, 1, 0.12 * Math.sin(t * 1.7) + flick);
        } else if (b.pose === 'dig') {
          var pat = u > DIG * 0.45;
          ctx.rotate(pat ? 0.2 + 0.07 * Math.sin(t * 15) : 0.32);
          paintSquirrel(ctx, 0, 1, 0.1 * Math.sin(t * 9) + 0.1, pat ? 0 : 0.7 * Math.sin(t * 34));
        } else {
          paintSquirrel(ctx, -Math.abs(Math.sin(b.phase)) * 2.2, 1 + 0.08 * Math.sin(b.phase * 2), 0.14 * Math.sin(b.phase) - 0.7);   // tail out behind
        }
        // The acorn: in its paws when it sits, nibbled now and then, otherwise in its mouth.
        if (b.has) {
          var nib = sit && t % 3 < 1.1 ? Math.abs(Math.sin(t * 14)) * 0.7 : 0;
          ctx.translate(sit ? 9.6 - nib * 0.3 : 11.8, sit ? -3.6 - nib : -6.2);
          ctx.rotate(sit ? 0.75 : 1.3);
          paintAcorn(ctx);
        }
        ctx.restore();
      }
    };

    function paintAcorn(ctx) {
      ctx.fillStyle = '#c98f45'; ctx.beginPath(); ctx.ellipse(0, 1.3, 2, 2.7, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#6d4a2a'; ctx.beginPath(); ctx.ellipse(0, -0.5, 2.5, 1.5, 0, 0, 6.283); ctx.fill();
      ctx.fillRect(-0.35, -3, 0.7, 1.6);
    }

    // The acorn on its twig, waiting to be picked; another grows in later.
    function drawTreeAcorn(ctx, v, t) {
      var b = flock && flock.filter(function (o) { return o.kind === 'squirrel'; })[0], way = b && wayIn(v);
      if (!way || !SQUIRREL) return;
      var grown = b.picked ? ease((t - b.picked - 14) / 5) : 1;
      if (!grown) return;
      // Just where its paws will be when it sits up and leans in.
      var at = way.pts[way.pts.length - 1], z = squirrelSize(), lean = -0.35;
      var th = Math.atan2(way.on[1] - at[1], way.on[0] - at[0]), off = at[2] / 2;
      var x = at[0] + Math.sin(th) * off + (Math.cos(lean) * 13 + Math.sin(-lean) * -3) * z;
      var y = at[1] - Math.cos(th) * off + (Math.sin(lean) * 13 + Math.cos(lean) * -3) * z;
      // A short stalk from the branch, bending over with the weight.
      var len = Math.hypot(way.on[0] - at[0], way.on[1] - at[1]) || 1, f = clamp((x - at[0]) / (way.on[0] - at[0] || 1), 0, 1.05);
      var rx = lerp(at[0], way.on[0], f), ry = lerp(at[1], way.on[1], f);
      ctx.save();
      ctx.strokeStyle = rgba(col.leaf[2], 1); ctx.lineWidth = 1.1 * K; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.quadraticCurveTo(rx + 3 * K, Math.min(ry, y) - 9 * K, x, y - 3 * z); ctx.stroke();
      ctx.translate(x, y); ctx.rotate(0.06 * Math.sin(t * 1.4)); ctx.scale(z * grown, z * grown);
      paintAcorn(ctx);
      ctx.restore();
    }

    // The bump, its soil, and the acorn when it's been dug up.
    function drawStash(ctx, v, t) {
      var night = col.ground[0] + col.ground[1] + col.ground[2] < 380, c = night ? '#6b4e38' : '#9a7450', z = Math.max(0.84, K);
      var h = stash.h, x = stash.x, y = v.oy, since = t - stash.nudge;
      if (h > 0.02) {
        // Something under there: it stirs when you point at it.
        var stir = since < 0.7 && stash.state === 'buried' ? (1 - since / 0.7) * Math.sin(since * 26) : 0;
        var w = 13.5 * z * (0.75 + 0.25 * h), top = 6.4 * z * h * (1 + 0.16 * Math.abs(stir));
        ctx.save();
        ctx.translate(x + stir * 1.2 * z, y + 0.5);
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.moveTo(-w, 0); ctx.bezierCurveTo(-w * 0.55, -1, -w * 0.5, -top * 1.3, 0, -top * 1.3); ctx.bezierCurveTo(w * 0.5, -top * 1.3, w * 0.55, -1, w, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = night ? 'rgba(214, 184, 150, 0.4)' : 'rgba(70, 44, 24, 0.35)';
        [[-6, 0.35], [1.5, 0.8], [6.5, 0.3], [-1.5, 0.3]].forEach(function (d) { circle(ctx, d[0] * z, -top * d[1], 0.75 * z); });
        ctx.restore();
      }
      ctx.fillStyle = c;
      soil.forEach(function (s) { ctx.globalAlpha = 1 - ease((s.age - 0.9) / 0.5); circle(ctx, s.x, s.y, s.r); });
      ctx.globalAlpha = 1;
      if (stash.state === 'out') {
        // Up, over, a small bounce, and still.
        var u = t - stash.at, k = squirrelSize(), up = u < 0.62 ? 4 * 46 * (u / 0.62) * (1 - u / 0.62) : u < 0.86 ? 4 * 7 * ((u - 0.62) / 0.24) * (1 - (u - 0.62) / 0.24) : 0;
        var side = v.ox > x ? 1 : -1, go = Math.min(1, u / 0.86);
        ctx.save();
        ctx.translate(x + side * 5 * z * go, y - up * z - lerp(2, 4.4, go) * k * 0.8);
        ctx.rotate(side * (6.283 * ease(u / 0.62) + 1.25 * ease(u / 0.86)));
        ctx.scale(k, k); paintAcorn(ctx);
        ctx.restore();
      }
    }

    function fill(ctx, path, c) { ctx.fillStyle = c; ctx.fill(path); }
    function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }

    this.reset = function () { need = true; };
    this.colors = readColors;
    this.update = update;
    this.under = under;
    this.over = over;
    // How far from the trunk the squirrel digs. The stump keeps clear of it.
    function acornReach(W) { return clamp(W * 0.13, 58, 165); }
    this.acornReach = acornReach;
    this.where = where;
    this.busy = function () { return false; };
  }

  global.GroveLife = Life;
})(window);
