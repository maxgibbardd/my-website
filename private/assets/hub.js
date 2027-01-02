/*
 * hub.js — the private index: a root down to each app, and one live line on
 * each. Shapes and counts only, never an amount: this page is one glance over
 * a shoulder from public.
 */

import { api, signOut } from './session.js';
import { h, mount } from './dom.js';
import { roots, route } from './roots.js';
import { timeline } from '../finance/lib/compute.js';
import { ago } from '../finance/lib/money.js';
import { weekOf, addDays } from '../workouts/lib/compute.js';

const el = (id) => document.getElementById(id);
el('signout').addEventListener('click', signOut);

const canvas = el('roots');
const rooms = [...document.querySelectorAll('.room')];

const under = roots(canvas, function () {
  const at = canvas.getBoundingClientRect();
  const boxes = rooms.map((r) => r.getBoundingClientRect());
  const stacked = boxes[1].top > boxes[0].top + 10;
  const tree = document.querySelector('#home svg').getBoundingClientRect();
  const paths = rooms
    .map(function (room, i) {
      const dark = room.classList.contains('is-dark');
      if (dark && stacked) return null;
      const b = boxes[i];
      if (stacked) {
        // Out of the foot of the tree in the corner, down the margin, and a turn into the side of the room.
        const x = tree.left - at.left + tree.width / 2 + (i ? -4 : 4);
        const y = b.top - at.top + b.height / 2;
        const edge = b.left - at.left;
        return [{ x: x, y: tree.bottom - at.top + 3 }, { x: x, y: y - 8 }, { x: x + 8, y: y }, { x: edge, y: y }];
      }
      const top = b.top - at.top;
      const mid = at.width / 2 + (i - 1) * 12;
      const path = route({ x: mid, y: -4 }, { x: b.left - at.left + b.width / 2, y: top });
      path.idle = dark; // the root is there; nothing runs down it until the room is built
      return path;
    })
    .filter(Boolean);
  if (stacked) {
    // One more carries on under the last room and spreads out in the dark below it.
    const x = tree.left - at.left + tree.width / 2 - 12;
    const last = boxes[boxes.length - 1].bottom - at.top + 26;
    if (at.height - last > 90) {
      const deep = [{ x: x, y: tree.bottom - at.top + 3 }, { x: x, y: last }, { x: x + 60, y: last + 60 }, { x: at.width * 0.62, y: last + 60 }, { x: at.width * 0.62 + 50, y: last + 110 }, { x: at.width * 0.62 + 50, y: at.height }];
      deep.idle = true;
      paths.push(deep);
    }
  }
  return paths;
});

// A room that fills in and changes height takes its root with it.
const settle = new ResizeObserver(() => under.redraw());
for (const room of rooms) settle.observe(room);

/** A run of bars with no scale: only the shape of it. */
function bars(values, lit) {
  const max = Math.max(1, ...values);
  const w = 200;
  const step = w / values.length;
  return h(
    'svg',
    { viewBox: '0 0 200 64', preserveAspectRatio: 'none' },
    values.map(function (v, i) {
      const tall = v ? Math.max(4, (v / max) * 60) : 2;
      return h('rect', { class: lit(v, i) ? 'is-lit' : null, x: (i * step + 1.5).toFixed(1), y: (64 - tall).toFixed(1), width: (step - 3).toFixed(1), height: tall.toFixed(1), rx: 1.5 });
    })
  );
}

function line(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => ((i / (values.length - 1)) * 196 + 2).toFixed(1) + ',' + (hi === lo ? 32 : 60 - ((v - lo) / (hi - lo)) * 54).toFixed(1));
  return h('svg', { viewBox: '0 0 200 64', preserveAspectRatio: 'none' }, h('polyline', { points: pts.join(' '), 'vector-effect': 'non-scaling-stroke' }));
}

function say(id, text, tone) {
  mount(el(id), h('i', { 'aria-hidden': 'true' }), text);
  el(id).dataset.tone = tone || '';
}

api('workouts')
  .then(function (out) {
    if (!out.workouts.length) return say('log-status', 'Nothing logged yet');
    const now = new Date();
    const today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const goal = out.settings.goal_per_week;
    const week = weekOf(today, out.settings.week_start);
    const counts = Array.from({ length: 14 }, function (_, i) {
      const from = addDays(week, (i - 13) * 7);
      const to = addDays(from, 7);
      return out.workouts.filter((w) => w.date >= from && w.date < to).length;
    });
    mount(el('log-art'), bars(counts, (v) => v >= goal));
    const n = counts[13];
    say('log-status', n + ' of ' + goal + ' this week', n >= goal ? 'good' : '');
  })
  .catch(() => say('log-status', 'Could not check', 'warn'));

api('finance')
  .then(function (out) {
    const open = out.accounts.filter((a) => !a.closed);
    if (!open.length) return say('fin-status', 'No accounts yet');
    const worth = timeline(out.accounts).slice(-40).map((p) => p.yours);
    if (worth.length > 1) mount(el('fin-art'), line(worth));
    const last = out.link.last_sync;
    const count = open.length + (open.length === 1 ? ' account' : ' accounts');
    if (last && !last.ok) say('fin-status', (last.bank || 'A bank') + ' needs you', 'warn');
    else if (last) say('fin-status', count + ', synced ' + ago(last.at), 'good');
    else say('fin-status', count);
  })
  .catch(() => say('fin-status', 'Could not check', 'warn'));
