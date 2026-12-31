/*
 * progress.js: is it working? Three questions, three panels:
 * am I showing up, am I getting stronger, am I getting faster.
 */

import { h, mount } from '/private/assets/dom.js';
import { columns, trend } from './charts.js';
import { addDays, weekOf, exerciseKey, exerciseVolumeKg, estimatedMax, topSet, toDate } from '../lib/compute.js';
import { familyOf } from '../lib/types.js';
import * as f from './format.js';

export const view = { exercise: null, sport: null };

function panel(title, sub, ...body) {
  return h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h3', null, title), sub ? h('p', null, sub) : null), body);
}

function stat(label, value, unit, sub) {
  return h('div', { class: 'tile' }, h('p', { class: 'tile-label' }, label), h('p', { class: 'tile-value' }, value, unit ? h('span', { class: 'tile-unit' }, ' ' + unit) : null), sub ? h('p', { class: 'tile-sub' }, sub) : null);
}

function chartBox(draw) {
  // Drawn after it is in the page, so the chart can take the width it is given.
  const box = h('div', { class: 'chart-box' });
  requestAnimationFrame(function () {
    if (box.isConnected) box.appendChild(draw(Math.max(280, box.clientWidth)));
  });
  return box;
}

/* Showing up --------------------------------------------------------------- */

function consistency(state) {
  const { workouts, settings, today } = state;
  const goal = settings.goal_per_week;
  const thisWeek = weekOf(today, settings.week_start);
  const count = 12;
  const weeks = Array.from({ length: count }, (_, i) => addDays(thisWeek, -7 * (count - 1 - i)));
  const per = new Map(weeks.map((w) => [w, []]));
  for (const w of workouts) {
    const k = weekOf(w.date, settings.week_start);
    if (per.has(k)) per.get(k).push(w);
  }
  const bars = weeks.map(function (wk) {
    const list = per.get(wk);
    const time = list.reduce((s, w) => s + (w.duration_s || 0), 0);
    return {
      label: f.dateMedium(wk),
      value: list.length,
      met: list.length >= goal,
      current: wk === thisWeek,
      strong: list.length + (list.length === 1 ? ' session' : ' sessions'),
      lines: ['Week of ' + f.dateMedium(wk), list.length >= goal ? 'Goal met' : goal - list.length + ' short of ' + goal].concat(time ? [f.duration(time)] : [])
    };
  });
  const hit = bars.filter((b) => b.met).length;
  const total = bars.reduce((s, b) => s + b.value, 0);
  return panel(
    'Showing up',
    'Sessions per week, last ' + count + ' weeks',
    h('div', { class: 'tile-row' }, stat('Weeks at goal', hit, 'of ' + count), stat('Average', (total / count).toFixed(1), 'a week', 'goal is ' + goal), stat('Total', total, total === 1 ? 'session' : 'sessions')),
    chartBox((width) => columns(bars, { width: width, height: 190, target: goal, targetLabel: 'goal ' + goal, label: 'Sessions per week for the last ' + count + ' weeks' })),
    h('p', { class: 'legend' }, h('i', { class: 'key key-met' }), 'met the goal', h('i', { class: 'key key-miss' }), 'fell short')
  );
}

/* Strength ----------------------------------------------------------------- */

/** Every exercise that has sets, with one summary per session, oldest first. */
function exerciseHistory(state) {
  const map = new Map();
  const ordered = state.workouts.slice().reverse();
  for (const w of ordered) {
    for (const e of w.exercises || []) {
      const sets = e.sets || [];
      if (!sets.length) continue;
      const key = exerciseKey(e.name);
      if (!map.has(key)) map.set(key, { key: key, name: e.name, bw: false, sessions: [] });
      const entry = map.get(key);
      entry.name = e.name;
      if (e.bw) entry.bw = true;
      const top = topSet(e);
      const reps = Math.max(0, ...sets.map((s) => s.reps || 0));
      const secs = Math.max(0, ...sets.map((s) => s.secs || 0));
      const last = entry.sessions[entry.sessions.length - 1];
      const row = { date: w.date, exercise: e, top: top, reps: reps, secs: secs, volume: exerciseVolumeKg(e, state.settings.bodyweight_kg), max: top ? estimatedMax(top.weight_kg, top.reps) : 0 };
      // Two entries of one exercise in a session (two rounds): keep the better.
      if (last && last.date === w.date) {
        if ((row.top ? row.top.weight_kg : 0) > (last.top ? last.top.weight_kg : 0) || (!row.top && !last.top && (row.reps > last.reps || row.secs > last.secs))) entry.sessions[entry.sessions.length - 1] = Object.assign(row, { volume: row.volume + last.volume });
        else last.volume += row.volume;
      } else entry.sessions.push(row);
    }
  }
  // Most-trained first; between equals, the one that moves the most weight.
  const load = (x) => x.sessions[x.sessions.length - 1].volume;
  return [...map.values()].sort((a, b) => b.sessions.length - a.sessions.length || load(b) - load(a) || (a.name < b.name ? -1 : 1));
}

function strength(state, redraw) {
  const settings = state.settings;
  const all = exerciseHistory(state);
  if (!all.length) {
    return panel('Getting stronger', 'Top set per session', h('p', { class: 'panel-empty' }, 'List the exercises in a workout and each one gets its own line here.'));
  }
  if (!all.some((x) => x.key === view.exercise)) view.exercise = (all.find((x) => x.sessions.some((s) => s.top)) || all[0]).key;
  const ex = all.find((x) => x.key === view.exercise);
  const kind = ex.sessions.some((s) => s.top) ? 'weight' : ex.sessions.some((s) => s.reps) ? 'reps' : 'secs';
  const unit = f.weightUnit(settings);
  const plus = ex.bw ? '+' : '';

  const value = (s) => (kind === 'weight' ? (s.top ? f.fromKg(s.top.weight_kg, settings) : null) : kind === 'reps' ? s.reps || null : s.secs || null);
  const show = (v) => (kind === 'weight' ? plus + Math.round(v * 10) / 10 + ' ' + unit : kind === 'reps' ? Math.round(v) + ' reps' : Math.round(v) + ' s');
  const rows = ex.sessions.filter((s) => value(s) !== null);
  const bestVal = Math.max(...rows.map(value));
  const firstBest = rows.find((s) => value(s) === bestVal);
  const first = rows[0];
  const latest = rows[rows.length - 1];
  const change = rows.length > 1 ? value(latest) - value(first) : null;

  const picker = h(
    'select',
    { class: 'picker', 'aria-label': 'Exercise', onchange: (e) => { view.exercise = e.target.value; redraw(); } },
    all.map((x) => h('option', { value: x.key, selected: x.key === view.exercise }, x.name + '  (' + x.sessions.length + ')'))
  );

  const points = rows.map((s) => ({
    x: toDate(s.date).getTime(),
    y: value(s),
    best: s === firstBest && rows.length > 1,
    strong: show(value(s)),
    lines: [f.dateMedium(s.date), f.setsSummary(s.exercise, settings)]
  }));

  const chart =
    rows.length > 1
      ? chartBox((width) => trend(points, { width: width, height: 210, label: ex.name + ', best set per session', format: (v) => (kind === 'weight' ? plus + Math.round(v) : Math.round(v)), xLabel: (ms) => f.dateMedium(new Date(ms).toISOString().slice(0, 10)) }))
      : h('p', { class: 'panel-empty' }, 'One session so far. The line starts with the second.');

  const table = h(
    'table',
    { class: 'splits' },
    h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Sets'), kind === 'weight' ? h('th', null, 'Est. max') : null, h('th', null, 'Volume'))),
    h(
      'tbody',
      null,
      rows
        .slice()
        .reverse()
        .slice(0, 12)
        .map((s) =>
          h(
            'tr',
            { class: s === firstBest && rows.length > 1 ? 'is-best' : null },
            h('td', null, f.dateMedium(s.date)),
            h('td', null, f.setsSummary(s.exercise, settings), s === firstBest && rows.length > 1 ? h('span', { class: 'pr' }, 'Best') : null),
            kind === 'weight' ? h('td', null, s.max ? plus + Math.round(f.fromKg(s.max, settings)) + ' ' + unit : '') : null,
            h('td', null, s.volume ? f.volume(s.volume, settings) : '')
          )
        )
    )
  );

  return panel(
    'Getting stronger',
    kind === 'weight' ? 'Heaviest set per session' + (ex.bw ? ', load added to bodyweight' : '') : kind === 'reps' ? 'Most reps in a set, per session' : 'Longest hold per session',
    h('div', { class: 'panel-tools' }, picker),
    h(
      'div',
      { class: 'tile-row' },
      stat('Best', show(bestVal).replace(/ \S+$/, ''), show(bestVal).split(' ').pop(), f.dateMedium(firstBest.date)),
      stat('Latest', show(value(latest)).replace(/ \S+$/, ''), show(value(latest)).split(' ').pop(), f.dateMedium(latest.date)),
      stat('Since the first', change === null ? '—' : (change > 0 ? '+' : '') + Math.round(change * 10) / 10, change === null ? '' : show(1).split(' ').pop(), rows.length + (rows.length === 1 ? ' session' : ' sessions'))
    ),
    chart,
    table
  );
}

/* Endurance ---------------------------------------------------------------- */

const SPORTS = [
  ['run', 'Run'],
  ['bike', 'Bike'],
  ['swim', 'Swim']
];

function endurance(state, redraw) {
  const settings = state.settings;
  const bySport = new Map(SPORTS.map(([id]) => [id, []]));
  for (const w of state.workouts) {
    const fam = familyOf(w.type, settings);
    if (bySport.has(fam) && w.metrics && w.metrics.distance_m && w.duration_s) bySport.get(fam).push(w);
  }
  const have = SPORTS.filter(([id]) => bySport.get(id).length);
  if (!have.length) {
    return panel(
      'Getting faster',
      'Pace and distance for runs, rides and swims',
      h('p', { class: 'panel-empty' }, 'No runs, rides or swims with a distance yet. Connect Strava in Settings and they arrive on their own, splits included.')
    );
  }
  if (!have.some(([id]) => id === view.sport)) view.sport = have[0][0];
  const sport = view.sport;
  const list = bySport.get(sport).slice().reverse(); // oldest first
  const since = addDays(state.today, -27);
  const recent = list.filter((w) => w.date >= since);
  const dist = (arr) => arr.reduce((s, w) => s + w.metrics.distance_m, 0);
  const paceOf = (w) => f.pace(sport, w.metrics.distance_m, w.duration_s, settings);
  const longest = list.reduce((a, b) => (b.metrics.distance_m > a.metrics.distance_m ? b : a));
  const fastest = list.reduce((a, b) => (paceOf(b).sort < paceOf(a).sort ? b : a));

  const tabs = h(
    'div',
    { class: 'seg', role: 'tablist', 'aria-label': 'Sport' },
    have.map(([id, name]) => h('button', { class: 'seg-btn' + (id === sport ? ' is-on' : ''), type: 'button', role: 'tab', 'aria-selected': id === sport ? 'true' : 'false', onclick: () => { view.sport = id; redraw(); } }, name))
  );

  // Pace as a plain number so it can be plotted: seconds per unit on foot and in water, speed on a bike.
  const points = list.map((w) => ({
    x: toDate(w.date).getTime(),
    y: sport === 'bike' ? -paceOf(w).sort : paceOf(w).sort,
    best: w === fastest && list.length > 1,
    strong: paceOf(w).value + ' ' + paceOf(w).unit,
    lines: [f.dateMedium(w.date) + (w.title ? ' · ' + w.title : ''), f.distance(w.metrics.distance_m, sport, settings) + ' in ' + f.clock(w.duration_s)]
  }));
  const chart =
    list.length > 1
      ? chartBox((width) =>
          trend(points, {
            width: width,
            height: 210,
            invert: sport !== 'bike',
            label: 'Average ' + (sport === 'bike' ? 'speed' : 'pace') + ' per session, faster is higher',
            format: (v) => (sport === 'bike' ? v.toFixed(1) : f.clock(v)),
            xLabel: (ms) => f.dateMedium(new Date(ms).toISOString().slice(0, 10))
          })
        )
      : h('p', { class: 'panel-empty' }, 'One session so far. The line starts with the second.');

  // Fastest time at each standard distance, across every run Strava has timed.
  const efforts = new Map();
  for (const w of list) {
    for (const e of w.best_efforts || []) {
      const cur = efforts.get(e.name);
      if (!cur || e.time_s < cur.time_s) efforts.set(e.name, { name: e.name, time_s: e.time_s, distance_m: e.distance_m || 0, date: w.date });
    }
  }
  const best = [...efforts.values()].sort((a, b) => a.distance_m - b.distance_m);

  return panel(
    'Getting faster',
    'Average ' + (sport === 'bike' ? 'speed' : 'pace') + ' per session. Up is faster.',
    h('div', { class: 'panel-tools' }, tabs),
    h(
      'div',
      { class: 'tile-row' },
      stat('Last 28 days', f.distanceNumber(dist(recent), sport, settings), f.distanceUnit(sport, settings), recent.length + (recent.length === 1 ? ' session' : ' sessions')),
      stat('Longest', f.distanceNumber(longest.metrics.distance_m, sport, settings), f.distanceUnit(sport, settings), f.dateMedium(longest.date)),
      stat('Fastest', paceOf(fastest).value, paceOf(fastest).unit, f.dateMedium(fastest.date) + ' · ' + f.distance(fastest.metrics.distance_m, sport, settings))
    ),
    chart,
    best.length
      ? h(
          'div',
          { class: 'efforts-box' },
          h('h4', null, 'Best times'),
          h('table', { class: 'splits' }, h('tbody', null, best.map((e) => h('tr', null, h('td', null, e.name), h('td', null, f.clock(e.time_s)), h('td', null, f.dateMedium(e.date))))))
        )
      : null,
    h(
      'table',
      { class: 'splits' },
      h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Distance'), h('th', null, 'Time'), h('th', null, sport === 'bike' ? 'Speed' : 'Pace'), h('th', null, 'HR'))),
      h(
        'tbody',
        null,
        list
          .slice()
          .reverse()
          .slice(0, 12)
          .map((w) =>
            h(
              'tr',
              { class: w === fastest && list.length > 1 ? 'is-best' : null },
              h('td', null, f.dateMedium(w.date)),
              h('td', null, f.distance(w.metrics.distance_m, sport, settings)),
              h('td', null, f.clock(w.duration_s)),
              h('td', null, paceOf(w).value, w === fastest && list.length > 1 ? h('span', { class: 'pr' }, 'Fastest') : null),
              h('td', null, w.metrics.avg_hr ? Math.round(w.metrics.avg_hr) : '')
            )
          )
      )
    )
  );
}

export function renderProgress(root, state, redraw) {
  mount(root, consistency(state), strength(state, redraw), endurance(state, redraw));
}
