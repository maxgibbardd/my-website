/*
 * dash.js — the strip at the top: where this week stands, and the long view.
 * This is the part of the page meant to be a little uncomfortable to look at
 * after a few days off.
 */

import { h, mount } from '/private/assets/dom.js';
import { heatmap } from './charts.js';
import { addDays, daysBetween, weekOf, weekStreak } from '../lib/compute.js';
import { duration, dateMedium, dateLong } from './format.js';
import { typeOf } from '../lib/types.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

/** One honest sentence about the week. No cheerleading. */
function verdict(done, goal, daysLeft, trainedToday, gap) {
  const left = goal - done;
  if (left <= 0) return { tone: 'good', text: done > goal ? 'Goal met, plus ' + (done - goal) + '.' : 'Goal met for the week.' };
  const tail = plural(daysLeft, 'day') + ' left';
  if (left > daysLeft) return { tone: 'bad', text: left + ' to go, ' + tail + '. Out of reach this week.' };
  if (left === daysLeft) return { tone: 'warn', text: left + ' to go, ' + tail + '. No more days off.' };
  if (trainedToday) return { tone: 'good', text: 'Logged today. ' + left + ' to go, ' + tail + '.' };
  if (gap >= 3) return { tone: 'warn', text: plural(gap, 'day') + ' since the last session. ' + left + ' to go.' };
  return { tone: 'plain', text: left + ' to go, ' + tail + '.' };
}

export function renderDash(root, state, actions) {
  const { workouts, settings, today } = state;
  const ws = settings.week_start;
  const goal = settings.goal_per_week;
  const week = weekOf(today, ws);

  const byDate = new Map();
  for (const w of workouts) {
    if (!byDate.has(w.date)) byDate.set(w.date, []);
    byDate.get(w.date).push(w);
  }

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const done = days.reduce((n, d) => n + (byDate.get(d) || []).length, 0);
  const trainedToday = byDate.has(today);
  const daysLeft = 7 - daysBetween(week, today) - (trainedToday ? 1 : 0);
  const last = workouts[0];
  const gap = last ? daysBetween(last.date, today) : null;
  const say = verdict(done, goal, daysLeft, trainedToday, gap || 0);
  const streak = weekStreak(workouts, today, goal, ws);

  const since = addDays(today, -27);
  const before = addDays(today, -55);
  const recent = workouts.filter((w) => w.date >= since && w.date <= today);
  const prior = workouts.filter((w) => w.date >= before && w.date < since);
  const recentTime = recent.reduce((s, w) => s + (w.duration_s || 0), 0);

  /* This week ------------------------------------------------------------ */

  const dots = h(
    'ol',
    { class: 'week-dots', 'aria-label': 'Days this week' },
    days.map(function (d) {
      const list = byDate.get(d) || [];
      const dow = new Date(d + 'T00:00:00').getDay();
      const cls = 'week-dot' + (list.length ? ' is-done' : '') + (d === today ? ' is-today' : '') + (d > today ? ' is-future' : '');
      const what = list.length ? list.map((w) => typeOf(w.type, settings).short).join(', ') : d > today ? 'ahead' : 'nothing logged';
      return h('li', { class: cls, title: dateLong(d) + ': ' + what }, h('span', { class: 'week-dot-mark', 'aria-hidden': 'true' }), h('span', { class: 'week-dot-day' }, LETTERS[dow]), h('span', { class: 'sr' }, dateLong(d) + ', ' + what));
    })
  );

  const hero = h(
    'div',
    { class: 'tile tile-week' },
    h('p', { class: 'tile-label' }, 'This week'),
    h(
      'p',
      { class: 'hero' },
      h('span', { class: 'hero-n' }, done),
      h('button', { class: 'hero-of', type: 'button', title: 'Change the weekly goal', onclick: actions.openSettings }, '/ ' + goal)
    ),
    dots,
    h('p', { class: 'verdict', dataset: { tone: say.tone } }, say.text)
  );

  /* Smaller tiles ---------------------------------------------------------- */

  const lastText = gap === null ? 'Never' : gap === 0 ? 'Today' : gap === 1 ? 'Yesterday' : gap + ' days ago';
  const delta = recent.length - prior.length;
  const tiles = h(
    'div',
    { class: 'tile-row' },
    h(
      'div',
      { class: 'tile' },
      h('p', { class: 'tile-label' }, 'Streak'),
      h('p', { class: 'tile-value' }, streak, h('span', { class: 'tile-unit' }, streak === 1 ? ' week' : ' weeks')),
      h('p', { class: 'tile-sub' }, streak ? 'in a row at ' + goal + ' or more' : 'starts with a week at ' + goal)
    ),
    h(
      'div',
      { class: 'tile' },
      h('p', { class: 'tile-label' }, 'Last session'),
      h('p', { class: 'tile-value', dataset: { tone: gap !== null && gap >= 3 ? 'warn' : '' } }, lastText),
      h('p', { class: 'tile-sub' }, last ? (last.title || typeOf(last.type, settings).name) + ', ' + dateMedium(last.date) : 'Log the first one')
    ),
    h(
      'div',
      { class: 'tile' },
      h('p', { class: 'tile-label' }, 'Last 28 days'),
      h('p', { class: 'tile-value' }, recent.length, h('span', { class: 'tile-unit' }, recent.length === 1 ? ' session' : ' sessions')),
      h(
        'p',
        { class: 'tile-sub' },
        (delta === 0 ? 'same as' : Math.abs(delta) + (delta > 0 ? ' more than' : ' fewer than')) + ' the 28 before'
      ),
      recentTime ? h('p', { class: 'tile-sub' }, duration(recentTime) + ' logged') : null
    )
  );

  /* The long view ---------------------------------------------------------- */

  const heatBox = h('div', { class: 'heat-box' });
  const panel = h(
    'div',
    { class: 'tile tile-heat' },
    h(
      'div',
      { class: 'heat-head' },
      h('p', { class: 'tile-label' }, 'Consistency'),
      h(
        'p',
        { class: 'heat-key', 'aria-hidden': 'true' },
        'rest',
        h('i', { 'data-level': 0 }),
        h('i', { 'data-level': 1 }),
        h('i', { 'data-level': 2 }),
        'two or more'
      )
    ),
    heatBox
  );

  mount(root, hero, tiles, panel);

  // Sized after mounting: as many weeks as the panel has room for.
  const room = heatBox.clientWidth || 320;
  const weeks = Math.max(8, Math.min(53, Math.floor((room - 22) / 16)));
  const first = addDays(week, -7 * (weeks - 1));
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(first, i);
    const list = byDate.get(d) || [];
    cells.push({
      date: d,
      count: list.length,
      future: d > today,
      today: d === today,
      label: dateLong(d),
      lines: list.length ? list.map((w) => typeOf(w.type, settings).short + (w.title ? ' · ' + w.title : '')) : ['Nothing logged']
    });
  }
  heatBox.appendChild(
    heatmap(cells, {
      months: MONTHS,
      weekStart: ws,
      label: 'Sessions per day over the last ' + weeks + ' weeks',
      onPick: actions.pickDay
    })
  );
}
