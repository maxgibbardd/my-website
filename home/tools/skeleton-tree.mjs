/*
 * skeleton-tree.mjs: the bare tree the homepage shows until grove.js has grown
 * the real one (X9). It runs grove.js itself against a pretend canvas, keeps
 * the thicker branches, and writes them into index.html, so the two line up.
 *
 *   node home/tools/skeleton-tree.mjs     run again whenever the tree's shape changes
 */
import fs from 'node:fs';
import vm from 'node:vm';

const at = (f) => new URL('../../' + f, import.meta.url);
const SIZE = 1200;     // drawn at this size, then scaled by home.css
const FINEST = 1.9;    // thinnest crown branch to keep, in px at that size
const FINEST_ROOT = 3;

const lines = [];
let path = [], x = 0, y = 0;
const ctx = new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'beginPath') return () => { path = []; };
    if (k === 'moveTo') return (a, b) => { x = a; y = b; };
    if (k === 'lineTo') return (a, b) => { path.push([x, y, a, b]); };
    if (k === 'stroke') return () => { if (path.length) lines.push({ w: t.lineWidth, path }); path = []; };
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; }
});
const node = () => new Proxy(function () {}, {
  get(t, k) {
    if (k in t && k !== 'name' && k !== 'length') return t[k];
    if (k === 'style') return { setProperty() {} };
    if (k === 'classList') return { add() {}, remove() {}, toggle() {}, contains: () => false };
    if (k === 'getBoundingClientRect') return () => ({ left: 0, top: 0, right: 0, bottom: 0 });
    if (/^offset|^client/.test(String(k))) return 10;
    if (k === 'textContent') return 'x';
    if (k === 'getAttribute') return () => null;
    if (k === 'querySelector') return () => node();
    return () => node();
  },
  set(t, k, v) { t[k] = v; return true; }
});
const canvas = node();
Object.assign(canvas, { clientWidth: SIZE, clientHeight: SIZE, getContext: () => ctx });
let frames = [];
const window = {
  document: { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: node, documentElement: node(), body: node(), hidden: false },
  getComputedStyle: () => ({ getPropertyValue: () => '#ffffff' }),
  matchMedia: () => ({ matches: true, addEventListener() {} }),   // reduced motion: the tree at rest
  requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame() {},
  addEventListener() {}, setTimeout() {}, clearTimeout() {}, navigator: {}, location: {}, performance: { now: () => 0 },
  devicePixelRatio: 1, console, Promise
};
window.window = window;
vm.createContext(window);
vm.runInContext(fs.readFileSync(at('home/grove.js'), 'utf8'), window);
const nav = node();
nav.querySelectorAll = () => Array.from({ length: 5 }, node);
new window.Grove(canvas, nav, node());
for (let i = 0; i < 3; i++) { const now = frames; frames = []; lines.length = 0; now.forEach((f) => f(1000 + i * 16)); if (!frames.length) break; }

const ground = lines.shift().path[0][1];
let box = [1e9, 1e9, -1e9, -1e9];
for (const l of lines) for (const p of l.path) for (const i of [0, 2]) {
  box = [Math.min(box[0], p[i]), Math.min(box[1], p[i + 1]), Math.max(box[2], p[i]), Math.max(box[3], p[i + 1])];
}
const n = (v) => String(Math.round(v));
const crown = {}, roots = {};
let kept = 0;
for (const l of lines) for (const p of l.path) {
  const root = Math.max(p[1], p[3]) > ground + 1;
  if (l.w < (root ? FINEST_ROOT : FINEST)) continue;
  const key = l.w.toFixed(1), to = root ? roots : crown;
  const ax = Math.round(p[0] - box[0]), ay = Math.round(p[1] - box[1]);
  to[key] = (to[key] || '') + 'M' + ax + ' ' + ay + 'l' + n(p[2] - box[0] - ax) + ' ' + n(p[3] - box[1] - ay);
  kept++;
}
const w = Math.round(box[2] - box[0]), h = Math.round(box[3] - box[1]), g = Math.round(ground - box[1]);
const paths = (set) => Object.entries(set).map(([k, d]) => '<path stroke-width="' + k + '" d="' + d + '"/>').join('');
const svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="--ratio:' + (w / h).toFixed(4) + '"><path class="earth" d="M-9999 ' + g + 'H9999"/>' +
  '<g class="roots">' + paths(roots) + '</g>' + paths(crown) + '</svg>';

const file = at('index.html');
const html = fs.readFileSync(file, 'utf8');
const next = html.replace(/(<!-- skeleton-tree -->)[\s\S]*?(<!-- \/skeleton-tree -->)/, '$1' + svg + '$2');
if (next === html && !html.includes(svg)) throw new Error('index.html has no skeleton-tree markers');
fs.writeFileSync(file, next);
console.log(kept + ' branches, ' + (svg.length / 1024).toFixed(1) + ' KB, ' + w + ' x ' + h);
