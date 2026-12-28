// Draws shared/icons/tree.svg, the small tree beside "tree" and "Back to the
// tree", from the homepage tree itself (home/grove.js), so one can turn into the
// other between pages (shared/passage.js). Run it again if the tree's shape
// changes:  node scripts/tree-mark.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const at = (p) => new URL('../' + p, import.meta.url);
const DEPTH = 5;          // generations that still read at 22px tall
const PAD = 6;            // CROWN_PAD in grove.js

// Just enough of a page for the tree to grow on. Reduced motion, so it's at rest.
const nothing = () => {};
const pen = new Proxy({}, { get: () => nothing, set: () => true });
const el = () => ({ style: { setProperty: nothing }, classList: { add: nothing, remove: nothing, toggle: nothing }, getAttribute: () => 'x', appendChild: nothing, append: nothing, setAttribute: nothing, addEventListener: nothing, querySelector: el, querySelectorAll: () => [], offsetWidth: 0, offsetHeight: 0, textContent: 'x' });
const canvas = { ...el(), getContext: () => pen, clientWidth: 1440, clientHeight: 900 };
let frame, view;
const page = {
  document: { ...el(), documentElement: el(), createElement: el, querySelector: () => null },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: true }), addEventListener: nothing, performance,
  requestAnimationFrame: (f) => { frame = f; return 1; }
};
page.window = page;
vm.runInNewContext(readFileSync(at('home/grove.js'), 'utf8'), page);
new page.Grove(canvas, { querySelectorAll: () => [el(), el(), el(), el(), el()] }, el(), { update: (v) => { view = v; }, under: nothing, over: nothing, busy: () => false });
frame(0);

const { scale: s, ox, oy } = view;
const box = [Infinity, Infinity, -Infinity, -Infinity], lines = [];
view.buckets.forEach((group, g) => {
  if (g === view.ROOTS_G) return;
  group.forEach((b, d) => {
    let path = '';
    for (let i = 0; i < b.n * 4; i += 4) {
      const [x1, y1, x2, y2] = [0, 1, 2, 3].map((k) => (b.xy[i + k] - (k % 2 ? oy : ox)) / s);
      box[0] = Math.min(box[0], x1, x2); box[1] = Math.min(box[1], y1, y2);
      box[2] = Math.max(box[2], x1, x2); box[3] = Math.max(box[3], y1, y2);
      path += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    // Heavier than life, or it would vanish at this size.
    if (path && d <= DEPTH) lines.push(`<path stroke-width="${(23 * Math.pow(0.78, d)).toFixed(1)}" d="${path}"/>`);
  });
});
const w = box[2] - box[0] + PAD * 2, h = box[3] - box[1] + PAD;
writeFileSync(at('shared/icons/tree.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[box[0] - PAD, box[1] - PAD, w, h].map((n) => n.toFixed(1)).join(' ')}"><g fill="none" stroke="#000" stroke-linecap="round">${lines.join('')}</g></svg>\n`);
console.log(`shared/icons/tree.svg  ${w.toFixed(1)} x ${h.toFixed(1)}  (${(w / h).toFixed(2)} wide for 1 tall)`);
