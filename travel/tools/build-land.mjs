/*
 * build-land.mjs: writes ../land.js, the coastlines on the Travel globe.
 *
 *   cd travel/tools && npm install && npm run land
 *
 * Source: Natural Earth land at 1:50m (public domain, from the world-atlas package),
 * simplified to about a third of its points, and cut at the date line so nothing is
 * drawn the long way round.
 *
 * Format: rings separated by ";", each "lon,lat,lon,lat,..." in whole hundredths of a
 * degree, stored as differences from the point before so most numbers are small.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { geoEquirectangular, geoPath } from 'd3-geo';

const require = createRequire(import.meta.url);
const KEEP = 0.35;

let topo = presimplify(require('world-atlas/land-50m.json'));
topo = simplify(topo, quantile(topo, KEEP));
const land = feature(topo, topo.objects.land);

// An equirectangular projection scaled to degrees also clips at the date line. Collect
// the rings it draws.
const rings = [];
let points = 0, cur = null;
const sink = {
  moveTo(x, y) { cur = [[x, -y]]; },
  lineTo(x, y) { cur.push([x, -y]); },
  closePath() {
    if (cur && cur.length >= 4) {
      let px = 0, py = 0;
      const out = [];
      for (const [lon, lat] of cur) {
        const x = Math.round(lon * 100), y = Math.round(lat * 100);
        out.push(x - px, y - py);
        px = x; py = y;
      }
      rings.push(out.join(','));
      points += cur.length;
    }
    cur = null;
  },
  arc() {}
};
const projection = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0);
geoPath(projection, sink)(land);

const out = `/* land.js: the world's coastlines, for the Travel map. Made by
   tools/build-land.mjs from Natural Earth (public domain). Don't edit. */
window.LAND = '${rings.join(';')}';
`;
writeFileSync(new URL('../land.js', import.meta.url), out);
console.log(`land.js: ${rings.length} rings, ${points} points, ${(out.length / 1024).toFixed(0)} KB`);
