/*
 * app.js — wires the pieces together: load, draw, redraw on every change.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, subscribe, load, patchWorkout, deleteWorkout, mergeWorkout, sync } from './store.js';
import { renderDash } from './dash.js';
import { renderLog, ui } from './log.js';
import { renderProgress } from './progress.js';
import { openNew, openEdit } from './editor.js';
import { openSettings } from './settings.js';
import { ago } from './format.js';
import { typeOf } from '../lib/types.js';

const el = (id) => document.getElementById(id);
let tab = location.hash === '#progress' ? 'progress' : 'log';

function reveal(workout) {
  ui.filter = 'all';
  ui.open.add(workout.id);
  setTab('log');
  requestAnimationFrame(function () {
    const row = document.querySelector('.row[data-id="' + workout.id + '"]');
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

const actions = {
  redraw: draw,
  add: () => openNew(null, reveal),
  edit: (w) => openEdit(w, reveal),
  repeat: (w) => openNew({ repeat: w }, reveal),
  openSettings: openSettings,
  pickDay: function (cell) {
    const list = state.workouts.filter((w) => w.date === cell.date);
    if (list.length) return reveal(list[0]);
    openNew({ date: cell.date }, reveal);
  },
  relabel: (w, type) => patchWorkout(w.id, { type: type }).then(() => toast('Labeled ' + typeOf(type, state.settings).name + '.')).catch((e) => toast(e.message, 'error')),
  remove: (w) => deleteWorkout(w.id).then(() => toast('Deleted.')).catch((e) => toast(e.message, 'error')),
  merge: (from, into) =>
    mergeWorkout(from.id, into.id)
      .then(function (kept) {
        ui.open.add(kept.id);
        draw();
        toast('Merged into one session.');
      })
      .catch((e) => toast(e.message, 'error'))
};

function setTab(next) {
  tab = next;
  history.replaceState(null, '', next === 'progress' ? '#progress' : location.pathname + location.search);
  draw();
}

function drawSync() {
  const s = state.strava;
  const btn = el('sync');
  btn.hidden = !(s && s.connected);
  if (btn.hidden) return;
  btn.dataset.busy = state.syncing ? '1' : '';
  btn.lastChild.textContent = state.syncing ? 'Syncing…' : 'Strava · ' + (s.last_sync ? ago(s.last_sync.at) : 'not synced yet');
}

function draw() {
  if (!state.ready) return;
  document.body.dataset.ready = '1';
  renderDash(el('dash'), state, actions);
  for (const t of ['log', 'progress']) {
    el('tab-' + t).setAttribute('aria-selected', t === tab ? 'true' : 'false');
    el('view-' + t).hidden = t !== tab;
  }
  if (tab === 'log') renderLog(el('view-log'), state, actions);
  else renderProgress(el('view-progress'), state, draw);
  drawSync();
}

subscribe(draw);

el('tab-log').addEventListener('click', () => setTab('log'));
el('tab-progress').addEventListener('click', () => setTab('progress'));
el('add').addEventListener('click', actions.add);
el('fab').addEventListener('click', actions.add);
el('open-settings').addEventListener('click', openSettings);
mount(el('open-settings'), icon('gear', 20));
mount(el('add'), icon('plus', 18), 'Log workout');
mount(el('fab'), icon('plus', 24));
mount(el('sync'), icon('sync', 15), h('span', null, ''));
el('sync').addEventListener('click', function () {
  sync(14)
    .then((out) => out && toast(out.created + out.attached ? out.created + out.attached + ' new from Strava.' : 'Nothing new on Strava.'))
    .catch((e) => toast(e.message, 'error'));
});

// The heatmap and charts are sized to their container, so they follow a resize or a rotation.
let resizeTimer = null;
let lastWidth = window.innerWidth;
window.addEventListener('resize', function () {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(draw, 150);
});

// Coming back to the tab the next morning: the day has changed, and something may have synced.
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && state.ready) load().catch(() => {});
});

// Back from the Strava consent screen.
const came = new URLSearchParams(location.search).get('strava');
if (came) {
  history.replaceState(null, '', location.pathname);
  const text = {
    connected: 'Strava connected. New uploads will appear on their own.',
    'connected-nopush': 'Strava connected. Instant updates could not be turned on, so new activities arrive when you open the log.',
    failed: 'Strava was not connected. Try again from Settings.'
  }[came];
  if (text) toast(text, came === 'failed' ? 'error' : 'ok');
}

load()
  .then(function () {
    if (came && came !== 'failed') {
      openSettings();
      sync(30).catch(() => {});
    }
  })
  .catch(function (err) {
    if (err.status === 401 || err.status === 503) return; // already on the way to the login page
    if (!state.ready) el('dash').hidden = true; // nothing to show there, so no skeleton either
    if (!state.ready) mount(el('view-log'), h('div', { class: 'empty' }, h('h3', null, 'Could not load the log'), h('p', null, err.message), h('button', { class: 'primary', type: 'button', onclick: () => location.reload() }, 'Try again')));
    else toast('Showing the last copy saved on this device. ' + err.message, 'error');
  });
