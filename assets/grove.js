/*
 * grove.js: the homepage tree, used as the site's navigation.
 *
 * Family is the trunk (and the roots under the ground line). Five limbs leave
 * the top of the trunk, one per section.
 *
 *   - As the cursor gets close, the nearest limb leans toward it and brightens.
 *   - Hovering a limb turns it the accent color, dims the rest, and shows its name.
 *   - Clicking goes there. On touch, the first tap shows the name, the second follows it.
 *   - The whole tree sways a little, as if in wind.
 *
 * Carried over from the original Processing sketch:
 *   - length ratio 0.67 per generation, recursion while len > a stopping length
 *   - two unequal offsets per fork, so no limb is symmetric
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
  var TRUNK = 84;       // trunk length, in tree units
  var MAX_DEPTH = 12;
  var SEED = 47;
  var TRUNK_G = 5;      // group index for the trunk
  var ROOTS_G = 6;      // roots draw separately but behave as the trunk
  var GROUPS = 7;

  // Limbs, left to right. at: where they leave the trunk (fraction of its length).
  // lean: radians from vertical. len: first segment, in tree units.
  var LIMBS = [
    { at: 0.80, lean: -1.04, len: 52 },
    { at: 0.92, lean: -0.52, len: 62 },
    { at: 1.00, lean: 0.02, len: 70 },
    { at: 0.94, lean: 0.54, len: 61 },
    { at: 0.84, lean: 1.06, len: 50 }
  ];

  // Roots fan out around straight down.
  var ROOTS = [-1.12, -0.4, 0.34, 1.06];
  var ROOT_LEN = 22;
  var ROOT_RATIO = 0.62;
  var ROOT_DEPTH = 6;

  var REST_ALPHA = 0.8;  // resting limbs are slightly see-through; nearness brings them up

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Fixed offsets per limb. The fork that turns back toward the middle opens a
  // little wider than the one heading outward, so side limbs reach up instead of
  // curling under.
  (function seed() {
    var rnd = mulberry32(SEED);
    LIMBS.forEach(function (l) {
      // Narrow forks keep each limb's crown its own, so sections don't tangle.
      var outward = 0.17 + rnd() * 0.07;
      var inward = 0.27 + rnd() * 0.08;
      if (l.lean < -0.1) { l.a1 = inward; l.a2 = outward; }
      else if (l.lean > 0.1) { l.a1 = outward; l.a2 = inward; }
      else { l.a1 = 0.2 + rnd() * 0.08; l.a2 = 0.2 + rnd() * 0.08; }
      l.phase = rnd() * Math.PI * 2;
    });
  })();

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

  function Grove(canvas, nav, tag) {
    var ctx = canvas.getContext('2d');
    var reduced = reducedMotion();

    // Sections come from the nav, so the links live in the HTML.
    var links = Array.prototype.slice.call(nav.querySelectorAll('a'), 0, LIMBS.length);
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

    var inkBright = cssColor('--tree', '#ffffff');
    var inkRest = cssColor('--tree-rest', '#bdbab2');
    var accent = cssColor('--accent', '#ff5c2b');
    var groundLine = rgb(cssColor('--ground-line', '#1f1f22'));

    // Segment buckets: one per group per depth. Within a group every segment at a
    // given depth has the same length, so each bucket strokes as one path.
    var buckets = [];
    var g, d;
    for (g = 0; g < GROUPS; g++) {
      buckets[g] = [];
      for (d = 0; d <= MAX_DEPTH; d++) {
        var cap = g === TRUNK_G ? (d === 0 ? 1 : 0)
          : g === ROOTS_G ? (d <= ROOT_DEPTH ? ROOTS.length << d : 0)
          : 1 << d;
        buckets[g][d] = { xy: new Float32Array(Math.max(cap, 1) * 4), n: 0, len: 0 };
      }
    }

    var box = [], cen = [], dist = [];
    var hl = [], vis = [], prox = [], pull = [];
    for (g = 0; g < GROUPS; g++) {
      box[g] = [0, 0, 0, 0];
      cen[g] = [0, 0, 0];
      dist[g] = Infinity;
      hl[g] = 0; vis[g] = 1; prox[g] = 0; pull[g] = 0;
    }

    var W = 0, H = 0, scale = 1, ox = 0, oy = 0;
    var baseStop = 2.5, stop = baseStop;
    var hover = -1, how = 'none'; // 'mouse' follows the cursor, 'anchor' sits on the limb
    var ptr = { x: 0, y: 0, inside: false, type: 'mouse', moved: false };
    var raf = null;
    var explored = false;

    function sway(t, d, phase, node) {
      if (reduced) return 0;
      var gust = 0.7 + 0.3 * Math.sin(t * 0.23 + 1.1);
      var bend = 0.011 * gust * Math.sin(t * 0.85 + d * 0.32 + phase * 0.25);
      var k = d / MAX_DEPTH;
      var flutter = 0.035 * k * k * Math.sin(t * 2.6 + (node % 61) * 1.9 + phase);
      return bend + flutter;
    }

    /* Walk the whole tree once. emit(group, depth, x1, y1, x2, y2, len).
       pulls: per-limb lean toward the cursor, or null. */
    function grow(t, s, x0, y0, stopLen, pulls, emit) {
      var trunkAng = reduced ? 0 : 0.004 * Math.sin(t * 0.6);
      var tl = TRUNK * s;
      var tx = x0 + Math.sin(trunkAng) * tl;
      var ty = y0 - Math.cos(trunkAng) * tl;
      emit(TRUNK_G, 0, x0, y0, tx, ty, tl);

      LIMBS.forEach(function (L, g) {
        var p = pulls ? pulls[g] : 0;
        var bx = x0 + (tx - x0) * L.at;
        var by = y0 + (ty - y0) * L.at;
        (function limb(x, y, len, ang, d, node) {
          var x2 = x + Math.sin(ang) * len;
          var y2 = y - Math.cos(ang) * len;
          emit(g, d, x, y, x2, y2, len);
          if (len > stopLen && d < MAX_DEPTH) {
            // Each generation bends a little further, so the limb curves toward the cursor.
            var sw = sway(t, d + 1, L.phase, node) + p * 0.22;
            limb(x2, y2, len * RATIO, ang + L.a1 + sw, d + 1, node * 2);
            limb(x2, y2, len * RATIO, ang - L.a2 + sw, d + 1, node * 2 + 1);
          }
        })(bx, by, L.len * s, trunkAng + L.lean + sway(t, 0, L.phase, 1) + p, 0, 1);
      });

      ROOTS.forEach(function (r, i) {
        (function root(x, y, len, ang, d) {
          var x2 = x + Math.sin(ang) * len;
          var y2 = y - Math.cos(ang) * len;
          emit(ROOTS_G, d, x, y, x2, y2, len);
          if (len > stopLen * 1.5 && d < ROOT_DEPTH) {
            root(x2, y2, len * ROOT_RATIO, ang + 0.42, d + 1);
            root(x2, y2, len * ROOT_RATIO, ang - 0.5, d + 1);
          }
        })(x0, y0, ROOT_LEN * s * (i % 3 === 0 ? 0.8 : 1), Math.PI + r, 0);
      });
    }

    /* Scale and place the tree so it fills the viewport, ground near the bottom. */
    function fit() {
      var dpr = global.devicePixelRatio || 1;
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      grow(0, 1, 0, 0, 0.8, null, function (g, d, x1, y1, x2, y2) {
        minX = Math.min(minX, x1, x2); maxX = Math.max(maxX, x1, x2);
        minY = Math.min(minY, y1, y2); maxY = Math.max(maxY, y1, y2);
      });
      var bw = maxX - minX, bh = maxY - minY;
      var topPad = Math.max(116, H * 0.15);
      var bottomPad = Math.max(18, H * 0.035);
      var padX = Math.max(12, W * 0.04);
      // A little sideways overflow is fine on narrow screens; a tiny tree is not.
      scale = Math.min((H - topPad - bottomPad) / bh, ((W - padX * 2) / bw) * 1.1);
      ox = W / 2 - ((minX + maxX) / 2) * scale;
      oy = H - bottomPad - maxY * scale;
      request();
    }

    function widthFor(len, g) {
      var trunkPx = TRUNK * scale;
      var maxW = clamp(trunkPx * 0.075, 5, 16);
      var w = maxW * Math.pow(len / trunkPx, 1.3);
      if (g < TRUNK_G) w *= 0.7;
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
      grow(t, scale, ox, oy, stop, reduced ? null : pull, function (g, d, x1, y1, x2, y2, len) {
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
        if (d <= 4 || g === TRUNK_G) {
          cen[g][0] += (x1 + x2) / 2; cen[g][1] += (y1 + y2) / 2; cen[g][2]++;
        }
      });
    }

    /* Distance from a point to each group's nearest branch edge (into dist[]),
       and the group under the point within tol, or -1. Roots count as the trunk. */
    function measure(px, py, tol, reach) {
      var best = -1, bestScore = tol;
      for (var g = 0; g < GROUPS; g++) {
        dist[g] = Infinity;
        var bx = box[g];
        if (px < bx[0] - reach || px > bx[2] + reach || py < bx[1] - reach || py > bx[3] + reach) continue;
        var m = Infinity;
        for (var d = 0; d <= 9; d++) {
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

      for (var g = 0; g < GROUPS; g++) {
        var key = g === ROOTS_G ? TRUNK_G : g;
        var near = Math.max(prox[key], hl[key]);
        // Orange only for limbs that go somewhere; the rest just come up to full white.
        var lit = items[key] && items[key].href ? accent : inkBright;
        ctx.strokeStyle = rgb(mix(mix(inkRest, inkBright, near), lit, hl[key]));
        var a = vis[key] * (REST_ALPHA + (1 - REST_ALPHA) * near);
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
    }

    /* Label -------------------------------------------------------------- */

    var tagName = tag.querySelector('.tag-name');
    var tagNote = tag.querySelector('.tag-note');

    function setHover(g, mode) {
      var nextHow = g < 0 ? 'none' : mode;
      if (g === hover && nextHow === how) return;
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
      tag.classList.toggle('is-anchored', how === 'anchor');
      if (it.href) tag.setAttribute('href', it.href);
      else tag.removeAttribute('href');
      tag.hidden = false;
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

    function go(g) {
      if (g >= 0 && items[g] && items[g].href) global.location.href = items[g].href;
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

      var reach = Math.max(80, Math.min(W, H) * 0.13); // how far away a limb starts to notice
      var mouse = ptr.inside && ptr.type === 'mouse';
      var g;
      if (mouse) {
        var hit = measure(ptr.x, ptr.y, 10, reach);
        // A resting cursor shouldn't steal a limb lit by keyboard focus.
        if (how !== 'anchor' || ptr.moved) setHover(hit, 'mouse');
        ptr.moved = false;
      } else {
        for (g = 0; g < GROUPS; g++) dist[g] = Infinity;
      }

      var settling = false;
      var k = reduced ? 1 : 0.18;
      for (g = 0; g < GROUPS; g++) {
        var tProx = clamp(1 - dist[g] / reach, 0, 1);
        tProx = tProx * tProx * (3 - 2 * tProx); // smoothstep, so it fades in gently
        var tHl = g === hover ? 1 : 0;
        var tVis = hover < 0 || g === hover ? 1 : 0.32;

        // Lean: rotate the limb a little toward the cursor, more the closer it is.
        var tPull = 0;
        if (g < TRUNK_G && !reduced && tProx > 0) {
          var L = LIMBS[g];
          var bx = ox, by = oy - TRUNK * scale * L.at;
          var diff = Math.atan2(ptr.x - bx, by - ptr.y) - L.lean;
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

      draw();
      placeTag();

      // If this device can't keep up, drop the finest twigs until it can.
      if (started) {
        var ms = performance.now() - started;
        if (ms > 18 && stop < 9) stop += 0.5;
        else if (ms < 6 && stop > baseStop) stop = Math.max(baseStop, stop - 0.25);
      }

      if (!reduced || settling) request();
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
      go(g);
    });

    // Keyboard: the section links are visually hidden, so focusing one lights its limb.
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
