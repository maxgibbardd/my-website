/*
 * stump.js: Music, on the ground beside the tree (H24).
 *
 * A sawn stump whose rings are a record's grooves: a blue label in the middle,
 * a spindle hole, and a twig grown over as the tonearm. Pointed at, the twig
 * comes down and it turns at 33 1/3. Picked, the camera rises over it and drops
 * through the hole, which is the Music page's own background, and that page
 * opens looking straight down at its record.
 *
 * Interface used by grove.js: place(view, left) puts it to the left of the
 * roots; hole() is where the camera goes; draw(ctx, view, lit, dim); colors().
 * Colors: --stump-*, --leaf-music and --music-ground in home.css.
 */
(function (global) {
  'use strict';

  var FLAT = 0.34;            // how far the top is tipped away from you
  var LABEL = 0.33, HOLE = 0.05; // of the top's radius
  var SPEED = 33.333 / 60 * 2 * Math.PI;

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function ease(k) { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); }

  function GroveStump() {
    var x = 0, y = 0, r = 0, h = 0, spin = 0.6, was = 0, col = {};

    // The rings, once, on a top of radius 1. No tree grows in perfect circles:
    // every ring keeps the shape of the one inside it, a little rounder or less so.
    function ring(at) {
      var p = new Path2D();
      for (var i = 0; i <= 72; i++) {
        var a = i / 72 * 2 * Math.PI;
        var q = at * (1 + 0.022 * at * Math.sin(2 * a + 0.8) + 0.016 * at * Math.sin(3 * a + 2.1) + 0.006 * Math.sin(7 * a + at * 5));
        p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
      }
      p.closePath();
      return p;
    }
    var rim = ring(1), wood = ring(0.93);
    var rings = [0.41, 0.475, 0.53, 0.6, 0.655, 0.7, 0.765, 0.81, 0.87].map(ring);
    // Sawn wood splits as it dries, from the middle out.
    var crack = new Path2D('M.35 -.02L.6 .012L.93 -.028L.93 .03L.6 .026Z');

    this.colors = function () {
      ['top', 'ring', 'bark', 'bark-dark', 'twig'].forEach(function (n) { col[n] = css('--stump-' + n); });
      col.blue = css('--leaf-music'); col.page = css('--music-ground');
    };
    this.colors();

    // left: how far out the roots reach on this side.
    this.place = function (v, left) {
      r = Math.min(36, Math.max(21, Math.min(v.W, v.H) * 0.042));
      h = r * 0.66;
      x = Math.max(r * 1.25 + 8, left - r * 1.5 - 8);
      y = v.oy - h;
      return { x: x, r: r, top: y - r * 0.75, ground: v.oy };
    };

    // The camera goes through the spindle hole.
    this.hole = function (half) {
      return { x: x, y: y, depth: Math.log(half / (r * HOLE)) + 0.12, turn: 0 };
    };

    this.draw = function (ctx, v, lit, dim) {
      if (!r) return;
      var t = v.t, dt = Math.min(0.1, Math.max(0, t - was)); was = t;
      if (!v.reduced) spin += dt * SPEED * ease(lit);
      var depth = v.dive || 0;
      var flat = lerp(FLAT, 1, ease(depth / 2.4));  // on the way in you rise over it
      var g, i;
      ctx.save();
      ctx.globalAlpha = dim;
      ctx.translate(x, y);
      ctx.lineJoin = ctx.lineCap = 'round';

      // The trunk that's left, flaring into the ground.
      g = ctx.createLinearGradient(-r * 1.2, 0, r * 1.2, 0);
      g.addColorStop(0, col.bark); g.addColorStop(0.35, col.bark); g.addColorStop(1, col['bark-dark']);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.bezierCurveTo(-r, h * 0.55, -r * 1.04, h * 0.85, -r * 1.34, h);
      ctx.lineTo(r * 1.27, h);
      ctx.bezierCurveTo(r * 1.03, h * 0.85, r, h * 0.55, r, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = col['bark-dark']; ctx.lineWidth = r * 0.035;
      ctx.beginPath();
      [[-0.8, 0.95], [-0.47, 0.72], [-0.12, 0.8], [0.22, 0.7], [0.55, 0.78], [0.83, 0.95]].forEach(function (b, k) {
        var from = FLAT * r * Math.sqrt(1 - b[0] * b[0]);
        ctx.moveTo(b[0] * r, from + r * 0.05); ctx.lineTo(b[0] * r * (k === 0 || k === 5 ? 1.12 : 1.03), Math.max(from + r * 0.1, h * b[1]));
      });
      ctx.stroke();

      // The top: bark, wood, rings, label, hole. It all turns together.
      ctx.save();
      ctx.scale(r, r * flat);
      ctx.save();
      ctx.rotate(spin);
      ctx.fillStyle = col.bark; ctx.fill(rim);
      ctx.fillStyle = col.top; ctx.fill(wood);
      for (i = 0; i < 2; i++) {               // the grooves, and the same ones lit
        ctx.globalAlpha = dim * (i ? lit : 1);
        if (!ctx.globalAlpha) continue;
        ctx.strokeStyle = i ? col.blue : col.ring;
        rings.forEach(function (p, k) { ctx.lineWidth = k % 3 === 1 ? 0.036 : 0.022; ctx.stroke(p); });
      }
      ctx.globalAlpha = dim;
      ctx.fillStyle = col.ring; ctx.fill(crack);
      ctx.restore();
      ctx.fillStyle = col.blue; circle(ctx, LABEL);
      // Falling in, the label darkens to the next page's color, so nothing bright fills the screen.
      ctx.globalAlpha = dim * 0.88 * ease((depth - 1) / 2);
      ctx.fillStyle = col.page; circle(ctx, LABEL);
      ctx.strokeStyle = col.page; ctx.globalAlpha = dim * 0.35; ctx.lineWidth = 0.014;
      ctx.beginPath(); ctx.arc(0, 0, LABEL * 0.8, 0, 7); ctx.stroke();
      ctx.globalAlpha = dim;
      ctx.fillStyle = col.page; circle(ctx, HOLE);
      ctx.restore();

      // The twig: up from the side, over, and down onto a groove when it plays.
      var arm = dim * (1 - ease(depth / 1.1));
      if (arm > 0) {
        var k = ease(lit);
        var tx = lerp(0.9, 0.62, k) * r, ty = (lerp(0.1, 0.3, k) * FLAT - lerp(0.17, 0.02, k)) * r;
        var bx = r * 1.02, by = r * 0.3, ex = r * 1.16, ey = -r * 0.52;
        ctx.globalAlpha = arm;
        ctx.strokeStyle = col.twig; ctx.lineWidth = r * 0.085;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.05, by); ctx.quadraticCurveTo(r * 1.26, -r * 0.1, ex, ey); ctx.stroke();
        ctx.lineWidth = r * 0.06;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo(lerp(ex, tx, 0.7), ey - r * 0.06, tx, ty); ctx.stroke();
        ctx.fillStyle = col.blue;
        leaf(ctx, ex, ey, -0.5 + 0.05 * Math.sin(v.reduced ? 0 : t * 1.5), r * 0.4);
        leaf(ctx, ex + r * 0.05, ey + r * 0.16, 0.75 + 0.05 * Math.sin(v.reduced ? 0 : t * 1.7 + 1), r * 0.33);
      }
      ctx.restore();
    };

    function circle(ctx, q) { ctx.beginPath(); ctx.arc(0, 0, q, 0, 7); ctx.fill(); }

    // The tree's leaves are plain ovals; so are these.
    function leaf(ctx, lx, ly, a, long) {
      ctx.beginPath();
      ctx.ellipse(lx + Math.cos(a) * long / 2, ly + Math.sin(a) * long / 2, long / 2, long * 0.2, a, 0, 7);
      ctx.fill();
    }
  }

  global.GroveStump = GroveStump;
})(window);
