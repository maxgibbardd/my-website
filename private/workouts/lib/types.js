/*
 * types.js — workout labels, shared by the browser and the server.
 *
 * A label belongs to a family. The family decides which numbers a workout
 * carries (a run has distance and pace, a lift has volume) and which outside
 * activities it can be matched against when Strava or Garmin report one.
 *
 * To add a label for good, add a line here. One-off labels can also be added
 * from Settings in the app, and those are stored with the rest of the data.
 */

export const FAMILIES = {
  strength: { name: 'Strength', cardio: false },
  mobility: { name: 'Mobility', cardio: false },
  run: { name: 'Run', cardio: true },
  bike: { name: 'Bike', cardio: true },
  swim: { name: 'Swim', cardio: true },
  other: { name: 'Other', cardio: true }
};

export const DEFAULT_TYPES = [
  { id: 'upper', name: 'Upper body', short: 'Upper', family: 'strength' },
  { id: 'lower', name: 'Lower body', short: 'Lower', family: 'strength' },
  { id: 'full', name: 'Full body', short: 'Full', family: 'strength' },
  { id: 'mobility', name: 'Mobility', short: 'Mobility', family: 'mobility' },
  { id: 'bike', name: 'Bike', short: 'Bike', family: 'bike' },
  { id: 'run', name: 'Run', short: 'Run', family: 'run' },
  { id: 'swim', name: 'Swim', short: 'Swim', family: 'swim' },
  // What a watch reports when it only knows "a gym session happened".
  // It is a prompt to pick a real label, not a label to keep.
  { id: 'gym', name: 'Gym, unlabeled', short: 'Gym', family: 'strength', placeholder: true },
  { id: 'other', name: 'Other', short: 'Other', family: 'other' }
];

export function allTypes(settings) {
  const custom = (settings && settings.types) || [];
  const seen = new Set(DEFAULT_TYPES.map((t) => t.id));
  return DEFAULT_TYPES.concat(custom.filter((t) => t && t.id && !seen.has(t.id)));
}

export function typeOf(id, settings) {
  return allTypes(settings).find((t) => t.id === id) || { id: id, name: id, short: id, family: 'other' };
}

export function familyOf(id, settings) {
  return typeOf(id, settings).family;
}

/**
 * Can an outside activity of family `a` be the same session as a logged workout
 * of family `b`? A watch cannot tell lifting from mobility, so those two match
 * each other; everything else has to match exactly.
 */
export function familiesMatch(a, b) {
  const gym = (f) => f === 'strength' || f === 'mobility';
  return a === b || (gym(a) && gym(b));
}

export function slug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}
