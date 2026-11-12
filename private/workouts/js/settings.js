/*
 * settings.js — the goal, the units, the labels, and the connections.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, saveSettings, sync, disconnectStrava, enablePush, loadStrava } from './store.js';
import { signOut } from '/private/assets/session.js';
import { DEFAULT_TYPES, FAMILIES, slug } from '../lib/types.js';
import { KG_PER_LB } from '../lib/compute.js';
import { ago } from './format.js';

let dialog = null;

function seg(label, options, current, onPick) {
  return h(
    'div',
    { class: 'fld' },
    h('span', { class: 'fld-label' }, label),
    h(
      'div',
      { class: 'seg', role: 'radiogroup', 'aria-label': label },
      options.map(([value, text]) => h('button', { class: 'seg-btn' + (value === current ? ' is-on' : ''), type: 'button', role: 'radio', 'aria-checked': value === current ? 'true' : 'false', onclick: () => onPick(value) }, text))
    )
  );
}

async function apply(patch) {
  try {
    await saveSettings(patch);
    draw();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function stravaSection() {
  const s = state.strava;
  const box = h('section', { class: 'set-sec' }, h('h3', null, 'Strava'));
  if (!s) {
    box.appendChild(h('p', { class: 'set-p' }, 'Checking the connection…'));
    return box;
  }
  if (!s.configured) {
    box.appendChild(h('p', { class: 'set-p' }, 'The server has no Strava keys yet. Create an API application at strava.com/settings/api, then add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to the site’s environment variables and redeploy. The README has the steps.'));
    return box;
  }
  if (!s.connected) {
    box.appendChild(h('p', { class: 'set-p' }, 'Connect once and every upload lands in the log by itself, a few seconds after it reaches Strava. Activities already logged by hand are matched, not doubled.'));
    box.appendChild(h('a', { class: 'primary', href: '/api/strava/connect' }, 'Connect Strava'));
    return box;
  }

  const progress = h('p', { class: 'set-p', role: 'status' });
  const days = h('select', { class: 'picker', 'aria-label': 'How far back' }, [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year'], ['3650', 'Everything']].map(([v, t]) => h('option', { value: v, selected: v === '90' }, t)));
  const run = async function (span, button) {
    button.disabled = true;
    progress.textContent = 'Asking Strava…';
    try {
      const out = await sync(span, function (total, remaining) {
        progress.textContent = total.created + total.attached + ' brought in' + (remaining ? ', ' + remaining + ' to go…' : '');
      });
      progress.textContent = out ? out.created + ' new, ' + out.attached + ' matched to workouts already logged, ' + out.updated + ' refreshed.' : 'A sync is already running.';
    } catch (err) {
      progress.textContent = err.message;
    }
    button.disabled = false;
  };

  box.appendChild(
    h(
      'dl',
      { class: 'kv' },
      h('div', null, h('dt', null, 'Account'), h('dd', null, s.athlete || 'Connected')),
      h('div', null, h('dt', null, 'Instant updates'), h('dd', null, s.webhook ? 'On. Strava notifies this site on every upload.' : 'Off. New activities arrive when you open the log, and overnight.')),
      h('div', null, h('dt', null, 'Last checked'), h('dd', null, s.last_sync ? ago(s.last_sync.at) : 'Not yet'))
    )
  );
  const syncBtn = h('button', { class: 'secondary', type: 'button', onclick: () => run(14, syncBtn) }, icon('sync', 16), 'Check now');
  const importBtn = h('button', { class: 'secondary', type: 'button', onclick: () => run(Number(days.value), importBtn) }, 'Import history');
  box.appendChild(h('div', { class: 'opt-row' }, syncBtn, !s.webhook ? h('button', { class: 'secondary', type: 'button', onclick: () => enablePush().then(draw).catch((e) => toast(e.message, 'error')) }, 'Turn on instant updates') : null));
  box.appendChild(h('div', { class: 'opt-row' }, days, importBtn));
  box.appendChild(progress);
  box.appendChild(h('button', { class: 'textbtn danger', type: 'button', onclick: () => disconnectStrava().then(draw).catch((e) => toast(e.message, 'error')) }, 'Disconnect Strava'));
  return box;
}

function draw() {
  const settings = state.settings;
  const lb = settings.units.weight === 'lb';
  const bw = settings.bodyweight_kg ? String(Math.round((lb ? settings.bodyweight_kg / KG_PER_LB : settings.bodyweight_kg) * 10) / 10) : '';

  const goal = h('div', { class: 'stepper' },
    h('button', { class: 'mini', type: 'button', 'aria-label': 'One fewer', disabled: settings.goal_per_week <= 1, onclick: () => apply({ goal_per_week: settings.goal_per_week - 1 }) }, '−'),
    h('output', null, settings.goal_per_week),
    h('button', { class: 'mini', type: 'button', 'aria-label': 'One more', disabled: settings.goal_per_week >= 14, onclick: () => apply({ goal_per_week: settings.goal_per_week + 1 }) }, '+')
  );

  const bwInput = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'not set', value: bw, 'aria-label': 'Bodyweight in ' + (lb ? 'pounds' : 'kilograms') });
  const saveBw = function () {
    const n = Number(bwInput.value);
    const kg = bwInput.value.trim() && Number.isFinite(n) && n > 0 ? (lb ? n * KG_PER_LB : n) : null;
    if ((kg || null) !== (settings.bodyweight_kg || null)) apply({ bodyweight_kg: kg });
  };
  bwInput.addEventListener('change', saveBw);

  const nameIn = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Climbing', 'aria-label': 'New label name' });
  const famIn = h('select', { class: 'picker', 'aria-label': 'Kind of session' }, Object.entries(FAMILIES).map(([id, fam]) => h('option', { value: id }, fam.name)));
  const addLabel = function () {
    const name = nameIn.value.trim();
    const id = slug(name);
    if (!id) return toast('Give the label a name.', 'error');
    if (DEFAULT_TYPES.concat(settings.types).some((t) => t.id === id)) return toast('There is already a label called that.', 'error');
    apply({ types: settings.types.concat([{ id: id, name: name, short: name.slice(0, 14), family: famIn.value }]) });
  };

  const form = h(
    'div',
    { class: 'ed' },
    h('header', { class: 'ed-head' }, h('h2', null, 'Settings'), h('button', { class: 'mini', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close', 20))),
    h(
      'div',
      { class: 'ed-body' },
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'The goal'),
        h('div', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Sessions a week'), goal, h('span', { class: 'fld-hint' }, 'The week counts, the streak, and the line on the chart all measure against this.')),
        seg('Week starts', [[1, 'Monday'], [0, 'Sunday']], settings.week_start, (v) => apply({ week_start: v }))
      ),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Units'),
        seg('Weight', [['lb', 'Pounds'], ['kg', 'Kilograms']], settings.units.weight, (v) => apply({ units: Object.assign({}, settings.units, { weight: v }) })),
        seg('Distance', [['mi', 'Miles'], ['km', 'Kilometres']], settings.units.distance, (v) => apply({ units: Object.assign({}, settings.units, { distance: v }) })),
        seg('Pool', [['yd', 'Yards'], ['m', 'Metres']], settings.units.swim, (v) => apply({ units: Object.assign({}, settings.units, { swim: v }) })),
        h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Bodyweight, ' + (lb ? 'lb' : 'kg')), bwInput, h('span', { class: 'fld-hint' }, 'Optional. With it, pull-ups, dips and push-ups count your own weight toward volume. Without it, only the load you add is counted.'))
      ),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Labels'),
        h('p', { class: 'set-p' }, 'Built in: ' + DEFAULT_TYPES.filter((t) => !t.placeholder).map((t) => t.name).join(', ') + '.'),
        settings.types.length
          ? h('ul', { class: 'label-list' }, settings.types.map((t) => h('li', null, h('span', null, t.name), h('small', null, FAMILIES[t.family].name), h('button', { class: 'mini', type: 'button', 'aria-label': 'Remove ' + t.name, onclick: () => apply({ types: settings.types.filter((x) => x.id !== t.id) }) }, icon('close', 15)))))
          : null,
        h('div', { class: 'opt-row' }, nameIn, famIn, h('button', { class: 'secondary', type: 'button', onclick: addLabel }, 'Add label')),
        h('span', { class: 'fld-hint' }, 'The kind decides which numbers a session carries: a run has distance and pace, strength has volume.')
      ),
      stravaSection(),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Garmin'),
        h('p', { class: 'set-p' }, 'In the Garmin Connect app, open Settings, Connected Apps, Strava, and allow uploads. From then on a watch upload reaches Strava and then this log within seconds, marked with the watch it came from. No second connection to keep alive.'),
        h('p', { class: 'set-p' }, 'A direct Garmin link exists in the code but needs a partner key from Garmin. If both are ever on, a session that arrives twice is recognised by its start time and stored once.')
      ),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Your data'),
        h('div', { class: 'opt-row' }, h('a', { class: 'secondary', href: '/api/export' }, 'Download everything (JSON)'), h('button', { class: 'secondary', type: 'button', onclick: signOut }, 'Sign out'))
      )
    )
  );
  const scroll = dialog.querySelector('.ed-body') ? dialog.querySelector('.ed-body').scrollTop : 0;
  mount(dialog, form);
  dialog.querySelector('.ed-body').scrollTop = scroll;
}

export function openSettings() {
  if (!dialog) {
    dialog = document.getElementById('settings');
    dialog.addEventListener('close', () => document.documentElement.classList.remove('has-dialog'));
  }
  draw();
  document.documentElement.classList.add('has-dialog');
  if (!dialog.open) dialog.showModal();
  loadStrava().then(() => dialog.open && draw());
}
