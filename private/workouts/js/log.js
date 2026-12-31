/*
 * log.js: the list of workouts: one compact line each, opening in place.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { typeOf, allTypes, familyOf } from '../lib/types.js';
import { workoutVolumeKg, volumeIsPartial, exerciseVolumeKg, weekOf, findRecords } from '../lib/compute.js';
import * as f from './format.js';

export const ui = {
  filter: 'all',
  open: new Set(),
  shown: 60
};

function isCardio(family) {
  return family === 'run' || family === 'bike' || family === 'swim' || family === 'other';
}

function setCount(w) {
  return (w.exercises || []).reduce((n, e) => n + (e.sets || []).length, 0);
}

export function chip(type, settings) {
  const t = typeOf(type, settings);
  return h('span', { class: 'chip' + (t.placeholder ? ' is-placeholder' : ''), dataset: { type: t.id, family: t.family } }, h('i', { 'aria-hidden': 'true' }), t.short || t.name);
}

/** The three numbers on a collapsed row: time, how much, how hard. */
function rowNumbers(w, settings) {
  const family = familyOf(w.type, settings);
  const m = w.metrics || {};
  const out = [null, null, null];
  if (isCardio(family) && m.distance_m) {
    out[0] = { v: f.distanceNumber(m.distance_m, family, settings), u: f.distanceUnit(family, settings) };
    if (w.duration_s) out[1] = { v: f.clock(w.duration_s), u: '' };
    const p = f.pace(family, m.distance_m, w.duration_s, settings);
    if (p) out[2] = { v: p.value, u: p.unit };
    return out;
  }
  const vol = workoutVolumeKg(w, settings);
  const n = (w.exercises || []).length;
  if (vol > 0) out[0] = { v: f.volume(vol, settings).replace(/ \w+$/, ''), u: f.weightUnit(settings) };
  if (w.duration_s) out[1] = { v: f.duration(w.duration_s), u: '' };
  if (n) out[2] = { v: String(n), u: n === 1 ? 'exercise' : 'exercises' };
  return out;
}

function numberCell(n) {
  return h('span', { class: 'num' }, n ? [h('b', null, n.v), n.u ? h('small', null, ' ' + n.u) : null] : h('span', { class: 'num-empty' }));
}

/* Detail ------------------------------------------------------------------- */

function tile(label, value, unit, note) {
  return h('div', { class: 'fact' }, h('dt', null, label), h('dd', null, value, unit ? h('small', null, ' ' + unit) : null, note ? h('em', null, note) : null));
}

function facts(w, settings) {
  const family = familyOf(w.type, settings);
  const m = w.metrics || {};
  const out = [];
  if (w.duration_s) out.push(tile('Time', isCardio(family) ? f.clock(w.duration_s) : f.duration(w.duration_s)));
  if (isCardio(family) && m.distance_m) {
    out.push(tile('Distance', f.distanceNumber(m.distance_m, family, settings), f.distanceUnit(family, settings)));
    const p = f.pace(family, m.distance_m, w.duration_s, settings);
    if (p) out.push(tile(family === 'bike' ? 'Speed' : 'Pace', p.value, p.unit));
  }
  if (m.elev_m) out.push(tile('Climb', f.elevation(m.elev_m, settings)));
  const vol = workoutVolumeKg(w, settings);
  if (vol > 0) out.push(tile('Volume', f.volume(vol, settings).replace(/ \w+$/, ''), f.weightUnit(settings), volumeIsPartial(w, settings) ? 'added load' : null));
  if ((w.exercises || []).length) {
    out.push(tile('Exercises', (w.exercises || []).length));
    if (setCount(w)) out.push(tile('Sets', setCount(w)));
  }
  if (m.avg_watts) out.push(tile('Power', Math.round(m.avg_watts), 'W'));
  if (m.avg_hr) out.push(tile('Avg HR', Math.round(m.avg_hr), 'bpm'));
  if (m.max_hr) out.push(tile('Max HR', Math.round(m.max_hr), 'bpm'));
  if (m.calories) out.push(tile('Energy', Math.round(m.calories).toLocaleString('en-US'), 'kcal'));
  if (w.effort) out.push(tile('Effort', w.effort, '/ 10'));
  return out;
}

function exerciseRow(w, e, ei, settings, records) {
  const sets = e.sets || [];
  const anyNote = sets.some((s) => s.note);
  const texts = sets.map((s) => f.setText(e, s, settings));
  const uniform = sets.length > 1 && !anyNote && texts.every((t) => t === texts[0]);
  const hasWeight = sets.some((s) => s.weight_kg != null);
  const isPR = (si) => records.has(w.id + ':' + ei + ':' + si);

  let body;
  if (!sets.length) {
    body = null;
  } else if (anyNote) {
    body = h(
      'ol',
      { class: 'set-lines' },
      sets.map((s, si) =>
        h('li', null, h('b', null, texts[si] + (s.weight_kg != null ? ' ' + f.weightUnit(settings) : '')), isPR(si) ? h('span', { class: 'pr' }, 'Best') : null, s.note ? h('span', null, s.note) : null)
      )
    );
  } else if (uniform || sets.length === 1) {
    body = h('p', { class: 'set-summary' }, f.setsSummary(e, settings), sets.some((_, si) => isPR(si)) ? h('span', { class: 'pr' }, 'Best') : null);
  } else {
    body = h(
      'p',
      { class: 'set-chips' },
      // The unit rides in the last chip so it can never wrap onto a line of its own.
      sets.map((s, si) =>
        h(
          'span',
          { class: 'set' + (isPR(si) ? ' is-pr' : '') },
          texts[si],
          si === sets.length - 1 && (hasWeight || e.per_side) ? h('small', null, (hasWeight ? f.weightUnit(settings) : '') + (e.per_side ? ' /side' : '')) : null,
          isPR(si) ? h('span', { class: 'pr' }, 'Best') : null
        )
      )
    );
  }

  const vol = exerciseVolumeKg(e, settings.bodyweight_kg);
  return h(
    'li',
    { class: 'ex' },
    h('div', { class: 'ex-name' }, e.name, e.note ? h('span', { class: 'ex-note' }, e.note) : null),
    h('div', { class: 'ex-sets' }, body),
    h('div', { class: 'ex-vol' }, vol > 0 ? f.volume(vol, settings) : '')
  );
}

function exerciseList(w, settings, records) {
  const groups = [];
  (w.exercises || []).forEach(function (e, i) {
    const name = e.section || '';
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.items.push([e, i]);
    else groups.push({ name: name, items: [[e, i]] });
  });
  return groups.map(function (g) {
    // A section of bare names (stretches, prehab) reads better as one line.
    const bare = g.items.every(([e]) => !(e.sets || []).length && !e.note);
    return h(
      'section',
      { class: 'ex-group' },
      g.name ? h('h4', null, g.name) : null,
      bare
        ? h('p', { class: 'ex-bare' }, g.items.map(([e]) => e.name).join('  ·  '))
        : h('ul', { class: 'ex-list' }, g.items.map(([e, i]) => exerciseRow(w, e, i, settings, records)))
    );
  });
}

function splitsTable(w, settings) {
  const family = familyOf(w.type, settings);
  const splits = w.splits || [];
  if (!splits.length) return null;
  const paces = splits.map((s) => f.pace(family, s.distance_m, s.time_s, settings));
  const full = splits.map((s) => s.distance_m >= (splits[0].distance_m || 0) * 0.9);
  let best = -1;
  paces.forEach(function (p, i) {
    if (p && full[i] && (best < 0 || p.sort < paces[best].sort)) best = i;
  });
  const anyHr = splits.some((s) => s.avg_hr);
  const anyElev = splits.some((s) => s.elev_m);
  return h(
    'section',
    { class: 'ex-group' },
    h('h4', null, family === 'run' ? 'Splits' : 'Laps'),
    h(
      'table',
      { class: 'splits' },
      h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Dist'), h('th', null, 'Time'), h('th', null, family === 'bike' ? 'Speed' : 'Pace'), anyElev ? h('th', null, 'Elev') : null, anyHr ? h('th', null, 'HR') : null)),
      h(
        'tbody',
        null,
        splits.map((s, i) =>
          h(
            'tr',
            { class: i === best ? 'is-best' : null },
            h('td', null, s.label && !/^Lap \d+$/i.test(s.label) ? s.label : i + 1),
            h('td', null, f.distance(s.distance_m, family, settings)),
            h('td', null, f.clock(s.time_s)),
            h('td', null, paces[i] ? paces[i].value : '', i === best ? h('span', { class: 'pr' }, 'Fastest') : null),
            anyElev ? h('td', null, s.elev_m != null ? (s.elev_m > 0 ? '+' : '') + f.elevation(s.elev_m, settings) : '') : null,
            anyHr ? h('td', null, s.avg_hr ? Math.round(s.avg_hr) : '') : null
          )
        )
      )
    )
  );
}

function detail(w, state, actions) {
  const settings = state.settings;
  const t = typeOf(w.type, settings);
  const sameDay = state.workouts.filter((o) => o.date === w.date && o.id !== w.id);

  const sources = (w.sources || []).map(function (s) {
    const label = (s.provider === 'strava' ? 'Strava' : 'Garmin') + (s.device && s.provider === 'strava' ? ' · ' + s.device : '');
    return s.url ? h('a', { class: 'source', href: s.url, target: '_blank', rel: 'noopener noreferrer' }, label, ' ↗') : h('span', { class: 'source' }, label);
  });

  let armed = null;
  const del = h(
    'button',
    {
      class: 'act act-danger',
      type: 'button',
      onclick: function () {
        if (armed) return actions.remove(w);
        del.lastChild.textContent = 'Tap again to delete';
        del.classList.add('is-armed');
        armed = setTimeout(function () {
          armed = null;
          del.lastChild.textContent = 'Delete';
          del.classList.remove('is-armed');
        }, 3500);
      }
    },
    icon('trash', 16),
    h('span', null, 'Delete')
  );

  const relabel = t.placeholder
    ? h(
        'div',
        { class: 'relabel' },
        h('p', null, 'A watch recorded this as a plain workout. What was it?'),
        h(
          'div',
          { class: 'chips' },
          allTypes(settings)
            .filter((x) => !x.placeholder && (x.family === 'strength' || x.family === 'mobility'))
            .map((x) => h('button', { class: 'chip chip-btn', type: 'button', dataset: { type: x.id, family: x.family }, onclick: () => actions.relabel(w, x.id) }, h('i', { 'aria-hidden': 'true' }), x.short))
        )
      )
    : null;

  const efforts = (w.best_efforts || []).length
    ? h('section', { class: 'ex-group' }, h('h4', null, 'Best efforts in this run'), h('p', { class: 'efforts' }, w.best_efforts.map((e) => h('span', { class: 'set' + (e.pr ? ' is-pr' : '') }, e.name + '  ' + f.clock(e.time_s), e.pr ? h('span', { class: 'pr' }, 'PR') : null))))
    : null;

  return h(
    'div',
    { class: 'detail', id: 'detail-' + w.id },
    h(
      'div',
      { class: 'detail-top' },
      h('p', { class: 'detail-date' }, f.dateLong(w.date), (w.tags || []).map((tag) => h('span', { class: 'tag' }, tag)), sources),
      h(
        'div',
        { class: 'acts' },
        h('button', { class: 'act', type: 'button', onclick: () => actions.edit(w) }, icon('edit', 16), h('span', null, 'Edit')),
        h('button', { class: 'act', type: 'button', title: 'Start a new workout from this one', onclick: () => actions.repeat(w) }, icon('copy', 16), h('span', null, 'Repeat')),
        sameDay.map((o) => h('button', { class: 'act', type: 'button', title: 'These are the same session', onclick: () => actions.merge(w, o) }, icon('merge', 16), h('span', null, 'Merge into ' + (o.title || typeOf(o.type, settings).short)))),
        del
      )
    ),
    relabel,
    h('dl', { class: 'facts' }, facts(w, settings)),
    exerciseList(w, settings, state.records),
    splitsTable(w, settings),
    efforts,
    w.notes ? h('section', { class: 'ex-group' }, h('h4', null, 'Notes'), h('p', { class: 'notes' }, w.notes)) : null,
    !facts(w, settings).length && !(w.exercises || []).length && !w.notes ? h('p', { class: 'detail-empty' }, 'Nothing recorded beyond the date and label. Edit to add the details.') : null
  );
}

/* Rows --------------------------------------------------------------------- */

function row(w, state, actions) {
  const settings = state.settings;
  const d = f.dayShort(w.date);
  const open = ui.open.has(w.id);
  const nums = rowNumbers(w, settings);
  const t = typeOf(w.type, settings);

  const head = h(
    'button',
    {
      class: 'row-head',
      type: 'button',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': 'detail-' + w.id,
      onclick: function () {
        if (ui.open.has(w.id)) ui.open.delete(w.id);
        else ui.open.add(w.id);
        actions.redraw();
      }
    },
    h('span', { class: 'row-date' }, h('span', null, d.weekday), h('b', null, d.day)),
    h('span', { class: 'row-chip' }, chip(w.type, settings)),
    h(
      'span',
      { class: 'row-title' },
      h('span', { class: 'row-name' }, w.title || t.name),
      (w.tags || []).length ? h('span', { class: 'row-tags' }, w.tags.join(' · ')) : null,
      (w.sources || []).length ? h('span', { class: 'row-src', title: 'Synced from ' + w.sources.map((s) => s.provider).join(' and ') }, icon('link', 13)) : null
    ),
    h('span', { class: 'row-nums' }, nums.map(numberCell)),
    h('span', { class: 'row-chev' }, icon('chevron', 18))
  );

  return h('li', { class: 'row' + (open ? ' is-open' : ''), dataset: { id: w.id, family: t.family, type: t.id } }, head, open ? detail(w, state, actions) : null);
}

function filterBar(state, actions) {
  const counts = new Map();
  for (const w of state.workouts) counts.set(w.type, (counts.get(w.type) || 0) + 1);
  const present = allTypes(state.settings).filter((t) => counts.has(t.id));
  if (present.length < 2) return null;
  if (ui.filter !== 'all' && !counts.has(ui.filter)) ui.filter = 'all';
  const button = (id, label, n, t) =>
    h(
      'button',
      {
        class: 'chip chip-btn' + (ui.filter === id ? ' is-on' : ''),
        type: 'button',
        'aria-pressed': ui.filter === id ? 'true' : 'false',
        dataset: t ? { type: t.id, family: t.family } : {},
        onclick: function () {
          ui.filter = id;
          ui.shown = 60;
          actions.redraw();
        }
      },
      t ? h('i', { 'aria-hidden': 'true' }) : null,
      label,
      h('small', null, n)
    );
  return h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter by label' }, button('all', 'All', state.workouts.length), present.map((t) => button(t.id, t.short, counts.get(t.id), t)));
}

export function renderLog(root, state, actions) {
  const settings = state.settings;
  state.records = findRecords(state.workouts);

  if (!state.workouts.length) {
    return mount(
      root,
      h('div', { class: 'empty' }, h('h3', null, 'Nothing logged yet'), h('p', null, 'Log a workout by hand, or connect Strava in Settings and let the last few months arrive on their own.'), h('button', { class: 'primary', type: 'button', onclick: actions.add }, icon('plus', 18), 'Log workout'))
    );
  }

  const list = ui.filter === 'all' ? state.workouts : state.workouts.filter((w) => w.type === ui.filter);
  const visible = list.slice(0, ui.shown);

  const weeks = [];
  for (const w of visible) {
    const key = weekOf(w.date, settings.week_start);
    const last = weeks[weeks.length - 1];
    if (last && last.key === key) last.items.push(w);
    else weeks.push({ key: key, items: [w] });
  }
  const thisWeek = weekOf(state.today, settings.week_start);

  const sections = weeks.map(function (wk) {
    // Counted from the whole log, so a filter never makes a week look thinner than it was.
    const all = state.workouts.filter((w) => weekOf(w.date, settings.week_start) === wk.key);
    const time = all.reduce((s, w) => s + (w.duration_s || 0), 0);
    const met = all.length >= settings.goal_per_week;
    return h(
      'section',
      { class: 'week' },
      h(
        'header',
        { class: 'week-head' },
        h('h3', null, wk.key === thisWeek ? 'This week' : f.weekRange(wk.key)),
        h('p', null, h('span', { class: 'week-count' + (met ? ' is-met' : '') }, all.length + ' of ' + settings.goal_per_week), time ? ' · ' + f.duration(time) : '')
      ),
      h('ul', { class: 'rows' }, wk.items.map((w) => row(w, state, actions)))
    );
  });

  mount(
    root,
    filterBar(state, actions),
    sections,
    list.length > visible.length
      ? h(
          'button',
          {
            class: 'more',
            type: 'button',
            onclick: function () {
              ui.shown += 120;
              actions.redraw();
            }
          },
          'Show older (' + (list.length - visible.length) + ' more)'
        )
      : null
  );
}

export { toast };
