/*
 * seed.js — the first entries in the log, written in once when the database is
 * empty. After that this file is never read again and can be deleted.
 *
 * Weights are typed in pounds here and stored in kilograms like everything else.
 */

import { createWorkout } from './workouts.js';

const lb = (n) => n * 0.45359237;
const reps = (...list) => list.map((r) => ({ reps: r }));
const times = (n, set) => Array.from({ length: n }, () => Object.assign({}, set));
const plain = (section, ...names) => names.map((name) => ({ name: name, section: section, sets: [] }));

export const SEED = [
  {
    id: 'w_seed20261109',
    date: '2026-11-09',
    type: 'upper',
    title: 'Upper Body Heavy',
    tags: ['ATG', 'Calisthenics'],
    exercises: [
      {
        name: 'Weighted pull-ups',
        bw: true,
        sets: [
          { reps: 5, weight_kg: lb(45) },
          { reps: 5, weight_kg: lb(35) },
          { reps: 4, weight_kg: lb(35) },
          { reps: 4, weight_kg: lb(25) }
        ]
      },
      {
        name: 'Weighted dips',
        bw: true,
        sets: [
          { reps: 8, weight_kg: lb(45) },
          { reps: 6, weight_kg: lb(45) },
          { reps: 5, weight_kg: lb(35) },
          { reps: 5, weight_kg: lb(25) }
        ]
      },
      { name: 'Single-arm kneeling cable lat pulldown', note: 'No weight logged', sets: reps(10, 8, 8) },
      {
        name: 'Push-ups',
        bw: true,
        note: 'All close to max',
        sets: [
          { reps: 30, note: '10 triangle, 10 regular, 10 wide' },
          { reps: 20, note: '10 triangle, 10 regular' },
          { reps: 10, note: 'wide' }
        ]
      },
      {
        name: 'Hanging L-sit',
        section: 'Core, round 1',
        sets: [{ secs: 10, note: 'then 10 leg raises without coming down' }]
      },
      { name: 'Cable rotations', section: 'Core, round 1', per_side: true, sets: reps(10) },
      { name: 'Ab rollouts', section: 'Core, round 1', sets: reps(10) },
      { name: 'Hanging bent-knee leg raises', section: 'Core, round 2', sets: reps(20) },
      { name: 'Cable oblique hold', section: 'Core, round 2', per_side: true, sets: [{ secs: 20 }] },
      { name: 'Ab rollouts', section: 'Core, round 2', sets: reps(10) },
      ...plain('Prehab', 'External rotations', 'Trap-3 raises'),
      ...plain('Cooldown', "Child's pose", 'Downward dog', 'Other stretches')
    ]
  },
  {
    id: 'w_seed20261110',
    date: '2026-11-10',
    type: 'lower',
    title: 'Lower Body',
    tags: ['ATG', 'Mobility'],
    exercises: [
      {
        name: 'ATG split squats',
        section: 'Main work',
        per_side: true,
        note: 'Front foot elevated, full range',
        sets: times(4, { reps: 6 })
      },
      {
        name: 'Back squats',
        section: 'Main work',
        note: 'Heavy. 3 of 4 planned sets, cut short',
        sets: times(3, { reps: 5 })
      },
      {
        name: 'Jefferson curls',
        section: 'Main work',
        note: 'Standing, weighted, slow segmental roll',
        sets: times(4, { reps: 6 })
      },
      { name: 'Seated good mornings', section: 'Main work', note: 'Flat back', sets: times(3, { reps: 8 }) },
      {
        name: 'Straight-knee calf raises',
        section: 'Main work',
        note: 'Calf finisher',
        sets: times(2, { reps: 10, reps_to: 12 })
      },
      {
        name: 'Bent-knee soleus raises',
        section: 'Main work',
        note: 'Calf finisher',
        sets: times(2, { reps: 12, reps_to: 15 })
      },
      {
        name: 'Hanging leg lifts',
        section: 'Core, 2 rounds',
        note: '10-sec hold to start',
        sets: times(2, { reps: 10 })
      },
      {
        name: 'Standing oblique bends',
        section: 'Core, 2 rounds',
        per_side: true,
        sets: times(2, { reps: 10, weight_kg: lb(45) })
      },
      { name: 'Ab rollouts', section: 'Core, 2 rounds', sets: times(2, { reps: 10 }) },
      { name: 'Toe yoga', section: 'Feet, barefoot', per_side: true, sets: times(2, { reps: 10 }) },
      { name: 'Short foot / arch doming', section: 'Feet, barefoot', per_side: true, sets: times(3, { reps: 8 }) },
      { name: 'Toe splay', section: 'Feet, barefoot', sets: times(2, { secs: 30 }) },
      {
        name: 'Single-leg balance',
        section: 'Feet, barefoot',
        per_side: true,
        note: 'Eyes closed at the end',
        sets: times(2, { secs: 30 })
      },
      { name: 'Heel raises', section: 'Feet, barefoot', sets: times(2, { reps: 10 }) },
      ...plain(
        'Cooldown',
        'Kneeling toe stretch',
        'Couch stretch',
        'Pigeon',
        'Deep squat hold',
        'Hamstring fold',
        'Seated straddle',
        'Supine figure-4'
      )
    ]
  }
];

/** Runs at most once per database: the marker is claimed before anything is written. */
export async function ensureSeed(store) {
  if (await store.get('meta:seeded')) return false;
  if (!(await store.set('meta:seeded', new Date().toISOString(), { nx: true }))) return false;
  for (const w of SEED) await createWorkout(store, w, { id: w.id });
  return true;
}
