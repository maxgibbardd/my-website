/*
 * tree.js — the fractal tree, ported from the original Processing sketch.
 *
 * Faithful to the original:
 *   - two independent random offsets, so the tree is never symmetric
 *   - branch length ratio 0.67 per generation
 *   - recursion continues while len > minLen (the sketch used 2)
 *   - branch width mapped from length: map(len, h/5, 1, 12, 0.5)
 *   - rotation = PI * (x + y) * 4 / width + PI, driven by pointer position
 *   - clicking re-rolls both offsets in the range (-3, 3)
 *
 * Different from the original, on purpose:
 *   - draws to a 2D canvas sized in CSS pixels, scaled for device pixel ratio
 *   - redraws only when something actually changed, not every frame
 *   - optional scroll-driven growth front
 *   - honors prefers-reduced-motion by drawing once and standing still
 *   - optional steady mode (the Projects demo): the cursor over the canvas
 *     turns the tree just like the sketch (and only there), but the size and
 *     the trunk's place are worked out once
 *     per tree, over every angle the cursor can reach, instead of on every
 *     frame. So the trunk stays planted and the branches keep their widths
 *     (still thinning toward the tips) while the crown turns. The turn eases
 *     toward the cursor instead of jumping.
 *
 * No dependencies. Exposes window.FractalTree.
 */
(function (global) {
  'use strict';

  var RATIO = 0.67;

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function prefersReducedMotion() {
    try {
      return global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function resolve(target) {
    if (!target) return null;
    if (typeof target === 'string') return document.querySelector(target);
    return target;
  }

  function scrollProgress() {
    var el = document.scrollingElement || document.documentElement;
    var max = el.scrollHeight - el.clientHeight;
    if (max > 4) return Math.max(0, Math.min(1, el.scrollTop / max));
    return 0;
  }

  function FractalTree(canvas, options) {
    canvas = resolve(canvas);
    if (!canvas || !canvas.getContext) {
      throw new Error('FractalTree: first argument must be a canvas element');
    }

    var o = options || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Look
    this.stroke = o.stroke || '#ffffff';
    this.maxWidth = num(o.maxWidth, 12);
    this.minWidth = num(o.minWidth, 0.5);
    this.fade = num(o.fade, 0); // 0 = no depth fade, 0.06 = tips go lighter

    // Geometry
    this.minLen = num(o.minLen, 2); // the sketch's stopping length
    this.ratio = num(o.ratio, RATIO);
    this.trunk = num(o.trunk, 0.25); // trunk length as a fraction of height
    this.rootX = num(o.rootX, 0.5); // root position as a fraction of width
    this.rootY = num(o.rootY, 0.8); // the sketch used 0.8 * height
    this.swing = num(o.swing, 1); // damping on the pointer-driven angle

    // Behavior
    this.pointer = o.pointer !== false;
    // Scale the drawn tree to fill its canvas. The shape changes completely when
    // the offsets re-roll, so without this a roll can come out tiny or clipped.
    this.fit = o.fit !== false;
    this.fitPad = num(o.fitPad, 10);
    this.maxScale = num(o.maxScale, 3);
    this.growWithScroll = !!o.growWithScroll;
    // Generations visible at scroll top and at scroll bottom. The floor matters:
    // at growFrom 1 the tree is a bare trunk before anyone has scrolled.
    this.growFrom = num(o.growFrom, 6);
    this.growTo = num(o.growTo, 17);
    this.maxBranches = num(o.maxBranches, 16000);
    this.onDraw = typeof o.onDraw === 'function' ? o.onDraw : null;
    this.steady = !!o.steady;
    // Start from the sketch's full re-roll range (-3, 3) instead of (-1, 1),
    // for stranger shapes from the first tree on.
    this.wild = !!o.wild;

    // State
    this.offset1 = this.wild ? rand(-3, 3) : rand(-1, 1);
    this.offset2 = this.wild ? rand(-3, 3) : rand(-1, 1);
    this.rotation = Math.PI;
    this._target = this.rotation;
    this._fitted = null; // steady mode: {scale, ...} for the current tree and size
    this.progress = this.growWithScroll ? 0 : 1;
    this.reduced = prefersReducedMotion();
    this.branchCount = 0;

    this._minLenFloor = this.minLen;
    this._guard = 0; // raised if a frame takes too long on this device
    this._dirty = true;
    this._raf = null;
    this._off = [];

    this._setup(resolve(o.rerollOn));
  }

  function num(v, fallback) {
    return typeof v === 'number' && !isNaN(v) ? v : fallback;
  }

  FractalTree.prototype._setup = function (rerollEl) {
    var self = this;

    this._measure();

    this._on(global, 'resize', function () {
      self._measure();
      self._fitted = null;
      self.invalidate();
    });

    if (rerollEl) {
      this._on(rerollEl, 'click', function () {
        self.reroll();
      });
    }

    if (this.pointer && !this.reduced && this.steady) {
      // Only the cursor over the tree's own canvas turns it, measured from
      // the canvas's corner like the sketch's mouseX + mouseY. When the cursor
      // leaves, the tree stays where it was. It eases toward each new angle.
      this._on(this.canvas, 'pointermove', function (ev) {
        var r = self.canvas.getBoundingClientRect();
        self._target = self._angleAt((ev.clientX - r.left) + (ev.clientY - r.top));
        self._ease();
      }, { passive: true });
    } else if (this.pointer && !this.reduced) {
      this._on(global, 'pointermove', function (ev) {
        var w = global.innerWidth || self.width || 1600;
        var next = (Math.PI * (ev.clientX + ev.clientY) * 4) / w + Math.PI;
        if (Math.abs(next - self.rotation) > 0.003) {
          self.rotation = next;
          self.invalidate();
        }
      }, { passive: true });
    }

    if (this.growWithScroll && !this.reduced) {
      this._on(global, 'scroll', function () {
        var p = scrollProgress();
        if (Math.abs(p - self.progress) > 0.0015) {
          self.progress = p;
          self.invalidate();
        }
      }, { passive: true });
      this.progress = scrollProgress();
    } else if (this.growWithScroll) {
      this.progress = 1;
    }

    this.invalidate();
  };

  FractalTree.prototype._on = function (target, type, fn, opts) {
    target.addEventListener(type, fn, opts || false);
    this._off.push(function () {
      target.removeEventListener(type, fn, opts || false);
    });
  };

  FractalTree.prototype._measure = function () {
    var dpr = global.devicePixelRatio || 1;
    var w = this.canvas.clientWidth || this.canvas.width;
    var h = this.canvas.clientHeight || this.canvas.height;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /* Queue a redraw on the next frame. Several calls in one frame cost one draw. */
  FractalTree.prototype.invalidate = function () {
    var self = this;
    if (this._raf !== null) return;
    this._raf = global.requestAnimationFrame(function () {
      self._raf = null;
      self.draw();
    });
  };

  // The sketch's mapping from cursor position (x + y, from the canvas's
  // corner) to the turn angle.
  FractalTree.prototype._angleAt = function (xy) {
    return (Math.PI * xy * 4) / (this.width || 1) + Math.PI;
  };

  // Steady mode: drift the angle toward the cursor's, a little each frame.
  FractalTree.prototype._ease = function () {
    var self = this;
    if (this._easing) return;
    this._easing = true;
    (function step() {
      var d = self._target - self.rotation;
      if (Math.abs(d) < 0.0005) {
        self.rotation = self._target;
        self._easing = false;
        self.draw();
        return;
      }
      self.rotation += d * 0.12;
      self.draw();
      global.requestAnimationFrame(step);
    })();
  };

  FractalTree.prototype.reroll = function () {
    this.offset1 = rand(-3, 3);
    this.offset2 = rand(-3, 3);
    this._fitted = null;
    this.invalidate();
  };

  FractalTree.prototype.draw = function () {
    var ctx = this.ctx;
    var w = this.width;
    var h = this.height;
    if (!w || !h) return;

    var started = (global.performance && performance.now) ? performance.now() : 0;

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = this.stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var self = this;
    var rot = this.rotation * this.swing;
    var o1 = this.offset1;
    var o2 = this.offset2;
    var stop = this.minLen + this._guard;
    var front = this.growWithScroll
      ? this.growFrom + this.progress * (this.growTo - this.growFrom)
      : Infinity;
    var longest = h / 5; // the sketch's map() reference length
    var slope = (this.minWidth - this.maxWidth) / (1 - longest);
    var count = 0;
    var alpha = 1;

    function widthFor(len) {
      var v = self.maxWidth + (len - longest) * slope;
      return v < self.minWidth ? self.minWidth : v;
    }

    /* One recursion, two uses: measure, then draw. Both must walk the same tree,
       so the fit is computed from exactly what ends up on screen. */
    function walk(visit, r, coarse) {
      var turn = r == null ? rot : r;
      var end = coarse || stop;
      count = 0;
      (function branch(x, y, len, ang, depth) {
        if (count >= self.maxBranches) return;

        var reveal = front === Infinity ? 1 : front - depth + 1;
        if (reveal <= 0) return;

        var x2 = x + Math.sin(ang) * len;
        var y2 = y - Math.cos(ang) * len;

        visit(x, y, x2, y2, len, depth, reveal < 1 ? reveal : 1);
        count++;

        if (len > end) {
          branch(x2, y2, len * self.ratio, ang + turn * o1, depth + 1);
          branch(x2, y2, len * self.ratio, ang - turn * o2, depth + 1);
        }
      })(w * self.rootX, h * self.rootY, h * self.trunk, 0, 0);
    }

    var scale = 1;
    var dx = 0;
    var dy = 0;

    if (this.steady) {
      // Fit once per tree: walk it at angles across everything the cursor can
      // produce and find how far it ever reaches from its root, sideways, up
      // and down (it can curl below the root). Plant the root at the center,
      // low enough for the deepest curl, and scale so the widest reach fits.
      // The same scale and root hold for every frame until the next tree.
      if (!this._fitted) {
        var rx = w * self.rootX, ry = h * self.rootY;
        var sides = [], ups = [], downs = [];
        var a0 = this._angleAt(0) * this.swing;
        var a1 = this._angleAt(w + h) * this.swing;
        var N = 160;
        // Stopping a few generations early barely changes the reach but keeps
        // this quick.
        var coarse = Math.max(stop, h * self.trunk * 0.02);
        for (var k = 0; k <= N; k++) {
          var sd = 1, u = 1, dn = 0;
          walk(function (x, y, x2, y2) {
            sd = Math.max(sd, Math.abs(x2 - rx));
            u = Math.max(u, ry - y2);
            dn = Math.max(dn, y2 - ry);
          }, a0 + (k / N) * (a1 - a0), coarse);
          sides.push(sd); ups.push(u); downs.push(dn);
        }
        // Size for most angles rather than the single widest one, so the tree
        // isn't tiny; a rare extreme pose can run off the edge of the window.
        function most(list) {
          list.sort(function (p, q) { return p - q; });
          return list[Math.floor((list.length - 1) * 0.85)];
        }
        var side = most(sides), up = most(ups), down = most(downs);
        var padS = Math.min(this.fitPad, Math.min(w, h) * 0.08);
        var sc = Math.min((w / 2 - padS) / side, (h - padS * 2) / (up + down), this.maxScale);
        this._fitted = { scale: sc, rx: rx, ry: ry, y0: h - padS - down * sc };
      }
      var f = this._fitted;
      scale = f.scale;
      dx = w / 2 - f.rx * scale;
      dy = f.y0 - f.ry * scale;
    } else if (this.fit) {
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      walk(function (x, y, x2, y2, len) {
        var r = widthFor(len) / 2;
        if (x - r < minX) minX = x - r;
        if (x2 - r < minX) minX = x2 - r;
        if (x + r > maxX) maxX = x + r;
        if (x2 + r > maxX) maxX = x2 + r;
        if (y - r < minY) minY = y - r;
        if (y2 - r < minY) minY = y2 - r;
        if (y + r > maxY) maxY = y + r;
        if (y2 + r > maxY) maxY = y2 + r;
      });

      var bw = maxX - minX;
      var bh = maxY - minY;
      if (bw > 0 && bh > 0) {
        // A fixed pad would eat a 20px mark canvas entirely, so cap it.
        var pad = Math.min(this.fitPad, Math.min(w, h) * 0.08);
        scale = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
        if (scale > this.maxScale) scale = this.maxScale;
        // Centered across, sitting on the bottom padding line.
        dx = (w - bw * scale) / 2 - minX * scale;
        dy = h - pad - maxY * scale;
      }
    }

    ctx.save();
    ctx.translate(dx, dy);
    ctx.scale(scale, scale);

    walk(function (x, y, x2, y2, len, depth, reveal) {
      var a = reveal;
      if (self.fade) a *= Math.max(0.25, 1 - depth * self.fade);
      if (a !== alpha) {
        ctx.globalAlpha = a;
        alpha = a;
      }
      // In steady mode, widths are set on screen (still thinning toward the
      // tips), so they don't change with the scale from one tree to the next.
      ctx.lineWidth = self.steady ? widthFor(len) / scale : widthFor(len);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });

    ctx.restore();
    ctx.globalAlpha = 1;
    this.branchCount = count;

    // If this device can't keep up, stop a generation earlier next time.
    if (started) {
      var ms = performance.now() - started;
      if (ms > 26 && this._guard < 24) {
        this._guard += 2;
      } else if (ms < 6 && this._guard > 0) {
        this._guard -= 1;
      }
    }

    if (this.onDraw) this.onDraw(this);
  };

  FractalTree.prototype.destroy = function () {
    if (this._raf !== null) global.cancelAnimationFrame(this._raf);
    this._off.forEach(function (fn) { fn(); });
    this._off = [];
  };

  global.FractalTree = FractalTree;
})(window);
