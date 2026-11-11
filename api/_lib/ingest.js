/*
 * ingest.js — turning an outside activity into a workout, exactly once.
 *
 * Strava and Garmin both call in when something uploads, sometimes more than
 * once, sometimes about the same session. Every activity goes through here and
 * ends in one of three places:
 *
 *   1. It is already linked to a workout   -> refresh that workout.
 *   2. It is the same session as a workout
 *      that is already in the log          -> attach to it, fill in the blanks.
 *   3. It is new                           -> create a workout.
 *
 * "The same session" means same day and a compatible label, plus one of:
 * the other record came from a device and started within ten minutes, or it
 * was typed in by hand and is the only candidate that day.
 *
 * The link itself (ext:<provider>:<id>) is claimed with an atomic set-if-absent
 * before anything is written, which is what keeps two deliveries of the same
 * webhook from both creating a workout.
 */

import { familiesMatch, familyOf } from '../../private/workouts/lib/types.js';
import { getWorkout, saveWorkout, workoutsOn, newId, getSettings } from './workouts.js';

const START_TOLERANCE_MS = 10 * 60 * 1000;
const CLAIM_TTL_S = 90;

function extKey(provider, id) {
  return 'ext:' + provider + ':' + id;
}

function hasSource(workout, provider, id) {
  return (workout.sources || []).some((s) => s.provider === provider && (id === undefined || s.id === id));
}

function sourceEntry(act) {
  const src = { provider: act.provider, id: String(act.id), synced_at: new Date().toISOString() };
  for (const k of ['url', 'device', 'name', 'sport']) {
    if (act[k]) src[k] = act[k];
  }
  return src;
}

/** Write a provider's numbers onto a workout, leaving alone whatever the owner set. */
export function applyActivity(workout, act) {
  const locked = new Set(workout.locked || []);
  const free = (field) => !locked.has(field);

  if (free('date') && act.date) workout.date = act.date;
  if (free('start') && act.start) workout.start = act.start;
  if (free('duration_s') && act.duration_s != null) workout.duration_s = act.duration_s;
  // Title and label come from the provider only for workouts the provider created.
  if (workout.origin !== 'manual') {
    if (free('title') && act.name) workout.title = act.name;
    if (free('type') && act.type) workout.type = act.type;
  }

  workout.metrics = workout.metrics || {};
  for (const [key, value] of Object.entries(act.metrics || {})) {
    if (value == null || !free('metrics.' + key)) continue;
    workout.metrics[key] = value;
  }
  if (act.splits && act.splits.length) workout.splits = act.splits;
  if (act.best_efforts && act.best_efforts.length) workout.best_efforts = act.best_efforts;

  workout.sources = workout.sources || [];
  const src = sourceEntry(act);
  const at = workout.sources.findIndex((s) => s.provider === src.provider && s.id === src.id);
  if (at >= 0) workout.sources[at] = src;
  else workout.sources.push(src);
  return workout;
}

/** The workout already in the log that this activity is another record of, if any. */
export function findSameSession(candidates, act, settings) {
  const compatible = candidates.filter(function (w) {
    if (w.date !== act.date) return false;
    if (hasSource(w, act.provider)) return false;
    return familiesMatch(familyOf(w.type, settings), act.family);
  });
  if (!compatible.length) return null;

  // Another device's record of the same thing: starts line up.
  if (act.start) {
    const t = Date.parse(act.start);
    const timed = compatible.filter((w) => w.start && Math.abs(Date.parse(w.start) - t) <= START_TOLERANCE_MS);
    if (timed.length === 1) return timed[0];
    if (timed.length > 1) return null;
  }

  // A hand-typed entry with no clock time: only safe when it is unambiguous.
  const untimed = compatible.filter((w) => !w.start && !(w.sources || []).length);
  return untimed.length === 1 ? untimed[0] : null;
}

/**
 * @returns {{action: 'created'|'updated'|'attached'|'skipped'|'busy', id?: string}}
 */
export async function ingestActivity(store, act) {
  const key = extKey(act.provider, act.id);
  const linked = await store.get(key);

  if (linked === 'deleted') return { action: 'skipped', reason: 'deleted here' };
  if (linked === 'pending') return { action: 'busy' };
  if (linked) {
    const existing = await getWorkout(store, linked);
    if (!existing) {
      // The workout is gone but the link was not marked: treat as deleted.
      await store.set(key, 'deleted');
      return { action: 'skipped', reason: 'deleted here' };
    }
    await saveWorkout(store, applyActivity(existing, act));
    return { action: 'updated', id: existing.id };
  }

  // Claim before writing. Losing the race means someone else is handling it.
  if (!(await store.set(key, 'pending', { nx: true, ex: CLAIM_TTL_S }))) return { action: 'busy' };

  try {
    const settings = await getSettings(store);
    const sameDay = await workoutsOn(store, act.date);

    // An id from the other provider (Strava records which Garmin upload it came from).
    let target = null;
    for (const link of act.links || []) {
      const other = await store.get(extKey(link.provider, link.id));
      if (other && other !== 'pending' && other !== 'deleted') target = await getWorkout(store, other);
      if (target) break;
    }
    if (!target) target = findSameSession(sameDay, act, settings);

    if (target) {
      await saveWorkout(store, applyActivity(target, act));
      await store.set(key, target.id);
      return { action: 'attached', id: target.id };
    }

    const workout = applyActivity(
      {
        id: newId(),
        origin: act.provider,
        date: act.date,
        type: act.type,
        title: act.name || '',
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
        locked: [],
        created_at: new Date().toISOString()
      },
      act
    );
    await saveWorkout(store, workout);
    await store.set(key, workout.id);
    return { action: 'created', id: workout.id };
  } catch (err) {
    await store.del(key); // release the claim so a retry can succeed
    throw err;
  }
}

/** The provider says the activity no longer exists. */
export async function removeActivity(store, provider, id) {
  const key = extKey(provider, id);
  const linked = await store.get(key);
  if (!linked || linked === 'pending') return { action: 'skipped' };
  if (linked === 'deleted') {
    await store.del(key);
    return { action: 'skipped' };
  }
  const workout = await getWorkout(store, linked);
  await store.del(key);
  if (!workout) return { action: 'skipped' };

  workout.sources = (workout.sources || []).filter((s) => !(s.provider === provider && s.id === String(id)));
  const untouched =
    workout.origin !== 'manual' &&
    !(workout.locked || []).length &&
    !(workout.exercises || []).length &&
    !workout.notes &&
    !workout.sources.length;
  if (untouched) {
    await store.del('wk:' + workout.id);
    await store.zrem('wk:idx', workout.id);
    return { action: 'deleted', id: workout.id };
  }
  // The owner added to it, so it stays; it just loses the link.
  await saveWorkout(store, workout);
  return { action: 'unlinked', id: workout.id };
}

/** Which of these provider ids has the log never seen? One round trip. */
export async function unseen(store, provider, ids) {
  if (!ids.length) return [];
  const found = await store.mget(ids.map((id) => extKey(provider, id)));
  return ids.filter((id, i) => !found[i]);
}
