/*
 * workouts.js — what a workout is, and the rules for changing one.
 *
 * Units are SI at rest: metres, seconds, kilograms. The browser converts for
 * display, so switching between pounds and kilos never rewrites history.
 *
 * `locked` is how the app and the outside world share a workout without
 * fighting. Every field the owner sets by hand is locked; a sync from Strava or
 * Garmin fills in and refreshes only what is not locked. Relabel an imported
 * "Evening Workout" as Upper body and no later sync will undo it.
 */

import crypto from 'node:crypto';
import { getJSON, setJSON } from './store.js';

export const METRIC_KEYS = [
  'distance_m',
  'elev_m',
  'avg_hr',
  'max_hr',
  'calories',
  'volume_kg',
  'avg_watts',
  'np_watts',
  'kilojoules',
  'avg_cadence',
  'avg_speed',
  'max_speed',
  'moving_s',
  'elapsed_s',
  'effort_score'
];

// Fields a provider may write. Anything else is the owner's alone.
const PROVIDER_FIELDS = ['date', 'type', 'title', 'start', 'duration_s'];

const INDEX = 'wk:idx';

export class Invalid extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

/* ------------------------------------------------------------- Sanitizing */

function str(v, max) {
  if (v == null) return '';
  return String(v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function text(v, max) {
  if (v == null) return '';
  return String(v).replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function num(v, min, max) {
  if (v === '' || v == null) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function dateScore(date) {
  return Number(date.replace(/-/g, ''));
}

function cleanSet(s) {
  if (!s || typeof s !== 'object') return null;
  const out = {};
  const reps = num(s.reps, 0, 10000);
  const repsTo = num(s.reps_to, 0, 10000);
  const weight = num(s.weight_kg, 0, 2000);
  const secs = num(s.secs, 0, 86400);
  const dist = num(s.dist_m, 0, 1000000);
  const note = str(s.note, 160);
  if (reps !== undefined) out.reps = reps;
  if (reps !== undefined && repsTo !== undefined && repsTo > reps) out.reps_to = repsTo;
  if (weight !== undefined) out.weight_kg = weight;
  if (secs !== undefined) out.secs = secs;
  if (dist !== undefined) out.dist_m = dist;
  if (note) out.note = note;
  return Object.keys(out).length ? out : null;
}

function cleanExercise(e) {
  if (!e || typeof e !== 'object') return null;
  const name = str(e.name, 100);
  if (!name) return null;
  const out = { name: name };
  const section = str(e.section, 60);
  const note = str(e.note, 400);
  if (section) out.section = section;
  if (note) out.note = note;
  if (e.per_side) out.per_side = true;
  if (e.bw) out.bw = true;
  out.sets = (Array.isArray(e.sets) ? e.sets : []).slice(0, 40).map(cleanSet).filter(Boolean);
  return out;
}

function cleanSplit(s) {
  if (!s || typeof s !== 'object') return null;
  const out = {};
  const distance = num(s.distance_m, 0, 1e7);
  const time = num(s.time_s, 0, 1e6);
  if (distance === undefined || time === undefined) return null;
  out.distance_m = distance;
  out.time_s = time;
  const elev = num(s.elev_m, -10000, 10000);
  const hr = num(s.avg_hr, 0, 260);
  const label = str(s.label, 40);
  if (elev !== undefined) out.elev_m = elev;
  if (hr !== undefined) out.avg_hr = hr;
  if (label) out.label = label;
  return out;
}

function cleanEffort(e) {
  if (!e || typeof e !== 'object') return null;
  const name = str(e.name, 40);
  const time = num(e.time_s, 0, 1e6);
  if (!name || time === undefined) return null;
  const out = { name: name, time_s: time };
  const distance = num(e.distance_m, 0, 1e7);
  if (distance !== undefined) out.distance_m = distance;
  if (e.pr) out.pr = true;
  return out;
}

/**
 * Reduce untrusted input to the fields a workout may hold. Only keys that are
 * present in `input` appear in the result, so the same function serves a full
 * create and a partial edit.
 */
export function sanitize(input, partial) {
  if (!input || typeof input !== 'object') throw new Invalid('Expected a workout object.');
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  if (has('date') || !partial) {
    if (!isDate(input.date)) throw new Invalid('A workout needs a date like 2026-11-09.');
    out.date = input.date;
  }
  if (has('type') || !partial) {
    const type = str(input.type, 24).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(type)) throw new Invalid('A workout needs a label.');
    out.type = type;
  }
  if (has('title')) out.title = str(input.title, 140);
  if (has('tags')) {
    out.tags = (Array.isArray(input.tags) ? input.tags : [])
      .map((t) => str(t, 32))
      .filter(Boolean)
      .slice(0, 12);
  }
  if (has('start')) {
    const d = input.start ? new Date(input.start) : null;
    out.start = d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
  }
  if (has('duration_s')) out.duration_s = num(input.duration_s, 0, 7 * 86400) ?? null;
  if (has('effort')) out.effort = num(input.effort, 1, 10) ?? null;
  if (has('notes')) out.notes = text(input.notes, 6000);
  if (has('metrics')) {
    out.metrics = {};
    const m = input.metrics && typeof input.metrics === 'object' ? input.metrics : {};
    for (const key of METRIC_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(m, key)) continue;
      // null survives so a partial edit can clear a number.
      out.metrics[key] = m[key] === null ? null : num(m[key], 0, 1e9) ?? null;
    }
  }
  if (has('exercises')) {
    out.exercises = (Array.isArray(input.exercises) ? input.exercises : [])
      .slice(0, 80)
      .map(cleanExercise)
      .filter(Boolean);
  }
  if (has('splits')) {
    out.splits = (Array.isArray(input.splits) ? input.splits : []).slice(0, 300).map(cleanSplit).filter(Boolean);
  }
  if (has('best_efforts')) {
    out.best_efforts = (Array.isArray(input.best_efforts) ? input.best_efforts : [])
      .slice(0, 30)
      .map(cleanEffort)
      .filter(Boolean);
  }
  return out;
}

/* ------------------------------------------------------------------ Shape */

export function newId() {
  return 'w_' + crypto.randomBytes(8).toString('hex');
}

function blank() {
  return {
    title: '',
    tags: [],
    start: null,
    duration_s: null,
    effort: null,
    metrics: {},
    exercises: [],
    splits: [],
    best_efforts: [],
    notes: '',
    sources: [],
    locked: []
  };
}

function dropNulls(metrics) {
  const out = {};
  for (const [k, v] of Object.entries(metrics || {})) {
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

function lock(workout, field) {
  if (!workout.locked.includes(field)) workout.locked.push(field);
}

function isSet(v) {
  return v !== null && v !== undefined && v !== '';
}

/* ------------------------------------------------------------------- Read */

export async function getWorkout(store, id) {
  if (typeof id !== 'string' || !/^w_[a-z0-9]{6,40}$/.test(id)) return null;
  return getJSON(store, 'wk:' + id);
}

export function byNewest(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const sa = a.start || a.created_at || '';
  const sb = b.start || b.created_at || '';
  return sa < sb ? 1 : sa > sb ? -1 : 0;
}

export async function listWorkouts(store, range) {
  const from = range && isDate(range.from) ? dateScore(range.from) : '-inf';
  const to = range && isDate(range.to) ? dateScore(range.to) : '+inf';
  const ids = await store.zrange(INDEX, from, to);
  if (!ids.length) return [];
  const raw = await store.mget(ids.map((id) => 'wk:' + id));
  const out = [];
  for (const item of raw) {
    if (!item) continue;
    try {
      out.push(JSON.parse(item));
    } catch (e) {
      /* a damaged record is skipped rather than taking the whole log down */
    }
  }
  return out.sort(byNewest);
}

export async function workoutsOn(store, date) {
  return listWorkouts(store, { from: date, to: date });
}

/* ------------------------------------------------------------------ Write */

export async function saveWorkout(store, workout) {
  workout.updated_at = new Date().toISOString();
  await setJSON(store, 'wk:' + workout.id, workout);
  await store.zadd(INDEX, dateScore(workout.date), workout.id);
  return workout;
}

/** A workout the owner typed in. Everything they filled in is theirs to keep. */
export async function createWorkout(store, input, opts) {
  const clean = sanitize(input, false);
  const id = opts && opts.id && /^w_[a-z0-9]{6,40}$/.test(opts.id) ? opts.id : newId();
  const workout = Object.assign(blank(), clean, {
    id: id,
    origin: 'manual',
    created_at: new Date().toISOString()
  });
  workout.metrics = dropNulls(workout.metrics);
  for (const field of PROVIDER_FIELDS) {
    if (isSet(workout[field])) lock(workout, field);
  }
  for (const key of Object.keys(workout.metrics)) lock(workout, 'metrics.' + key);
  return saveWorkout(store, workout);
}

/** Apply an owner's edit. Only the keys present in `patch` change, and each one is locked. */
export async function patchWorkout(store, id, patch) {
  const workout = await getWorkout(store, id);
  if (!workout) return null;
  const clean = sanitize(patch, true);
  workout.locked = workout.locked || [];
  for (const [key, value] of Object.entries(clean)) {
    if (key === 'metrics') {
      workout.metrics = workout.metrics || {};
      for (const [mk, mv] of Object.entries(value)) {
        if (mv === null) delete workout.metrics[mk];
        else workout.metrics[mk] = mv;
        lock(workout, 'metrics.' + mk);
      }
      continue;
    }
    workout[key] = value;
    if (PROVIDER_FIELDS.includes(key)) lock(workout, key);
  }
  return saveWorkout(store, workout);
}

/**
 * Delete a workout. Anything it was linked to is remembered as deleted, so the
 * next sync does not quietly bring it back.
 */
export async function deleteWorkout(store, id) {
  const workout = await getWorkout(store, id);
  if (!workout) return false;
  for (const src of workout.sources || []) {
    await store.set('ext:' + src.provider + ':' + src.id, 'deleted');
  }
  await store.del('wk:' + id);
  await store.zrem(INDEX, id);
  return true;
}

/**
 * Fold `fromId` into `intoId`: the same session logged twice. The survivor
 * keeps everything it already has and takes whatever it was missing.
 */
export async function mergeWorkouts(store, fromId, intoId) {
  if (fromId === intoId) throw new Invalid('Pick a different workout to merge into.');
  const from = await getWorkout(store, fromId);
  const into = await getWorkout(store, intoId);
  if (!from || !into) return null;

  for (const field of ['start', 'duration_s', 'effort']) {
    if (!isSet(into[field]) && isSet(from[field])) into[field] = from[field];
  }
  if (!into.title && from.title) into.title = from.title;
  into.metrics = Object.assign({}, from.metrics || {}, into.metrics || {});
  if (!(into.exercises || []).length) into.exercises = from.exercises || [];
  if (!(into.splits || []).length) into.splits = from.splits || [];
  if (!(into.best_efforts || []).length) into.best_efforts = from.best_efforts || [];
  if (from.notes && from.notes !== into.notes) into.notes = [into.notes, from.notes].filter(Boolean).join('\n\n');
  into.tags = [...new Set([...(into.tags || []), ...(from.tags || [])])].slice(0, 12);

  into.sources = into.sources || [];
  for (const src of from.sources || []) {
    if (!into.sources.some((s) => s.provider === src.provider && s.id === src.id)) into.sources.push(src);
    await store.set('ext:' + src.provider + ':' + src.id, into.id);
  }

  await saveWorkout(store, into);
  await store.del('wk:' + from.id);
  await store.zrem(INDEX, from.id);
  return into;
}

/* --------------------------------------------------------------- Settings */

export const DEFAULT_SETTINGS = {
  goal_per_week: 5,
  week_start: 1, // Monday
  units: { weight: 'lb', distance: 'mi', swim: 'yd' },
  bodyweight_kg: null,
  types: []
};

export async function getSettings(store) {
  const saved = (await getJSON(store, 'settings')) || {};
  return Object.assign({}, DEFAULT_SETTINGS, saved, {
    units: Object.assign({}, DEFAULT_SETTINGS.units, saved.units || {})
  });
}

export async function saveSettings(store, input) {
  const current = await getSettings(store);
  const next = Object.assign({}, current);
  if (input.goal_per_week !== undefined) next.goal_per_week = num(input.goal_per_week, 1, 14) ?? current.goal_per_week;
  if (input.week_start !== undefined) next.week_start = input.week_start === 0 ? 0 : 1;
  if (input.bodyweight_kg !== undefined) next.bodyweight_kg = num(input.bodyweight_kg, 20, 400) ?? null;
  if (input.units && typeof input.units === 'object') {
    next.units = {
      weight: input.units.weight === 'kg' ? 'kg' : 'lb',
      distance: input.units.distance === 'km' ? 'km' : 'mi',
      swim: input.units.swim === 'm' ? 'm' : 'yd'
    };
  }
  if (Array.isArray(input.types)) {
    const families = ['strength', 'mobility', 'run', 'bike', 'swim', 'other'];
    next.types = input.types
      .map((t) => ({
        id: str(t && t.id, 24).toLowerCase(),
        name: str(t && t.name, 40),
        short: str(t && (t.short || t.name), 14),
        family: families.includes(t && t.family) ? t.family : 'other'
      }))
      .filter((t) => /^[a-z0-9][a-z0-9-]*$/.test(t.id) && t.name)
      .slice(0, 20);
  }
  await setJSON(store, 'settings', next);
  return next;
}
