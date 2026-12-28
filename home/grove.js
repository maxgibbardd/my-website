/*
 * grove.js: the homepage tree, used as the site's navigation.
 *
 * One fractal tree. The trunk is Family: what everything grows from. It splits
 * three ways. The middle branch is Projects, rising up the center. The left
 * branch splits into Travel and Training, the right into Kitchen and Library.
 * Above the first forks every branch splits in two, out to the tips.
 *
 *   - As the cursor gets close, the nearest part leans toward it and brightens.
 *   - Every section's name sits at its branch, faint, as a real link (H11).
 *   - Hovering a part, or its name, lights both and dims the rest. Clicking
 *     goes there.
 *   - On touch, one tap goes there (H12).
 *   - Picking a section flies into its branch, and coming back flies out (X7).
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
 *     The links are the names on the tree.
 *   <div class="tag" id="tag"><span class="tag-name"></span><span class="tag-note"></span></div>
 *     Family's hover label.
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

  var TOUCH_TOL = 22;    // a finger within this of a branch counts, so targets are 44px across (H12)
  var MOUSE_TOL = 10;
  var GREET_MS = 1100;   // how long a part stays lit when a bird lands on it (H13)

  // The dive (X7): picking a section flies into its branch.
  var DIVE_MS = 640;     // how long before the next page is asked for
  var DIVE_ZOOM = 16;    // how far in by then; it keeps going until the page comes
  var RISE_MS = 1100;    // coming back out
  var DIVE_AT = 0.36;    // how far down the screen the point it flies to ends up; the twigs hang below it
  var DIVE_DEPTH = 40;   // the usual rule (stop when a branch is too short to see) ends it long before this
  var REACH = 4.6;       // no branch's own crown reaches further than this many of its lengths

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

    // Each name lights in its section's leaf color, with its note under it.
    links.forEach(function (a, i) {
      var it = items[i];
      a.style.setProperty('--leaf', 'var(--leaf-' + it.name.toLowerCase() + ', var(--accent))');
      var note = document.createElement('span');
      note.className = 'limb-note';
      note.setAttribute('aria-hidden', 'true');
      note.textContent = it.href ? it.note : (it.note ? it.note + ' \u00b7 ' : '') + 'coming soon';
      a.appendChild(note);
    });

    var W = 0, H = 0, scale = 1, ox = 0, oy = 0;
    var secTips = []; // each section's branch ends at rest, for placing its name
    var baseStop = 2.5, stop = baseStop;
    var hover = -1, how = 'none'; // 'mouse' is over a branch, 'name' over a section's name, 'anchor' tapped or focused
    var ptr = { x: 0, y: 0, inside: false, type: 'mouse', moved: false };
    var raf = null;
    var dive = null;        // { g, from, to, ... } while flying into or out of a branch (X7)
    var greeted = []; // when each section was last greeted by a landing bird (H13)

    function sway(t, d, node) {
      if (reduced) return 0;
      var gust = 0.7 + 0.3 * Math.sin(t * 0.23 + 1.1);
      var bend = 0.009 * gust * Math.sin(t * 0.85 + d * 0.32);
      var k = Math.min(1, d / MAX_DEPTH);
      var flutter = 0.035 * k * k * Math.sin(t * 2.6 + (node % 61) * 1.9 + d);
      return bend + flutter;
    }

    /* Walk the whole tree once. emit(group, depth, x1, y1, x2, y2, len).
       pulls: per-section lean toward the cursor, or null.
       bases: if given, filled with each section's starting point and angle.
       walk(x, y, len, d, p): if given, says whether a branch is worth following,
       and lets the crown go on past MAX_DEPTH (the dive). No roots then. */
    function grow(t, s, x0, y0, stopLen, pulls, bases, emit, walk) {
      var deepest = walk ? DIVE_DEPTH : MAX_DEPTH;
      var trunkAng = reduced ? 0 : 0.004 * Math.sin(t * 0.6);

      (function branch(x, y, len, ang, d, p, g) {
        if (walk && !walk(x, y, len, d, p)) return;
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
        if (len > stopLen && d < deepest) {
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

      if (walk) return;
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
      secTips = SECTIONS.map(function () { return []; });
      grow(0, 1, 0, 0, 0.8, null, null, function (g, d, x1, y1, x2, y2) {
        minX = Math.min(minX, x1, x2); maxX = Math.max(maxX, x1, x2);
        minY = Math.min(minY, y1, y2); maxY = Math.max(maxY, y1, y2);
        tips.push(x2, y2);
        if (g < TRUNK_G) secTips[g].push(x2, y2);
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
      placeNames();
      request();
    }

    /* Put each section's name at the outer end of its branches (H11). Placed
       once per resize from the tree at rest, not every frame, so the names are
       still targets while the tree sways behind them. */
    function placeNames() {
      var hubX = ox, hubY = oy - TRUNK * scale * TRUNK_SHOW; // where the trunk splits
      var taken = Array.prototype.map.call(document.querySelectorAll('.masthead .sign, .masthead .elsewhere'), function (el) {
        var r = el.getBoundingClientRect();
        return [r.left, r.top, r.right, r.bottom];
      });
      // Projects first: it has the least choice of where to go.
      [2, 1, 3, 0, 4].forEach(function (i) {
        var a = links[i], pts = secTips[i], n = pts.length / 2;
        if (!a || !n) return;
        var cx = 0, cy = 0, k;
        for (k = 0; k < pts.length; k += 2) { cx += pts[k]; cy += pts[k + 1]; }
        cx = ox + cx / n * scale; cy = oy + cy / n * scale;
        var dl = Math.sqrt((cx - hubX) * (cx - hubX) + (cy - hubY) * (cy - hubY)) || 1;
        var dx = (cx - hubX) / dl, dy = (cy - hubY) / dl;
        // How far out the branches reach that way.
        var far = 0;
        for (k = 0; k < pts.length; k += 2) {
          far = Math.max(far, (ox + pts[k] * scale - hubX) * dx + (oy + pts[k + 1] * scale - hubY) * dy);
        }
        var w = a.offsetWidth, h = a.offsetHeight;
        var out = far + Math.abs(dx) * w / 2 + Math.abs(dy) * h / 2;
        var x = hubX + dx * out - w / 2;
        var y = hubY + dy * out - h / 2;
        if (i === 0 || i === SECTIONS.length - 1) {
          // The outermost two hang low, so their names go beside them, or
          // under them when the screen is too narrow for that.
          var l = Infinity, r = -Infinity, low = -Infinity;
          for (k = 0; k < pts.length; k += 2) {
            l = Math.min(l, ox + pts[k] * scale); r = Math.max(r, ox + pts[k] * scale);
            low = Math.max(low, oy + pts[k + 1] * scale);
          }
          x = i === 0 ? l - w - 4 : r + 4;
          y = cy - h / 2;
          if (x < 6 || x + w > W - 6) y = low + 8;
        }
        x = clamp(x, 6, W - w - 6);
        y = clamp(y, 6, H - h - 6);
        // Slide down past anything already there.
        for (var tries = 0; tries < 8; tries++) {
          var hit = null;
          for (k = 0; k < taken.length; k++) {
            var t = taken[k];
            if (x < t[2] + 4 && x + w > t[0] - 4 && y < t[3] + 4 && y + h > t[1] - 4) hit = t;
          }
          if (!hit) break;
          y = hit[3] + 5;
        }
        taken.push([x, y, x + w, y + h]);
        view.names[i] = [x, y, x + w, y + h];
        a.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
        // Keep the note under it on screen.
        var half = a.querySelector('.limb-note').offsetWidth / 2, mid = x + w / 2;
        var shift = Math.max(0, 6 + half - mid) - Math.max(0, mid + half - W + 6);
        a.style.setProperty('--note-shift', Math.round(shift) + 'px');
        a.classList.add('is-placed');
      });
    }

    function widthFor(len, g, least) {
      var trunkPx = TRUNK * scale;
      var maxW = clamp(trunkPx * 0.08, 5, 18);
      var w = maxW * Math.pow(len / trunkPx, 1.15);
      if (g === ROOTS_G) w *= 1.6;
      return Math.max(w, least || 0.6);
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
        var thicken = look(g);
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

    // Set the pen for one part of the tree, from how near and how lit it is.
    // Returns how much thicker it gets.
    function look(g) {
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
      return 1 + 0.12 * near;
    }

    /* The dive (X7) -------------------------------------------------------

       Every branch is a smaller copy of the whole tree, so a section can be
       flown into forever. The camera turns and zooms at once around one point: the
       limit of the section's branch, where following its forks left, right,
       left, right ends up. That path is a logarithmic spiral. The tree isn't
       enlarged like a picture. The same rule that grows it runs again every
       frame, and branches that were too short to draw become long enough, so
       new twigs keep growing in however deep it goes. */

    // The point to fly to, and the way the branch points when it gets there.
    function limit(g, t) {
      var s = SECTIONS[g], way = [], d, end = null, before = null;
      for (d = s.depth; d >= 0; d--) way[d] = d === s.depth ? s.path : way[d + 1] >> 1;
      way[0] = 0;
      for (d = s.depth + 1; d < 26; d++) way[d] = way[d - 1] * 2 + (d % 2);
      grow(t, scale, ox, oy, 0, reduced ? null : pull, null, function (g, d, x1, y1, x2, y2) {
        before = end; end = [x2, y2, Math.atan2(x2 - x1, y1 - y2)];
      }, function (x, y, len, d, p) { return way[d] === p; });
      return { x: end[0], y: end[1], ang: (end[2] + before[2]) / 2 };
    }

    // Depth is the logarithm of the zoom, so a steady speed looks steady however
    // deep it is. In: gathers speed, then holds it until the next page
    // is ready. Out: arrives fast and settles.
    function diveDepth(ms) {
      var full = Math.log(DIVE_ZOOM), k = ms / dive.ms;
      if (dive.out) { k = Math.min(1, k); return full * Math.pow(1 - k, 2.2); }
      return k < 1 ? full * k * k : full * (2 * k - 1);
    }

    function drawDive(now, t) {
      if (dive.warm > 0) { dive.warm--; dive.start = now; } // a new page's first frames are slow; don't skip ahead
      var depth = diveDepth(now - dive.start);
      view.dive = depth;
      if (dive.out && depth < 0.2) document.body.classList.remove('is-rising'); // near enough: names back, ready to pick
      var z = Math.exp(depth), k = Math.min(1, depth / Math.log(DIVE_ZOOM));
      var to = limit(dive.g, t);
      var turn = -to.ang * k;
      var sx = to.x + (W / 2 - to.x) * k, sy = to.y + (H * DIVE_AT - to.y) * k; // where that point is on screen
      var dpr = global.devicePixelRatio || 1;
      var cos = Math.cos(turn) * z, sin = Math.sin(turn) * z;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos,
        dpr * (sx - cos * to.x + sin * to.y), dpr * (sy - sin * to.x - cos * to.y));
      ctx.lineCap = 'round';

      // What the screen covers, as a circle in the tree's own coordinates.
      var mx = W / 2 - sx, my = H / 2 - sy;
      var cx = to.x + (mx * cos + my * sin) / (z * z), cy = to.y + (my * cos - mx * sin) / (z * z);
      var far = Math.sqrt(W * W + H * H) / 2 / z;

      ctx.globalAlpha = 1;
      ctx.strokeStyle = groundLine;
      ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.moveTo(-W, oy); ctx.lineTo(W * 2, oy); ctx.stroke();
      if (life) life.under(ctx, view);

      // Collected by part and generation, so each strokes once, as in draw().
      var paths = [], lens = [];
      var finest = stop * (1 + 0.8 * k); // coarser at speed, when nobody can see it
      grow(t, scale, ox, oy, finest / z, reduced ? null : pull, null, function (g, d, x1, y1, x2, y2, len) {
        var i = g * (DIVE_DEPTH + 1) + d;
        var p = paths[i] || (lens[i] = len, paths[i] = new Path2D());
        p.moveTo(x1, y1); p.lineTo(x2, y2);
      }, function (x, y, len, d) {
        if (d < 2) return true; // the trunk is drawn shorter than what grows from it
        var dx = x - cx, dy = y - cy, r = far + len * REACH;
        return dx * dx + dy * dy < r * r;
      });
      look(ROOTS_G);
      buckets[ROOTS_G].forEach(function (b) {
        if (!b.n) return;
        ctx.lineWidth = widthFor(b.len, ROOTS_G);
        ctx.beginPath();
        for (var i = 0; i < b.n * 4; i += 4) { ctx.moveTo(b.xy[i], b.xy[i + 1]); ctx.lineTo(b.xy[i + 2], b.xy[i + 3]); }
        ctx.stroke();
      });
      var pen = -1, thicken = 1;
      paths.forEach(function (p, i) {
        var g = Math.floor(i / (DIVE_DEPTH + 1));
        if (g !== pen) { thicken = look(g); pen = g; }
        ctx.lineWidth = widthFor(lens[i], g, 0.6 / z) * thicken;
        ctx.stroke(p);
      });
      ctx.globalAlpha = 1;
      if (life) life.over(ctx, view);
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // Fly into a section's branch, then go to its page.
    function enter(g) {
      if (dive && !dive.out) return;
      if (reduced) { global.location.href = items[g].href; return; }
      setHover(g, 'anchor');
      ptr.inside = false;
      // Picked while still pulling out of another: turn round from here.
      var from = Math.sqrt(Math.min(1, (view.dive || 0) / Math.log(DIVE_ZOOM)));
      dive = { g: g, start: global.performance.now() - from * DIVE_MS, ms: DIVE_MS, out: false };
      document.body.classList.add('is-diving');
      try { global.sessionStorage.setItem('dive', items[g].href); } catch (e) {}
      // On a timer, not a frame, so a slow device still gets there on time.
      setTimeout(function () { global.location.href = items[g].href; }, DIVE_MS);
      request();
    }

    // Come back out of the branch this page was reached from. Anything else
    // that isn't on the tree just gets the tree.
    // url: that page, undefined if the browser won't say, null if there wasn't one.
    this.leave = function (url) {
      var g = -1;
      try {
        if (url === undefined) url = global.sessionStorage.getItem('dive');
        global.sessionStorage.removeItem('dive');
      } catch (e) {}
      if (url && !reduced) links.forEach(function (a, i) {
        if (items[i].href && a.href.replace(/\/$/, '') === new URL(url, a.href).href.split(/[?#]/)[0].replace(/\/$/, '')) g = i;
      });
      document.body.classList.remove('is-diving');
      view.dive = 0;
      dive = g < 0 ? null : { g: g, start: global.performance.now(), ms: RISE_MS, out: true, warm: 3 };
      if (dive) {
        document.body.classList.add('is-rising');
        // Its branch is still lit, then becomes one of five again.
        for (var i = 0; i < GROUPS; i++) { hl[i] = i === g ? 1 : 0; vis[i] = i === g ? 1 : 0.32; }
      }
      if (raf !== null) { global.cancelAnimationFrame(raf); raf = null; }
      frame(global.performance.now());
    };

    /* What the scene layer (home/life.js) sees each frame: where the tree is,
       its segments, and how lit each part is. Read-only by convention. */
    var view = {
      W: 0, H: 0, scale: 1, ox: 0, oy: 0, t: 0, reduced: reduced,
      buckets: buckets, box: box, hl: hl, vis: vis, prox: prox,
      hover: -1, ptr: ptr, items: items,
      SECTIONS: SECTIONS.length, TRUNK_G: TRUNK_G, ROOTS_G: ROOTS_G, STEM_G: STEM_G,
      widthFor: function (len, g) { return widthFor(len, g); },
      names: [],  // where each section's name sits: [left, top, right, bottom]
      greet: function (g) { greeted[g] = global.performance.now(); }
    };

    /* Lighting a part, and Family's label ---------------------------------- */

    var tagName = tag.querySelector('.tag-name');
    var tagNote = tag.querySelector('.tag-note');

    function setHover(g, mode) {
      var nextHow = g < 0 ? 'none' : mode;
      if (g === hover && nextHow === how) return;
      var changed = g !== hover;
      hover = g;
      how = nextHow;
      links.forEach(function (a, i) {
        a.classList.toggle('is-lit', i === g);
        a.classList.toggle('is-dim', g >= 0 && i !== g);
      });
      canvas.style.cursor = g >= 0 && items[g].href ? 'pointer' : '';
      // Sections carry their own names; only Family needs one brought up.
      tag.hidden = g !== TRUNK_G;
      if (g !== TRUNK_G) return;
      tagName.textContent = items[g].name;
      tagNote.textContent = items[g].note;
      if (changed) {
        // Restart the settle-in animation.
        tag.classList.remove('pop');
        void tag.offsetWidth;
        tag.classList.add('pop');
      }
    }

    function placeTag() {
      if (hover !== TRUNK_G) return;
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
      else enter(g);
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
      if (mouse && !dive) {
        var hit = measure(ptr.x, ptr.y, MOUSE_TOL, reach);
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
        // A bird just landed here: light it for a moment, unless someone is choosing.
        var greetedNow = hover < 0 && greeted[g] && now - greeted[g] < GREET_MS;
        if (greetedNow) tHl = 0.75;
        if (links[g]) links[g].classList.toggle('is-greeted', !!greetedNow);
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
      if (dive && dive.out && now - dive.start >= dive.ms) {
        dive = null;
        view.dive = 0;
        document.body.classList.remove('is-rising');
      }
      if (dive) drawDive(now, t); else draw();
      placeTag();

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
      var g = measure(p.x, p.y, touch ? TOUCH_TOL : MOUSE_TOL, TOUCH_TOL);
      if (g < 0) { setHover(-1); request(); return; }
      // A tap lights the part and goes, in one. Family and sections that
      // aren't built yet just light up and say what they are.
      if (touch) { setHover(g, 'anchor'); request(); }
      go(g, ev.metaKey || ev.ctrlKey);
    });

    canvas.addEventListener('auxclick', function (ev) {
      if (ev.button !== 1) return;
      var p = local(ev);
      go(measure(p.x, p.y, MOUSE_TOL, 20), true);
    });

    // The names light their part of the tree: on hover, and on keyboard focus.
    links.forEach(function (a, i) {
      function off(mode) {
        if (hover === i && how === mode) { setHover(-1); request(); }
      }
      a.addEventListener('pointerenter', function (ev) {
        if (ev.pointerType === 'mouse') { setHover(i, 'name'); request(); }
      });
      a.addEventListener('pointerleave', function () { off('name'); });
      a.addEventListener('click', function (ev) {
        if (!items[i].href || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        enter(i);
      });
      a.addEventListener('focus', function () { setHover(i, 'anchor'); request(); });
      a.addEventListener('blur', function () { off('anchor'); });
    });

    // Coming back with the back button: start unlit, not stuck on the last tap.
    global.addEventListener('pageshow', function (ev) {
      if (!ev.persisted) return;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      setHover(-1);
      request();
    });

    // The names change width when Fraunces arrives.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    global.addEventListener('resize', fit);
    fit();
  }

  global.Grove = Grove;
})(window);
