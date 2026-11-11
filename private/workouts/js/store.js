/*
 * store.js — the app's one copy of the data, and every way to change it.
 *
 * Views read `state` and call these actions; after each change every view is
 * told to redraw. The last good copy of the log is kept in localStorage so the
 * page paints at once on a slow gym connection, then catches up.
 */

import { api } from '/private/assets/session.js';
import { toISO } from '../lib/compute.js';

const CACHE_KEY = 'mg.workouts.cache.v1';
const SYNC_EVERY_MS = 10 * 60 * 1000;

export const state = {
  ready: false,
  workouts: [],
  settings: {
    goal_per_week: 5,
    week_start: 1,
    units: { weight: 'lb', distance: 'mi', swim: 'yd' },
    bodyweight_kg: null,
    types: []
  },
  strava: null,
  syncing: false,
  today: toISO(new Date())
};

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
}
function changed() {
  state.today = toISO(new Date());
  for (const fn of listeners) fn(state);
}

function sortLog() {
  state.workouts.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const sa = a.start || a.created_at || '';
    const sb = b.start || b.created_at || '';
    return sa < sb ? 1 : sa > sb ? -1 : 0;
  });
}

function remember() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ workouts: state.workouts, settings: state.settings }));
  } catch (e) {
    /* private mode or full: the cache is a convenience, not a requirement */
  }
}

function recall() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (raw && Array.isArray(raw.workouts) && raw.settings) return raw;
  } catch (e) {
    /* ignore a damaged cache */
  }
  return null;
}

function put(workout) {
  const at = state.workouts.findIndex((w) => w.id === workout.id);
  if (at >= 0) state.workouts[at] = workout;
  else state.workouts.push(workout);
  sortLog();
  remember();
  changed();
}

/* ------------------------------------------------------------------- Load */

export async function load() {
  const cached = recall();
  if (cached) {
    state.workouts = cached.workouts;
    state.settings = cached.settings;
    state.ready = true;
    changed();
  }
  await refresh();
  loadStrava().then(maybeSync);
}

export async function refresh() {
  const out = await api('workouts');
  state.workouts = out.workouts;
  state.settings = out.settings;
  state.ready = true;
  sortLog();
  remember();
  changed();
}

/* ---------------------------------------------------------------- Workouts */

export async function createWorkout(payload) {
  const out = await api('workouts', { method: 'POST', body: payload });
  put(out.workout);
  return out.workout;
}

export async function patchWorkout(id, patch) {
  const out = await api('workouts/' + id, { method: 'PATCH', body: patch });
  put(out.workout);
  return out.workout;
}

export async function deleteWorkout(id) {
  await api('workouts/' + id, { method: 'DELETE' });
  state.workouts = state.workouts.filter((w) => w.id !== id);
  remember();
  changed();
}

export async function mergeWorkout(fromId, intoId) {
  const out = await api('workouts/' + fromId + '/merge', { method: 'POST', body: { into: intoId } });
  state.workouts = state.workouts.filter((w) => w.id !== fromId);
  put(out.workout);
  return out.workout;
}

export async function saveSettings(patch) {
  const out = await api('settings', { method: 'PUT', body: patch });
  state.settings = out.settings;
  remember();
  changed();
}

/* ------------------------------------------------------------------ Strava */

export async function loadStrava() {
  try {
    state.strava = await api('strava/status');
  } catch (e) {
    state.strava = null;
  }
  changed();
  return state.strava;
}

function maybeSync() {
  const s = state.strava;
  if (!s || !s.connected) return;
  const last = s.last_sync ? Date.parse(s.last_sync.at) : 0;
  if (Date.now() - last > SYNC_EVERY_MS) sync(7).catch(() => {});
}

/**
 * Ask Strava for anything new. A long history arrives in several passes; this
 * keeps asking until the server says nothing is left.
 */
export async function sync(days, onProgress) {
  if (state.syncing) return null;
  state.syncing = true;
  changed();
  const total = { created: 0, attached: 0, updated: 0 };
  try {
    for (let pass = 0; pass < 30; pass++) {
      const out = (await api('strava/sync', { method: 'POST', body: { days: days } })).result;
      total.created += out.created;
      total.attached += out.attached;
      total.updated += out.updated;
      if (onProgress) onProgress(total, out.remaining);
      if (!out.remaining) break;
    }
    if (total.created || total.attached || total.updated) await refresh();
    return total;
  } finally {
    state.syncing = false;
    await loadStrava();
  }
}

export async function disconnectStrava() {
  state.strava = await api('strava/disconnect', { method: 'POST', body: {} });
  changed();
}

export async function enablePush() {
  state.strava = await api('strava/subscribe', { method: 'POST', body: {} });
  changed();
}
