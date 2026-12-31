import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNotes, parseDate, guessType } from '../private/workouts/lib/parse.js';
import { workoutVolumeKg, KG_PER_LB, weekStreak, weekOf, findRecords, estimatedMax, addDays, daysBetween } from '../private/workouts/lib/compute.js';
import { SEED } from '../api/_lib/seed.js';

const UPPER = `Upper Body Heavy, ATG / Calisthenics
Monday, Nov 9, 2026
Weighted pull-ups

* 5 reps at +45 lb
* 5 at +35
* 4 at +35
* 4 at +25

Weighted dips

* 8 reps at +45 lb
* 6 at +45
* 5 at +35
* 5 at +25

Single-arm kneeling cable lat pulldown

* 3 sets of 10, 8 and 8 reps (no weight logged)

Push-ups, all close to max

* Set 1: 30 reps (10 triangle, 10 regular, 10 wide)
* Set 2: 20 reps (10 triangle, 10 regular)
* Set 3: 10 wide

Core, round 1

* Hanging L-sit: 10-second hold, then 10 leg raises without coming down
* Cable rotations: 10 per side
* Ab rollouts: 10

Core, round 2

* Hanging bent-knee leg raises: 20
* Cable oblique hold: 20 seconds per side
* Ab rollouts: 10

Prehab: external rotations, Trap-3 raises
Cooldown: child's pose, downward dog and other stretches`;

const LOWER = `Lower Body, ATG / Mobility
Tuesday, Nov 10, 2026
Main work

* ATG split squats: 4 × 6/side, front foot elevated, full range
* Back squats (heavy): 3 of 4 planned sets × 5, cut short
* Jefferson curls: 4 × 6, standing, weighted, slow segmental roll
* Seated good mornings: 3 × 8, flat back
* Calf finisher: straight-knee raises 2 × 10-12, bent-knee soleus 2 × 12-15

Core, 2 rounds

* Hanging leg lifts × 10 with 10-sec hold to start
* Standing oblique bends × 10/side, 45 lb
* Ab rollouts × 10

Feet, barefoot

* Toe yoga 2 × 10/side
* Short foot / arch doming 3 × 8/side
* Toe splay 2 × 30 sec
* Single-leg balance 2 × 30 sec/side, eyes closed at the end
* Heel raises 2 × 10

Cooldown: kneeling toe stretch, couch stretch, pigeon, deep squat hold, hamstring fold, seated straddle, supine figure-4`;

const lb = (kg) => Math.round(kg / KG_PER_LB);
const shape = (e) => e.sets.map((s) => (s.reps != null ? s.reps + (s.reps_to ? '-' + s.reps_to : '') : s.secs + 's') + (s.weight_kg != null ? '@' + lb(s.weight_kg) : '')).join(' ');
const find = (w, name) => w.exercises.find((e) => e.name === name);

test('pasted notes: the upper body day reads the way it was written', function () {
  const w = parseNotes(UPPER, { year: 2026 });
  assert.equal(w.title, 'Upper Body Heavy');
  assert.equal(w.date, '2026-11-09');
  assert.equal(w.type, 'upper');
  assert.deepEqual(w.tags, ['ATG', 'Calisthenics']);
  assert.equal(w.notes, '');

  assert.equal(shape(find(w, 'Weighted pull-ups')), '5@45 5@35 4@35 4@25');
  assert.equal(find(w, 'Weighted pull-ups').bw, true, 'a plus sign means added to bodyweight');
  assert.equal(shape(find(w, 'Weighted dips')), '8@45 6@45 5@35 5@25');
  const lat = find(w, 'Single-arm kneeling cable lat pulldown');
  assert.equal(shape(lat), '10 8 8');
  assert.equal(lat.note, 'No weight logged');

  const push = find(w, 'Push-ups');
  assert.equal(push.note, 'All close to max');
  assert.deepEqual(push.sets, [
    { reps: 30, note: '10 triangle, 10 regular, 10 wide' },
    { reps: 20, note: '10 triangle, 10 regular' },
    { reps: 10, note: 'wide' }
  ]);

  const lsit = find(w, 'Hanging L-sit');
  assert.equal(lsit.section, 'Core, round 1');
  assert.equal(shape(lsit), '10s');
  assert.equal(lsit.note, 'Then 10 leg raises without coming down');
  const rot = find(w, 'Cable rotations');
  assert.equal(rot.per_side, true);
  assert.equal(shape(rot), '10');
  const hold = find(w, 'Cable oblique hold');
  assert.equal(hold.section, 'Core, round 2');
  assert.equal(hold.per_side, true);
  assert.equal(shape(hold), '20s');
  assert.equal(w.exercises.filter((e) => e.name === 'Ab rollouts').length, 2);

  assert.deepEqual(w.exercises.filter((e) => e.section === 'Prehab').map((e) => e.name), ['External rotations', 'Trap-3 raises']);
  assert.deepEqual(w.exercises.filter((e) => e.section === 'Cooldown').map((e) => e.name), ["Child's pose", 'Downward dog', 'Other stretches']);

  assert.equal(w.exercises.length, 15);
  assert.equal(lb(workoutVolumeKg(w, {})), 1570);
});

test('pasted notes: the lower body day, sections and rounds', function () {
  const w = parseNotes(LOWER, { year: 2026 });
  assert.equal(w.title, 'Lower Body');
  assert.equal(w.date, '2026-11-10');
  assert.equal(w.type, 'lower', 'the title decides, not the Mobility tag');
  assert.deepEqual(w.tags, ['ATG', 'Mobility']);

  const split = find(w, 'ATG split squats');
  assert.equal(split.section, 'Main work');
  assert.equal(shape(split), '6 6 6 6');
  assert.equal(split.per_side, true);
  assert.equal(split.note, 'Front foot elevated, full range');

  const squat = find(w, 'Back squats');
  assert.equal(shape(squat), '5 5 5');
  assert.equal(squat.note, 'Heavy, 3 of 4 planned sets, cut short');
  assert.equal(find(w, 'Jefferson curls').note, 'Standing, weighted, slow segmental roll');
  assert.equal(shape(find(w, 'Seated good mornings')), '8 8 8');

  const calf = find(w, 'Straight-knee raises');
  assert.equal(shape(calf), '10-12 10-12');
  assert.equal(calf.note, 'Calf finisher');
  assert.equal(shape(find(w, 'Bent-knee soleus')), '12-15 12-15');

  const lifts = find(w, 'Hanging leg lifts');
  assert.equal(lifts.section, 'Core, 2 rounds');
  assert.equal(shape(lifts), '10 10', 'two rounds means two sets');
  assert.equal(lifts.note, 'With 10-sec hold to start');
  const bends = find(w, 'Standing oblique bends');
  assert.equal(shape(bends), '10@45 10@45');
  assert.equal(bends.per_side, true);

  assert.equal(shape(find(w, 'Toe yoga')), '10 10');
  assert.equal(find(w, 'Toe yoga').per_side, true);
  assert.equal(shape(find(w, 'Short foot / arch doming')), '8 8 8');
  assert.equal(shape(find(w, 'Toe splay')), '30s 30s');
  const bal = find(w, 'Single-leg balance');
  assert.equal(shape(bal), '30s 30s');
  assert.equal(bal.per_side, true);
  assert.equal(bal.note, 'Eyes closed at the end');
  assert.equal(shape(find(w, 'Heel raises')), '10 10');

  assert.equal(w.exercises.filter((e) => e.section === 'Cooldown').length, 7);
  assert.equal(w.exercises.length, 21);
  assert.equal(lb(workoutVolumeKg(w, {})), 1800);
});

test('pasted notes agree with the hand-entered starting data', function () {
  for (const [text, seed] of [[UPPER, SEED[0]], [LOWER, SEED[1]]]) {
    const w = parseNotes(text, { year: 2026 });
    assert.equal(w.date, seed.date);
    assert.equal(w.type, seed.type);
    assert.equal(w.title, seed.title);
    assert.equal(w.exercises.length, seed.exercises.length);
    assert.deepEqual(w.exercises.map(shape), seed.exercises.map(shape), 'same sets, reps and weights, exercise for exercise');
    assert.deepEqual(w.exercises.map((e) => e.section || ''), seed.exercises.map((e) => e.section || ''));
    assert.equal(lb(workoutVolumeKg(w, {})), lb(workoutVolumeKg(seed, {})));
  }
});

test('pasted notes: other bullet styles, kilograms, and no header', function () {
  const w = parseNotes('Bench press\n- 5 x 100 kg\n- 5 x 100kg\n• 3 @ 110 kg\n\nSquat\n  5 x 140\n  5 x 140\n', { weightUnit: 'kg' });
  assert.equal(w.title, '');
  assert.equal(w.date, '');
  assert.deepEqual(find(w, 'Bench press').sets.map((s) => [s.reps, s.weight_kg]), [[5, 100], [5, 100], [3, 110]]);
  assert.deepEqual(find(w, 'Squat').sets.map((s) => [s.reps, s.weight_kg]), [[5, 140], [5, 140]], 'indented lines count as bullets');
  assert.equal(find(w, 'Bench press').bw, undefined);
});

test('pasted notes: free text is kept as a note, never dropped', function () {
  const w = parseNotes('Leg day\nNov 12\nFelt flat after a bad night of sleep.\nSquat\n* 5 at 225\n', { year: 2026 });
  assert.equal(w.date, '2026-11-12');
  assert.equal(w.type, 'lower');
  assert.match(w.notes, /Felt flat/);
  assert.equal(shape(find(w, 'Squat')), '5@225');
  assert.deepEqual(parseNotes('', {}).exercises, []);
  assert.equal(parseNotes('Just a thought with no structure.', {}).notes, 'Just a thought with no structure.');
});

test('dates in the forms people type', function () {
  assert.equal(parseDate('Monday, Nov 9, 2026', 2020), '2026-11-09');
  assert.equal(parseDate('Tue Nov 10', 2026), '2026-11-10');
  assert.equal(parseDate('November 3rd, 2026', 2020), '2026-11-03');
  assert.equal(parseDate('9 Nov 2026', 2020), '2026-11-09');
  assert.equal(parseDate('2026-11-09', 2020), '2026-11-09');
  assert.equal(parseDate('11/9/26', 2020), '2026-11-09');
  assert.equal(parseDate('11/9', 2026), '2026-11-09');
  assert.equal(parseDate('Weighted pull-ups', 2026), null);
  assert.equal(parseDate('Core, round 1', 2026), null);
  assert.equal(parseDate('May 5', 2026), '2026-05-05');
});

test('label guesses', function () {
  assert.equal(guessType('Upper Body Heavy'), 'upper');
  assert.equal(guessType('Leg day'), 'lower');
  assert.equal(guessType('Full-body circuit'), 'full');
  assert.equal(guessType('Easy run'), 'run');
  assert.equal(guessType('Long ride'), 'bike');
  assert.equal(guessType('Pool swim'), 'swim');
  assert.equal(guessType('Mobility flow'), 'mobility');
  assert.equal(guessType('Something else'), '');
});

/* The arithmetic the page shows -------------------------------------------- */

test('volume: per-side reps double, bodyweight counts only when known, typed total wins', function () {
  const ex = [{ name: 'Pull-ups', bw: true, sets: [{ reps: 5, weight_kg: 20 }] }, { name: 'Bends', per_side: true, sets: [{ reps: 10, weight_kg: 10 }] }, { name: 'Plank', sets: [{ secs: 60 }] }];
  assert.equal(workoutVolumeKg({ exercises: ex }, {}), 5 * 20 + 20 * 10);
  assert.equal(workoutVolumeKg({ exercises: ex }, { bodyweight_kg: 80 }), 5 * 100 + 20 * 10);
  assert.equal(workoutVolumeKg({ exercises: ex, metrics: { volume_kg: 999 } }, {}), 999);
  assert.equal(workoutVolumeKg({}, {}), 0);
});

test('weeks: Monday or Sunday start, across a year boundary', function () {
  assert.equal(weekOf('2026-11-11', 1), '2026-11-09');
  assert.equal(weekOf('2026-11-09', 1), '2026-11-09');
  assert.equal(weekOf('2026-11-15', 1), '2026-11-09');
  assert.equal(weekOf('2026-11-15', 0), '2026-11-15');
  assert.equal(weekOf('2027-01-01', 1), '2026-12-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-10-30', '2026-11-02'), 3, 'across the clocks changing');
});

test('streak: counts full weeks, forgives the week in progress, ends at a miss', function () {
  const on = (...dates) => dates.map((d) => ({ date: d }));
  const three = (monday) => [0, 2, 4].map((n) => addDays(monday, n));
  const log = on(...three('2026-10-19'), ...three('2026-10-26'), ...three('2026-11-02'), '2026-11-09');
  assert.equal(weekStreak(log, '2026-11-11', 3, 1), 3, 'three full weeks; this week not done yet, not broken either');
  assert.equal(weekStreak(log.concat(on('2026-11-10', '2026-11-11')), '2026-11-11', 3, 1), 4, 'this week counts once met');
  assert.equal(weekStreak(log, '2026-11-11', 4, 1), 0, 'a higher bar was never met');
  assert.equal(weekStreak(on(...three('2026-10-19'), ...three('2026-11-02')), '2026-11-11', 3, 1), 1, 'a missed week ends the run');
  assert.equal(weekStreak([], '2026-11-11', 3, 1), 0);
});

test('records: heavier than every earlier session, first appearance is only a baseline', function () {
  const w = (id, date, ...weights) => ({ id: id, date: date, exercises: [{ name: 'Weighted Dips', sets: weights.map((kg) => ({ reps: 5, weight_kg: kg })) }] });
  const log = [w('c', '2026-11-16', 22, 25, 25), w('a', '2026-11-02', 20, 18), w('b', '2026-11-09', 20, 19), { id: 'd', date: '2026-11-17', exercises: [{ name: 'weighted dips', sets: [{ reps: 3, weight_kg: 24 }] }] }];
  assert.deepEqual([...findRecords(log)], ['c:0:1'], 'only the first set at the new best is marked');
  assert.equal(findRecords([]).size, 0);
});

test('estimated max', function () {
  assert.equal(estimatedMax(100, 1), 100);
  assert.equal(Math.round(estimatedMax(100, 5)), 117);
  assert.equal(estimatedMax(0, 5), 0);
});
