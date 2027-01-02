/*
 * roots.js — what is under the tree.
 *
 * The public site is a fractal tree. This is the same rule pointed the other
 * way: branches that fork and come out 0.67 as long each time, but growing
 * down, and turning only in 45-degree steps, so the roots read as the traces
 * on a circuit board. A few main roots run to real things on the page (the
 * password box, each app) and light travels down them.
 *
 *   const r = roots(canvas, () => [[{x, y}, ...], ...])   paths in canvas pixels;
 *                   one with `idle = true` goes nowhere in particular: no light runs down it
 *   r.surge(tone)   light the whole system at once: 'good' or 'bad'
 *   r.redraw()      the page has moved underneath it
 *
 * Still when the visitor prefers reduced motion, and while the tab is hidden.
 */

const RATIO = 0.67; // the same as the homepage tree
const MIN = 9;
const STEP = Math.SQRT1_2;
// right, down-right, down, down-left, left
const DIRS = [[1, 0], [STEP, STEP], [0, 1], [-STEP, STEP], [-1, 0]];

const LINE = '122, 158, 160';
const TONES = { good: '53, 224, 161', bad: '255, 111, 97' };

/** The same roots every visit, whatever the screen. */
function dice(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Across, then down, with the corner cut at 45 degrees. */
export function route(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const run = Math.abs(dx);
  if (run < 1) return [from, to];
  const drop = Math.max(0, dy - run);
  const first = drop * 0.45;
  if (dy >= run) return [from, { x: from.x, y: from.y + first }, { x: to.x, y: from.y + first + run }, to];
  // Wider than it is deep: down a little, along, and down again.
  const cut = dy / 2;
  const side = Math.sign(dx);
  return [from, { x: from.x + side * cut, y: from.y + cut }, { x: to.x - side * cut, y: from.y + cut }, to];
}

const gap = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function roots(canvas, getPaths) {
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rest = document.createElement('canvas'); // the settled drawing, so a pulse costs one copy
  let w = 0;
  let h = 0;
  let dpr = 1;
  let segs = [];
  let mains = [];
  let taken = new Map();
  let far = 1;
  let grown = 0;
  let pulses = [];
  let glow = null;
  let frame = 0;
  let timer = 0;
  let turn = 0;

  function build() {
    const box = canvas.getBoundingClientRect();
    w = box.width;
    h = box.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [canvas, rest]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    segs = [];
    far = 1;
    const rand = dice(1847);
    taken = new Map();
    const all = getPaths().map(function (pts) {
      let at = 0;
      const path = [];
      for (let i = 1; i < pts.length; i++) {
        const len = gap(pts[i - 1], pts[i]);
        if (len < 0.5) continue;
        const s = { a: pts[i - 1], b: pts[i], at: at, len: len, depth: 0, idle: Boolean(pts.idle) };
        segs.push(s);
        path.push(s);
        at += len;
      }
      far = Math.max(far, at);
      for (const s of path) claim(s, s);
      return { segs: path, len: at, idle: Boolean(pts.idle) };
    });
    mains = all.filter((m) => !m.idle);

    // Side roots, spaced evenly along each main one so no stretch is bare or crowded.
    const size = Math.min(128, Math.max(46, w * 0.095));
    const queue = [];
    for (const m of all) {
      let side = rand() < 0.5 ? 1 : -1;
      for (let d = 34 + rand() * 14; d < m.len - 30; d += 40 + rand() * 16) {
        const s = m.segs.find((x) => d >= x.at && d < x.at + x.len);
        if (!s) break;
        const k = (d - s.at) / s.len;
        const p = { x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k };
        const vertical = Math.abs(s.b.x - s.a.x) < 1;
        const away = s.b.x > s.a.x ? [2, 0] : [2, 4];
        queue.push({ p: p, dir: vertical ? (side > 0 ? 1 : 3) : away[side > 0 ? 0 : 1], len: size * (0.75 + rand() * 0.5), at: d, depth: 1, from: s });
        side = -side;
      }
    }
    // Thickest first, so the big roots get the room and the fine ones fill in around them.
    while (queue.length) grow(queue.shift(), queue, rand);
    settle();
  }

  /* Traces never cross and never touch: each one claims the ground it runs over. */
  const CELL = 9;
  function claim(s, id) {
    for (let d = 0; d <= s.len; d += 4) {
      const x = s.a.x + ((s.b.x - s.a.x) * d) / s.len;
      const y = s.a.y + ((s.b.y - s.a.y) * d) / s.len;
      taken.set(Math.round(x / CELL) + ',' + Math.round(y / CELL), id);
    }
  }
  function clear(s, parent) {
    for (let d = Math.min(s.len, 13); d <= s.len + 3; d += 4) {
      const cx = Math.round((s.a.x + ((s.b.x - s.a.x) * d) / s.len) / CELL);
      const cy = Math.round((s.a.y + ((s.b.y - s.a.y) * d) / s.len) / CELL);
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const id = taken.get(cx + i + ',' + (cy + j));
          if (id && (id !== parent || d > 22)) return false;
        }
      }
    }
    return true;
  }

  function grow(g, queue, rand) {
    if (g.len < MIN || g.depth > 6) return;
    const s = { a: g.p, b: null, at: g.at, len: g.len, depth: g.depth, end: true };
    const lay = () => (s.b = { x: g.p.x + DIRS[g.dir][0] * s.len, y: g.p.y + DIRS[g.dir][1] * s.len });
    lay();
    // No room at full length: try shorter before giving up.
    while (!clear(s, g.from)) {
      s.len *= 0.7;
      if (s.len < MIN) return;
      lay();
    }
    segs.push(s);
    claim(s, s);
    if (g.from.depth > 0) g.from.end = false;
    far = Math.max(far, g.at + s.len);
    // Forks to either side of where it was heading, and never back up.
    for (const turnBy of rand() < 0.5 ? [-1, 1] : [1, -1]) {
      const d = g.dir + turnBy;
      if (d < 0 || d > 4) continue;
      queue.push({ p: s.b, dir: d, len: g.len * RATIO * (0.85 + rand() * 0.3), at: g.at + s.len, depth: g.depth + 1, from: s });
    }
  }

  function stroke(c, s, upto, color, width) {
    const k = Math.min(1, (upto - s.at) / s.len);
    if (k <= 0) return;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(s.a.x, s.a.y);
    c.lineTo(s.a.x + (s.b.x - s.a.x) * k, s.a.y + (s.b.y - s.a.y) * k);
    c.stroke();
    if (s.end && k === 1) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(s.b.x, s.b.y, 1.5, 0, 7);
      c.fill();
    }
  }

  function paint(c, upto, tone, strength) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const s of segs) {
      const a = s.depth === 0 ? 0.42 : 0.36 / (1 + s.depth * 0.34);
      // Fades out toward the bottom, the way roots go out of sight.
      const fade = Math.max(s.depth === 0 && !s.idle ? 1 : 0, Math.min(1, (h - s.b.y) / (h * 0.4)));
      if (fade <= 0) continue;
      stroke(c, s, upto, 'rgba(' + (tone || LINE) + ',' + (a * fade * (strength === undefined ? 1 : strength)).toFixed(3) + ')', s.depth === 0 ? 1.5 : 1);
    }
  }

  function settle() {
    const c = rest.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    paint(c, Infinity);
  }

  function showRest() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(rest, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function pulseOn(m, head) {
    const tail = 90;
    for (const s of m.segs) {
      const from = Math.max(s.at, head - tail);
      const to = Math.min(s.at + s.len, head);
      if (to <= from) continue;
      const pt = (d) => ({ x: s.a.x + ((s.b.x - s.a.x) * (d - s.at)) / s.len, y: s.a.y + ((s.b.y - s.a.y) * (d - s.at)) / s.len });
      const a = pt(from);
      const b = pt(to);
      const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      g.addColorStop(0, 'rgba(' + TONES.good + ',' + Math.max(0, 1 - (head - from) / tail).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + TONES.good + ',' + Math.max(0, 1 - (head - to) / tail).toFixed(3) + ')');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function tick(now) {
    frame = 0;
    let more = false;
    if (grown < 1) {
      if (!tick.start) tick.start = now;
      grown = Math.min(1, (now - tick.start) / 1100);
      const eased = 1 - Math.pow(1 - grown, 3);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      paint(ctx, eased * far);
      more = true;
      if (grown === 1) next(700);
    } else {
      showRest();
      pulses = pulses.filter(function (p) {
        const head = ((now - p.start) / 1000) * 420;
        pulseOn(p.main, head);
        return head < p.main.len + 90;
      });
      more = pulses.length > 0;
    }
    if (glow) {
      const t = (now - glow.start) / glow.ms;
      if (t < 1) {
        paint(ctx, far * Math.min(1, t * 2.2), TONES[glow.tone], 2 * (1 - t * t));
        more = true;
      } else glow = null;
    }
    if (more) ask();
  }

  function ask() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }

  /** One pulse at a time, down each main root in turn. */
  function next(wait) {
    clearTimeout(timer);
    if (still.matches || !mains.length) return;
    timer = setTimeout(function () {
      if (!document.hidden) {
        pulses.push({ main: mains[turn++ % mains.length], start: performance.now() });
        ask();
      }
      next(2600);
    }, wait);
  }

  function redraw() {
    build();
    if (still.matches) grown = 1;
    if (grown === 1) showRest();
    ask();
  }

  new ResizeObserver(redraw).observe(canvas);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) ask();
  });

  return {
    redraw: redraw,
    surge(tone) {
      if (still.matches) return;
      glow = { tone: tone, start: performance.now(), ms: tone === 'bad' ? 700 : 620 };
      ask();
    }
  };
}
