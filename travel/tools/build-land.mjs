/*
 * build-land.mjs: writes ../land.js, the land mask the Travel map draws its
 * dots from. Run it once (npm install && npm run land); the site itself has no
 * build step and only ever reads land.js.
 *
 * The world is cut into a grid of quarter-degree cells, from 84°N down to 58°S
 * (Antarctica is left off). Each cell is land if its center falls inside a
 * Natural Earth land outline (public domain, via the world-atlas package).
 * The grid is stored as one bit per cell, row by row from the north, base64.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-50m.json'), 'utf8'));
const land = feature(topo, topo.objects.land);

const CELL = 0.25, NORTH = 84, SOUTH = -58;
const cols = 360 / CELL, rows = (NORTH - SOUTH) / CELL;

// Every ring of every land polygon, as flat [lon, lat] lists.
const rings = [];
for (const f of land.features) {
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const p of polys) for (const r of p) rings.push(r);
}

// Scanline fill: for each row, find where the outlines cross the row's middle
// latitude, then fill between pairs of crossings (even-odd, so lakes stay out).
const bits = new Uint8Array(Math.ceil((cols * rows) / 8));
for (let r = 0; r < rows; r++) {
  const lat = NORTH - (r + 0.5) * CELL;
  const xs = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[j];
      if ((y1 > lat) !== (y2 > lat)) xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  xs.sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    const c0 = Math.ceil((xs[k] + 180) / CELL - 0.5);
    const c1 = Math.floor((xs[k + 1] + 180) / CELL - 0.5);
    for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) {
      const n = r * cols + c;
      bits[n >> 3] |= 128 >> (n & 7);
    }
  }
}

const out = `/* land.js: which quarter-degree cells are land, for the Travel map's dots.
   Made by tools/build-land.mjs from Natural Earth (public domain). Don't edit. */
window.LAND = {
  cell: ${CELL}, north: ${NORTH}, south: ${SOUTH}, cols: ${cols}, rows: ${rows},
  bits: '${Buffer.from(bits).toString('base64')}'
};
`;
writeFileSync(new URL('../land.js', import.meta.url), out);
let on = 0; for (const b of bits) for (let i = 0; i < 8; i++) on += (b >> i) & 1;
console.log(`land.js: ${cols}×${rows} cells, ${on} land, ${(out.length / 1024).toFixed(1)} KB`);
