/*
 * grove.js: the homepage tree, used as the site's navigation.
 *
 * One fractal tree. The trunk is Family: what everything grows from. It splits
 * three ways. The middle branch is Projects, rising up the center. The left
 * branch splits into Travel and Training, the right into Kitchen and Library.
 * Above the first forks every branch splits in two, out to the tips.
 *
 *   - As the cursor gets close, the nearest part leans toward it and brightens.
 *   - Hovering a part lights it (green if it links somewhere), dims the rest,
 *     and shows its name. Clicking goes there.
 *   - On touch, the first tap shows the name, the second follows it.
 *   - The whole tree sways a little, as if in wind.
 *
 * Carried over from the original Processing sketch:
 *   - length ratio 0.67 per generation, recursion while len > a stopping length
 *   - two unequal turn angles at every fork, so the tree is never symmetric
 *     (the trunk's three-way split is uneven too)
 *
 * Different on purpose:
 *   - the shape is fixed (seeded), so every section keeps its place
 *   - prefers-reduced-motion: no sway and no lean; brightening and hover still work
 *
 * Markup it expects:
 *   <canvas id="grove" data-trunk="Family" data-trunk-note="...">
 *   <nav class="limbs"> with five <a data-note="..."> in left-to-right order.
 *     A link without href is a section that isn't built yet.
 *   <a class="tag" id="tag"><span class="tag-name"></span><span class="tag-note"></span></a>
 *
 * Colors come from CSS custom properties: --tree, --tree-rest, --accent, --ground-line.
 * No dependencies.
 */
(function (global) {
  'use strict';

  var RATIO = 0.67;
  var TRUNK = 100;       // trunk length, in tree units
  var MAX_DEPTH = 13;
  var TURN_L = 0.44;     // the two unequal offsets at every fork
  var TURN_R = 0.37;
  var JITTER = 0.08;     // small fixed per-branch wobble, so it reads as grown, not stamped
  var SEED = 47;

  // The trunk's three-way split: the angle of each first branch (radians from
  // straight up, positive is clockwise) and its length relative to the usual
  // 0.67. Uneven on purpose, like the rest of the tree.
  var FORK = [-0.6, 0.03, 0.56];
  var FORK_LEN = [1.08, 1, 1.1];

  // Each section is the part of the tree above one branch. A branch is named by
  // its generation (trunk = 0) and its position across that generation, counted
  // from the left. The three first branches are 0, 1, 2; above them each branch
  // p splits into 2p and 2p + 1. So Projects is the whole middle branch (1, 1),
  // and the side branches split into Travel (2, 0) and Training (2, 1) on the
  // left, Kitchen (2, 4) and Library (2, 5) on the right. Order matches
  // nav.limbs, left to right.
  //
  // grow scales a section's branches; lean turns where it starts (radians,
  // positive is clockwise). The side pairs lean outward, the inner ones most,
  // so they fan out and leave the middle of the crown to Projects, which
  // grows a touch longer so it stands just above the rest.
  var SECTIONS = [
    { depth: 2, path: 0, grow: 1.02, lean: -0.08 },  // Travel
    { depth: 2, path: 1, grow: 1.02, lean: -0.28 },  // Training
    { depth: 1, path: 1, grow: 1.09 },               // Projects
    { depth: 2, path: 4, grow: 1.02, lean: 0.28 },   // Kitchen
    { depth: 2, path: 5, grow: 1.02, lean: 0.08 }    // Library
  ];
  // The side branches each carry two sections. They aren't Family: each lights
  // with whichever of its two sections is lit, and isn't a target of its own.
  var STEMS = [
    { path: 0, owners: [0, 1] },
    { path: 2, owners: [3, 4] }
  ];
  var TRUNK_SHOW = 0.48; // drawn trunk height relative to the length the crown grows from

  // Each section grows with its own habit, so the crown reads as five limbs of
  // one tree rather than one fractal stamped five times. l / r are the two
  // turn angles at every fork, ratio the length kept per generation, and curl
  // bends each generation toward straight up (positive) or lets it droop
  // (negative). Order matches SECTIONS.
  var SHAPES = [
    { l: 0.45, r: 0.37, ratio: 0.685, curl: 0.28 },  // Travel: reaches out a little wider
    { l: 0.40, r: 0.35, ratio: 0.68, curl: 0.22 },   // Training: tighter and more upright
    { l: 0.41, r: 0.39, ratio: 0.69, curl: 0.12 },   // Projects: tallest, near-even
    { l: 0.36, r: 0.42, ratio: 0.68, curl: 0.22 },   // Kitchen: Training's mirror, not its copy
    { l: 0.37, r: 0.46, ratio: 0.685, curl: 0.27 }   // Library: Travel's mirror, a touch looser
  ];
  var LEN_JITTER = 0.07; // per-branch length wobble, fixed by seed


  var TRUNK_G = SECTIONS.length;   // group index for Family
  var ROOTS_G = TRUNK_G + 1;       // roots draw separately but behave as Family
  var STEM_G = ROOTS_G + 1;        // the first stem's group; the second follows
  var GROUPS = STEM_G + STEMS.length;

  // Roots sprawl out along the ground, from nearly flat on each side to straight
  // down. Angles are from straight down; children never turn back above ground.
  var ROOTS = [-1.28, -0.7, -0.1, 0.52, 1.2];
  var ROOT_REACH = [1, 0.78, 0.9, 0.72, 0.96]; // uneven, like real roots
  var ROOT_LEN = 32;
  var ROOT_RATIO = 0.66;
  var ROOT_DEPTH = 6;
  var ROOT_LIMIT = 1.4;

  var REST_ALPHA = 0.8;  // resting branches are slightly see-through; nearness brings them up

  function stemAt(d, p) {
    if (d !== 1) return -1;
    for (var i = 0; i < STEMS.length; i++) if (STEMS[i].path === p) return STEM_G + i;
    return -1;
  }

  function sectionAt(d, p) {
    for (var i = 0; i < SECTIONS.length; i++) {
      if (SECTIONS[i].depth === d && SECTIONS[i].path === p) return i;
    }
    return -1;
  }

  // Fixed per-branch wobble in [-JITTER, JITTER].
  function jitter(d, p) {
    var x = Math.sin(d * 127.1 + p * 311.7 + SEED * 74.7) * 43758.5453;
    return (x - Math.floor(x) - 0.5) * 2 * JITTER;
  }

  function hexToRgb(hex) {
    hex = String(hex || '').trim().replace('#', '');
    if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
    if (hex.length !== 6) return null;
    var n = parseInt(hex, 16);
    if (isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function cssColor(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return hexToRgb(v) || hexToRgb(fallback);
  }

  function reducedMotion() {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function segDist2(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var l = dx * dx + dy * dy;
    var u = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    var ex = x1 + u * dx - px, ey = y1 + u * dy - py;
    return ex * ex + ey * ey;
  }

  function mix(a, b, k) {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  function rgb(c) {
    return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  }

  function Grove(canvas, nav, tag, life) {
    var ctx = canvas.getContext('2d');
    var reduced = reducedMotion();

    // Sections come from the nav, so the links live in the HTML.
    var links = Array.prototype.slice.call(nav.querySelectorAll('a'), 0, SECTIONS.length);
    var items = links.map(function (a) {
      return {
        name: a.textContent.trim(),
        note: a.getAttribute('data-note') || '',
        href: a.getAttribute('href')
      };
    });
    items[TRUNK_G] = {
      name: canvas.getAttribute('data-trunk') || 'Family',
      note: canvas.getAttribute('data-trunk-note') || '',
      href: null
    };

    var inkBright, inkRest, accent, groundLine;
    function readColors() {
      inkBright = cssColor('--tree', '#ffffff');
      inkRest = cssColor('--tree-rest', '#bdbab2');
      accent = cssColor('--accent', '#ff5c2b');
      groundLine = rgb(cssColor('--ground-line', '#1f1f22'));
    }
    readColors();
    // Light/dark switch (shared/theme.js): pick up the new colors and redraw.
    document.addEventListener('themechange', function () { readColors(); if (life && life.colors) life.colors(); request(); });

    // Where each group starts, in generations.
    var start = [];
    SECTIONS.forEach(function (s, i) { start[i] = s.depth; });
    start[TRUNK_G] = 0;
    start[ROOTS_G] = 0;
    STEMS.forEach(function (st, i) { start[STEM_G + i] = 1; });

    // Segment buckets: one per group per generation. Within a group every segment
    // in a generation has the same length, so each bucket strokes as one path.
    var buckets = [];
    var g, d;
    for (g = 0; g < GROUPS; g++) {
      buckets[g] = [];
      for (d = 0; d <= MAX_DEPTH; d++) {
        var cap = g === ROOTS_G ? (d <= ROOT_DEPTH ? ROOTS.length << d : 0)
          : g === TRUNK_G ? (d === 0 ? 1 : 0)
          : g >= STEM_G ? (d === 1 ? 1 : 0)
          : d >= start[g] ? 1 << (d - start[g]) : 0;
        buckets[g][d] = { xy: new Float32Array(Math.max(cap, 1) * 4), n: 0, len: 0 };
      }
    }

    var box = [], cen = [], dist = [], base = [];
    var hl = [], vis = [], prox = [], pull = [];
    for (g = 0; g < GROUPS; g++) {
      box[g] = [0, 0, 0, 0];
      cen[g] = [0, 0, 0];
      base[g] = [0, 0, 0];
      dist[g] = Infinity;
      hl[g] = 0; vis[g] = 1; prox[g] = 0; pull[g] = 0;
    }

    var W = 0, H = 0, scale = 1, ox = 0, oy = 0;
    var baseStop = 2.5, stop = baseStop;
    var hover = -1, how = 'none'; // 'mouse' follows the cursor, 'anchor' sits on the branch
    var ptr = { x: 0, y: 0, inside: false, type: 'mouse', moved: false };
    var raf = null;
    var explored = false;

    function sway(t, d, node) {
      if (reduced) return 0;
      var gust = 0.7 + 0.3 * Math.sin(t * 0.23 + 1.1);
      var bend = 0.009 * gust * Math.sin(t * 0.85 + d * 0.32);
      var k = d / MAX_DEPTH;
      var flutter = 0.035 * k * k * Math.sin(t * 2.6 + (node % 61) * 1.9 + d);
      return bend + flutter;
    }

    /* Walk the whole tree once. emit(group, depth, x1, y1, x2, y2, len).
       pulls: per-section lean toward the cursor, or null.
       bases: if given, filled with each section's starting point and angle. */
    function grow(t, s, x0, y0, stopLen, pulls, bases, emit) {
      var trunkAng = reduced ? 0 : 0.004 * Math.sin(t * 0.6);

      (function branch(x, y, len, ang, d, p, g) {
        if (g === TRUNK_G || g >= STEM_G) {
          var sec = sectionAt(d, p);
          if (sec >= 0) {
            g = sec;
            len *= SECTIONS[sec].grow;
            ang += SECTIONS[sec].lean || 0;
            if (bases) { bases[sec][0] = x; bases[sec][1] = y; bases[sec][2] = ang; }
            if (pulls) ang += pulls[sec];
          } else if (g === TRUNK_G) {
            var st = stemAt(d, p);
            if (st >= 0) g = st;
          }
        }
        var x2 = x + Math.sin(ang) * len;
        var y2 = y - Math.cos(ang) * len;
        emit(g, d, x, y, x2, y2, len);
        if (len > stopLen && d < MAX_DEPTH) {
          // Inside a section each generation bends a little further, so the
          // part curves toward the cursor rather than swinging stiffly.
          var bend = sway(t, d + 1, p) + (pulls && g < TRUNK_G ? pulls[g] * 0.22 : 0);
          if (d === 0) {
            // The trunk splits three ways. It's drawn shorter than the length
            // the crown grows from.
            for (var k = 0; k < 3; k++) {
              branch(x2, y2, TRUNK * s * RATIO * FORK_LEN[k], ang + FORK[k] + jitter(1, k) + bend, 1, k, g);
            }
            return;
          }
          var sh = g < TRUNK_G ? SHAPES[g] : null;
          var ratio = sh ? sh.ratio : RATIO;
          var tl = sh ? sh.l : TURN_L, tr = sh ? sh.r : TURN_R;
          // Curl pulls a branch back toward vertical, harder the further it has
          // turned, so the outer limbs arc over instead of curling under.
          var wrapped = Math.atan2(Math.sin(ang), Math.cos(ang));
          var c = sh ? -sh.curl * wrapped * Math.min(1, (d - 1) / 4) : 0;
          var nl = len * ratio * (1 + jitter(d + 40, p * 2) * LEN_JITTER / JITTER);
          var nr = len * ratio * (1 + jitter(d + 40, p * 2 + 1) * LEN_JITTER / JITTER);
          branch(x2, y2, nl, ang - tl + c + jitter(d + 1, p * 2) + bend, d + 1, p * 2, g);
          branch(x2, y2, nr, ang + tr + c + jitter(d + 1, p * 2 + 1) + bend, d + 1, p * 2 + 1, g);
        }
      })(x0, y0, TRUNK * s * TRUNK_SHOW, trunkAng, 0, 0, TRUNK_G);

      ROOTS.forEach(function (r, i) {
        (function root(x, y, len, ang, d, p) {
          var x2 = x + Math.sin(ang) * len;
          var y2 = y - Math.cos(ang) * len;
          emit(ROOTS_G, d, x, y, x2, y2, len);
          if (len > stopLen * 1.5 && d < ROOT_DEPTH) {
            var a1 = clamp(ang + 0.44 + 2.5 * jitter(d + 20, p * 2 + i * 977), Math.PI - ROOT_LIMIT, Math.PI + ROOT_LIMIT);
            var a2 = clamp(ang - 0.5 + 2.5 * jitter(d + 20, p * 2 + 1 + i * 977), Math.PI - ROOT_LIMIT, Math.PI + ROOT_LIMIT);
            root(x2, y2, len * ROOT_RATIO, a1, d + 1, p * 2);
            root(x2, y2, len * ROOT_RATIO, a2, d + 1, p * 2 + 1);
          }
        })(x0, y0, ROOT_LEN * s * ROOT_REACH[i], Math.PI + r, 0, 0);
      });
    }

    /* Scale and place the tree so it fills the viewport, ground near the bottom. */
    function fit() {
      if (life && life.reset) life.reset();
      var dpr = global.devicePixelRatio || 1;
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      var tips = [];
      grow(0, 1, 0, 0, 0.8, null, null, function (g, d, x1, y1, x2, y2) {
        minX = Math.min(minX, x1, x2); maxX = Math.max(maxX, x1, x2);
        minY = Math.min(minY, y1, y2); maxY = Math.max(maxY, y1, y2);
        tips.push(x2, y2);
      });
      var bw = maxX - minX, bh = maxY - minY;
      var bottomPad = Math.max(18, H * 0.035);
      var padX = Math.max(12, W * 0.04);
      function place(topPad) {
        // A little sideways overflow is fine on narrow screens; a tiny tree is not.
        scale = Math.min((H - topPad - bottomPad) / bh, ((W - padX * 2) / bw) * 1.1);
        ox = W / 2 - ((minX + maxX) / 2) * scale;
        oy = H - bottomPad - maxY * scale;
      }
      place(Math.max(116, H * 0.15));
      // If the crown would grow into the name and the few lines under it,
      // drop the tree below them instead.
      var sign = document.querySelector('.masthead .sign');
      if (sign) {
        var r = sign.getBoundingClientRect(), m = 18;
        for (var i = 0; i < tips.length; i += 2) {
          var px = ox + tips[i] * scale, py = oy + tips[i + 1] * scale;
          if (px < r.right + m && py < r.bottom + m) {
            place(Math.max(116, H * 0.15, r.bottom + m));
            break;
          }
        }
      }
      request();
    }

    function widthFor(len, g) {
      var trunkPx = TRUNK * scale;
      var maxW = clamp(trunkPx * 0.08, 5, 18);
      var w = maxW * Math.pow(len / trunkPx, 1.15);
      if (g === ROOTS_G) w *= 1.6;
      return w < 0.6 ? 0.6 : w;
    }

    function build(t) {
      var g, d;
      for (g = 0; g < GROUPS; g++) {
        for (d = 0; d <= MAX_DEPTH; d++) buckets[g][d].n = 0;
        var b0 = box[g]; b0[0] = b0[1] = Infinity; b0[2] = b0[3] = -Infinity;
        cen[g][0] = cen[g][1] = cen[g][2] = 0;
      }
      grow(t, scale, ox, oy, stop, reduced ? null : pull, base, function (g, d, x1, y1, x2, y2, len) {
        var b = buckets[g][d];
        var i = b.n * 4;
        if (i + 3 >= b.xy.length) return;
        b.xy[i] = x1; b.xy[i + 1] = y1; b.xy[i + 2] = x2; b.xy[i + 3] = y2;
        b.n++;
        b.len = len;
        var bx = box[g];
        if (x1 < bx[0]) bx[0] = x1; if (x2 < bx[0]) bx[0] = x2;
        if (y1 < bx[1]) bx[1] = y1; if (y2 < bx[1]) bx[1] = y2;
        if (x1 > bx[2]) bx[2] = x1; if (x2 > bx[2]) bx[2] = x2;
        if (y1 > bx[3]) bx[3] = y1; if (y2 > bx[3]) bx[3] = y2;
        if (g === TRUNK_G || d <= start[g] + 3) {
          cen[g][0] += (x1 + x2) / 2; cen[g][1] += (y1 + y2) / 2; cen[g][2]++;
        }
      });
    }

    /* Distance from a point to each group's nearest branch edge (into dist[]),
       and the group under the point within tol, or -1. Roots count as Family. */
    function measure(px, py, tol, reach) {
      var best = -1, bestScore = tol;
      for (var g = 0; g < GROUPS; g++) {
        dist[g] = Infinity;
        if (g >= STEM_G) continue; // stems aren't targets of their own
        var bx = box[g];
        if (px < bx[0] - reach || px > bx[2] + reach || py < bx[1] - reach || py > bx[3] + reach) continue;
        var m = Infinity;
        for (var d = 0; d <= 10; d++) {
          var b = buckets[g][d];
          if (!b.n) continue;
          var half = widthFor(b.len, g) / 2;
          var xy = b.xy;
          for (var i = 0, n = b.n * 4; i < n; i += 4) {
            var s = Math.sqrt(segDist2(px, py, xy[i], xy[i + 1], xy[i + 2], xy[i + 3])) - half;
            if (s < m) m = s;
          }
        }
        dist[g] = m;
        if (m < bestScore) { bestScore = m; best = g; }
      }
      dist[TRUNK_G] = Math.min(dist[TRUNK_G], dist[ROOTS_G]);
      return best === ROOTS_G ? TRUNK_G : best;
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';

      // Ground line at the base of the trunk.
      ctx.globalAlpha = 1;
      ctx.strokeStyle = groundLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(oy) + 0.5);
      ctx.lineTo(W, Math.round(oy) + 0.5);
      ctx.stroke();

      if (life) life.under(ctx, view);

      for (var g = 0; g < GROUPS; g++) {
        var key = g === ROOTS_G ? TRUNK_G : g;
        var near, h, v;
        if (g >= STEM_G) {
          // Takes its look from whichever of its sections is nearest or lit.
          var owners = STEMS[g - STEM_G].owners;
          near = 0; h = 0; v = 0; key = owners[0];
          owners.forEach(function (o) {
            near = Math.max(near, prox[o], hl[o]);
            if (hl[o] > h) { h = hl[o]; key = o; }
            v = Math.max(v, vis[o]);
          });
        } else {
          near = Math.max(prox[key], hl[key]);
          h = hl[key];
          v = vis[key];
        }
        // Green only for parts that go somewhere; the rest just come up to full cream.
        var lit = items[key] && items[key].href ? accent : inkBright;
        ctx.strokeStyle = rgb(mix(mix(inkRest, inkBright, near), lit, h));
        var a = v * (REST_ALPHA + (1 - REST_ALPHA) * near);
        if (g === ROOTS_G) a *= 0.45 + 0.45 * near;
        ctx.globalAlpha = a;
        var thicken = 1 + 0.12 * near;
        for (var d = 0; d <= MAX_DEPTH; d++) {
          var b = buckets[g][d];
          if (!b.n) continue;
          ctx.lineWidth = widthFor(b.len, g) * thicken;
          ctx.beginPath();
          for (var i = 0, n = b.n * 4, xy = b.xy; i < n; i += 4) {
            ctx.moveTo(xy[i], xy[i + 1]);
            ctx.lineTo(xy[i + 2], xy[i + 3]);
          }
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (life) life.over(ctx, view);
      ctx.globalAlpha = 1;
    }

    /* What the scene layer (home/life.js) sees each frame: where the tree is,
       its segments, and how lit each part is. Read-only by convention. */
    var view = {
      W: 0, H: 0, scale: 1, ox: 0, oy: 0, t: 0, reduced: reduced,
      buckets: buckets, box: box, hl: hl, vis: vis, prox: prox,
      hover: -1, ptr: ptr, items: items,
      SECTIONS: SECTIONS.length, TRUNK_G: TRUNK_G, ROOTS_G: ROOTS_G, STEM_G: STEM_G,
      widthFor: function (len, g) { return widthFor(len, g); }
    };

    /* Label -------------------------------------------------------------- */

    var tagName = tag.querySelector('.tag-name');
    var tagNote = tag.querySelector('.tag-note');

    function setHover(g, mode) {
      var nextHow = g < 0 ? 'none' : mode;
      if (g === hover && nextHow === how) return;
      var changed = g !== hover;
      hover = g;
      how = nextHow;
      if (g < 0) {
        tag.hidden = true;
        canvas.style.cursor = '';
        return;
      }
      var it = items[g];
      tagName.textContent = it.name;
      tagNote.textContent = (g === TRUNK_G || it.href) ? it.note
        : (it.note ? it.note + ' · ' : '') + 'coming soon';
      tag.classList.toggle('is-link', !!it.href);
      tag.style.setProperty('--leaf', g < TRUNK_G ? 'var(--leaf-' + it.name.toLowerCase() + ', var(--accent))' : 'var(--ink)');
      tag.classList.toggle('is-anchored', how === 'anchor');
      if (it.href) tag.setAttribute('href', it.href);
      else tag.removeAttribute('href');
      tag.hidden = false;
      if (changed) {
        // Restart the settle-in animation for each new name.
        tag.classList.remove('pop');
        void tag.offsetWidth;
        tag.classList.add('pop');
      }
      canvas.style.cursor = it.href ? 'pointer' : 'default';
      if (!explored) {
        explored = true;
        document.documentElement.classList.add('has-explored');
      }
    }

    function placeTag() {
      if (hover < 0) return;
      var tw = tag.offsetWidth, th = tag.offsetHeight;
      var x, y;
      if (how === 'mouse') {
        x = ptr.x + 18;
        y = ptr.y + 20;
        if (x + tw > W - 8) x = ptr.x - tw - 14;
        if (y + th > H - 8) y = ptr.y - th - 14;
      } else {
        var c = cen[hover];
        x = (c[2] ? c[0] / c[2] : W / 2) - tw / 2;
        y = (c[2] ? c[1] / c[2] : H / 2) - th - 18;
      }
      x = clamp(x, 8, W - tw - 8);
      y = clamp(y, 8, H - th - 8);
      tag.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    }

    // Same tab by default; Cmd/Ctrl-click or middle-click opens a new tab, like a normal link.
    function go(g, newTab) {
      if (g < 0 || !items[g] || !items[g].href) return;
      if (newTab) global.open(items[g].href, '_blank', 'noopener');
      else global.location.href = items[g].href;
    }

    /* The hint on the tree: .limb-label[data-limb="Projects"] sits above that
       section's part of the crown and moves with it. Hidden while any part is
       hovered, since the hover label takes over, and for good once someone
       has explored (html.has-explored, in home.css). */
    var limbLabels = Array.prototype.map.call(document.querySelectorAll('.limb-label'), function (el) {
      var name = el.getAttribute('data-limb');
      for (var i = 0; i < SECTIONS.length; i++) if (items[i].name === name) return { el: el, g: i };
      return null;
    }).filter(Boolean);

    function placeLabels() {
      limbLabels.forEach(function (l) {
        var bx = box[l.g];
        if (!isFinite(bx[0])) return;
        // Centered over the top of the section, its arrow pointing down into it.
        var w = l.el.offsetWidth, h = l.el.offsetHeight;
        var x = (bx[0] + bx[2]) / 2 - w / 2, y = bx[1] - h - 10;
        // Never up into the name and the line under it.
        var sign = document.querySelector('.masthead .sign');
        if (sign) {
          var r = sign.getBoundingClientRect();
          if (x < r.right + 12 && y < r.bottom + 6) y = r.bottom + 6;
        }
        l.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
        l.el.classList.toggle('is-away', hover >= 0);
        l.el.classList.add('is-placed');
      });
    }

    /* Frame loop --------------------------------------------------------- */

    function request() {
      if (raf === null) raf = global.requestAnimationFrame(frame);
    }

    function frame(now) {
      raf = null;
      var started = global.performance ? performance.now() : 0;
      var t = reduced ? 0 : now / 1000;

      build(t);

      var reach = Math.max(80, Math.min(W, H) * 0.13); // how far away a part starts to notice
      var mouse = ptr.inside && ptr.type === 'mouse';
      var g;
      if (mouse) {
        var hit = measure(ptr.x, ptr.y, 10, reach);
        // A resting cursor shouldn't steal a part lit by keyboard focus.
        if (how !== 'anchor' || ptr.moved) setHover(hit, 'mouse');
        ptr.moved = false;
      } else {
        for (g = 0; g < GROUPS; g++) dist[g] = Infinity;
      }

      // Only the nearest section leans, so the crown never pulls apart.
      var nearest = -1;
      for (g = 0; g < TRUNK_G; g++) if (nearest < 0 || dist[g] < dist[nearest]) nearest = g;

      var settling = false;
      var k = reduced ? 1 : 0.18;
      for (g = 0; g < GROUPS; g++) {
        var tProx = clamp(1 - dist[g] / reach, 0, 1);
        tProx = tProx * tProx * (3 - 2 * tProx); // smoothstep, so it fades in gently
        var tHl = g === hover ? 1 : 0;
        var tVis = hover < 0 || g === hover ? 1 : 0.32;

        var tPull = 0;
        if (g === nearest && !reduced && tProx > 0) {
          var bx = base[g][0], by = base[g][1];
          var diff = Math.atan2(ptr.x - bx, by - ptr.y) - base[g][2];
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          tPull = clamp(diff, -0.6, 0.6) * 0.16 * tProx;
        }

        prox[g] += (tProx - prox[g]) * k;
        hl[g] += (tHl - hl[g]) * k;
        vis[g] += (tVis - vis[g]) * k;
        pull[g] += (tPull - pull[g]) * (reduced ? 1 : 0.08);
        if (Math.abs(tProx - prox[g]) > 0.003 || Math.abs(tHl - hl[g]) > 0.003 ||
            Math.abs(tVis - vis[g]) > 0.003) settling = true;
      }

      view.W = W; view.H = H; view.scale = scale; view.ox = ox; view.oy = oy;
      view.t = now / 1000; view.hover = hover;
      if (life) life.update(view);
      draw();
      placeTag();
      placeLabels();

      // If this device can't keep up, drop the finest twigs until it can.
      if (started) {
        var ms = performance.now() - started;
        if (ms > 18 && stop < 9) stop += 0.5;
        else if (ms < 6 && stop > baseStop) stop = Math.max(baseStop, stop - 0.25);
      }

      if (!reduced || settling || (life && life.busy())) request();
    }

    /* Input -------------------------------------------------------------- */

    function local(ev) {
      var r = canvas.getBoundingClientRect();
      return { x: ev.clientX - r.left, y: ev.clientY - r.top };
    }

    canvas.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'touch') { ptr.type = 'touch'; return; }
      var p = local(ev);
      ptr.x = p.x; ptr.y = p.y; ptr.inside = true; ptr.type = 'mouse'; ptr.moved = true;
      request();
    }, { passive: true });

    canvas.addEventListener('pointerleave', function (ev) {
      if (ev.pointerType === 'touch') return;
      ptr.inside = false;
      if (how === 'mouse') setHover(-1);
      request();
    });

    canvas.addEventListener('pointerdown', function (ev) {
      ptr.type = ev.pointerType === 'mouse' ? 'mouse' : 'touch';
    });

    canvas.addEventListener('click', function (ev) {
      var p = local(ev);
      var touch = ptr.type === 'touch';
      var g = measure(p.x, p.y, touch ? 18 : 10, 20);
      if (g < 0) { setHover(-1); request(); return; }
      if (touch && (g !== hover || how !== 'anchor')) {
        setHover(g, 'anchor');
        request();
        return;
      }
      go(g, ev.metaKey || ev.ctrlKey);
    });

    canvas.addEventListener('auxclick', function (ev) {
      if (ev.button !== 1) return;
      var p = local(ev);
      go(measure(p.x, p.y, 10, 20), true);
    });

    // Keyboard: the section links are visually hidden, so focusing one lights its part.
    links.forEach(function (a, i) {
      a.addEventListener('focus', function () { setHover(i, 'anchor'); request(); });
      a.addEventListener('blur', function () {
        if (hover === i && how === 'anchor') { setHover(-1); request(); }
      });
    });

    global.addEventListener('resize', fit);
    fit();
  }

  global.Grove = Grove;
})(window);
