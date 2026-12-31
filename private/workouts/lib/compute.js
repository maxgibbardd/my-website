/*
 * compute.js: the arithmetic behind the numbers on screen. Pure functions,
 * shared by the browser and the tests.
 */

export const KG_PER_LB = 0.45359237;
export const M_PER_MI = 1609.344;
export const M_PER_YD = 0.9144;
export const M_PER_FT = 0.3048;

/* Volume ------------------------------------------------------------------- */

export function setReps(exercise, set) {
  if (set.reps == null) return 0;
  // A range (10-12) counts at its low end: the part that certainly happened.
  return set.reps * (exercise.per_side ? 2 : 1);
}

/** Load moved in one set, in kilograms. Bodyweight counts only when it is known. */
export function setVolumeKg(exercise, set, bodyweightKg) {
  const reps = setReps(exercise, set);
  if (!reps) return 0;
  const added = set.weight_kg || 0;
  const body = exercise.bw && bodyweightKg ? bodyweightKg : 0;
  return reps * (added + body);
}

export function exerciseVolumeKg(exercise, bodyweightKg) {
  return (exercise.sets || []).reduce((sum, s) => sum + setVolumeKg(exercise, s, bodyweightKg), 0);
}

/** Total for a workout: the typed-in figure if there is one, else summed from the sets. */
export function workoutVolumeKg(workout, settings) {
  const typed = workout.metrics && workout.metrics.volume_kg;
  if (typed != null) return typed;
  const body = settings && settings.bodyweight_kg;
  return (workout.exercises || []).reduce((sum, e) => sum + exerciseVolumeKg(e, body), 0);
}

/** True when some of the volume is "added load only" because bodyweight is not set. */
export function volumeIsPartial(workout, settings) {
  if (workout.metrics && workout.metrics.volume_kg != null) return false;
  if (settings && settings.bodyweight_kg) return false;
  return (workout.exercises || []).some((e) => e.bw && (e.sets || []).some((s) => s.reps));
}

/** Epley estimate of a one-rep max from a set taken for reps. */
export function estimatedMax(weightKg, reps) {
  if (!weightKg || !reps) return 0;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

/** The heaviest set of an exercise: most weight, ties broken by reps. */
export function topSet(exercise) {
  let best = null;
  for (const s of exercise.sets || []) {
    if (s.weight_kg == null || !s.reps) continue;
    if (!best || s.weight_kg > best.weight_kg || (s.weight_kg === best.weight_kg && s.reps > best.reps)) best = s;
  }
  return best;
}

export function exerciseKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/* Dates -------------------------------------------------------------------- */

export function toDate(iso) {
  const p = iso.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}

export function toISO(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

export function addDays(iso, n) {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function daysBetween(a, b) {
  return Math.round((toDate(b) - toDate(a)) / 86400000);
}

/** ISO date of the first day of the week containing `iso`. weekStart: 1 = Monday, 0 = Sunday. */
export function weekOf(iso, weekStart) {
  const d = toDate(iso);
  const back = (d.getDay() - (weekStart === 0 ? 0 : 1) + 7) % 7;
  return addDays(iso, -back);
}

/* Consistency -------------------------------------------------------------- */

/**
 * Weeks in a row that met the goal, counting back from the current week.
 * The week in progress adds to the run once it gets there, and does not end
 * the run while there is still time to.
 */
export function weekStreak(workouts, today, goal, weekStart) {
  const perWeek = new Map();
  for (const w of workouts) {
    const k = weekOf(w.date, weekStart);
    perWeek.set(k, (perWeek.get(k) || 0) + 1);
  }
  let week = weekOf(today, weekStart);
  let streak = 0;
  if ((perWeek.get(week) || 0) >= goal) streak++;
  for (;;) {
    week = addDays(week, -7);
    if ((perWeek.get(week) || 0) >= goal) streak++;
    else break;
  }
  return streak;
}

/* Personal bests ----------------------------------------------------------- */

/**
 * Walk the log oldest to newest and mark each set that beat every earlier set
 * of the same exercise for weight. Returns a Set of "workoutId:exerciseIndex:setIndex".
 * The first time an exercise appears sets the baseline and is not itself a record.
 */
export function findRecords(workouts) {
  const best = new Map();
  const records = new Set();
  const ordered = workouts.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const w of ordered) {
    const session = new Map(); // exercise -> { weight, id } for the heaviest set today
    (w.exercises || []).forEach(function (e, ei) {
      const key = exerciseKey(e.name);
      (e.sets || []).forEach(function (s, si) {
        if (s.weight_kg == null || !s.reps) return;
        const cur = session.get(key);
        if (!cur || s.weight_kg > cur.weight) session.set(key, { weight: s.weight_kg, id: w.id + ':' + ei + ':' + si });
      });
    });
    for (const [key, top] of session) {
      const prior = best.get(key);
      if (prior !== undefined && top.weight > prior) records.add(top.id);
      if (prior === undefined || top.weight > prior) best.set(key, top.weight);
    }
  }
  return records;
}
