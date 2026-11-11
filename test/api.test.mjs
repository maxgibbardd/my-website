import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile, PASSWORD } from './support/harness.mjs';
import { workoutVolumeKg, KG_PER_LB } from '../private/workouts/lib/compute.js';

async function fresh(extra) {
  return client(baseEnv(Object.assign({ MG_DATA_FILE: await tempDataFile() }, extra || {})));
}

test('setup: an unconfigured deployment says what is missing and serves nothing', async function () {
  const c = client({ SESSION_SECRET: '', PRIVATE_PASSWORD_HASH: '', MG_DATA_FILE: '' });
  for (const path of ['/api/workouts', '/api/auth/session', '/api/strava/webhook']) {
    const res = await c.get(path);
    assert.equal(res.status, 503, path);
    assert.deepEqual(res.json.missing, ['SESSION_SECRET', 'PRIVATE_PASSWORD_HASH', 'KV_REST_API_URL and KV_REST_API_TOKEN']);
  }
  const short = client(baseEnv({ SESSION_SECRET: 'too-short', MG_DATA_FILE: await tempDataFile() }));
  assert.deepEqual((await short.get('/api/workouts')).json.missing, ['SESSION_SECRET']);
});

test('auth: every data route is closed without a session', async function () {
  const c = await fresh();
  const closed = [
    ['GET', '/api/workouts'],
    ['POST', '/api/workouts'],
    ['GET', '/api/workouts/w_seed20261109'],
    ['PATCH', '/api/workouts/w_seed20261109'],
    ['DELETE', '/api/workouts/w_seed20261109'],
    ['POST', '/api/workouts/w_seed20261109/merge'],
    ['GET', '/api/settings'],
    ['PUT', '/api/settings'],
    ['GET', '/api/export'],
    ['GET', '/api/strava/status'],
    ['GET', '/api/strava/connect'],
    ['GET', '/api/strava/callback'],
    ['POST', '/api/strava/sync'],
    ['POST', '/api/strava/subscribe'],
    ['POST', '/api/strava/disconnect']
  ];
  for (const [method, path] of closed) {
    const res = await c.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
    assert.equal(res.status, 401, method + ' ' + path);
    assert.doesNotMatch(res.text, /Upper Body|w_seed/, 'no data in a refusal');
  }
  assert.deepEqual((await c.get('/api/auth/session')).json, { authenticated: false });
  c.setCookie('mg_session=v1.9999999999.AAAAAAAAAAAA.forged');
  assert.equal((await c.get('/api/workouts')).status, 401, 'forged cookie');
});

test('auth: wrong password, right password, logout', async function () {
  const c = await fresh();
  const bad = await c.post('/api/auth/login', { password: 'nope' });
  assert.equal(bad.status, 401);
  assert.equal(c.cookie, '');

  const ok = await c.login();
  assert.equal(ok.status, 200);
  const cookie = ok.headers['set-cookie'];
  assert.match(cookie, /^mg_session=v1\./);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Path=\//);
  assert.deepEqual((await c.get('/api/auth/session')).json, { authenticated: true });
  assert.equal((await c.get('/api/workouts')).status, 200);

  await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/workouts')).status, 401);
});

test('auth: repeated wrong passwords lock that address out, even with the right one', async function () {
  const c = await fresh();
  for (let i = 0; i < 8; i++) assert.equal((await c.post('/api/auth/login', { password: 'guess' + i })).status, 401);
  const locked = await c.login();
  assert.equal(locked.status, 429);
  assert.equal(c.cookie, '');
  const elsewhere = await c.call('POST', '/api/auth/login', { password: PASSWORD }, { 'x-forwarded-for': '198.51.100.7' });
  assert.equal(elsewhere.status, 200, 'another address is unaffected');
});

test('auth: writes from another site are refused', async function () {
  const c = await fresh();
  await c.login();
  const res = await c.call('POST', '/api/workouts', { date: '2026-11-11', type: 'run' }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  const own = await c.call('POST', '/api/workouts', { date: '2026-11-11', type: 'run' }, { origin: 'https://site.test' });
  assert.equal(own.status, 200);
  const login = await c.call('POST', '/api/auth/login', { password: PASSWORD }, { origin: 'https://evil.example' });
  assert.equal(login.status, 403, 'login CSRF');
});

test('routing: unknown paths and wrong methods', async function () {
  const c = await fresh();
  await c.login();
  assert.equal((await c.get('/api/nope')).status, 404);
  assert.equal((await c.get('/api/_lib/seed.js')).status, 404);
  assert.equal((await c.call('PUT', '/api/workouts', {})).status, 405);
  assert.equal((await c.call('POST', '/api/workouts', '{not json')).status, 400);
  // The path can also arrive as a query parameter after a rewrite.
  assert.equal((await c.get('/api?path=workouts')).status, 200);
  assert.equal((await c.get('/api/index?path=workouts&path=w_seed20261109')).json.workout.id, 'w_seed20261109');
});

test('seed: the two starting workouts appear once and survive repeat loads', async function () {
  const c = await fresh();
  await c.login();
  const first = await c.get('/api/workouts');
  assert.deepEqual(first.json.workouts.map((w) => [w.date, w.type, w.title]), [
    ['2026-11-10', 'lower', 'Lower Body'],
    ['2026-11-09', 'upper', 'Upper Body Heavy']
  ]);
  await Promise.all([c.get('/api/workouts'), c.get('/api/workouts'), c.get('/api/workouts')]);
  assert.equal((await c.get('/api/workouts')).json.workouts.length, 2);

  const [lower, upper] = first.json.workouts;
  assert.deepEqual(upper.tags, ['ATG', 'Calisthenics']);
  assert.equal(upper.exercises.length, 15);
  assert.equal(lower.exercises.length, 21);
  const lb = (w) => Math.round(workoutVolumeKg(w, {}) / KG_PER_LB);
  assert.equal(lb(upper), 1570, 'pull-ups 640 + dips 930, added load');
  assert.equal(lb(lower), 1800, 'oblique bends 2 x 10/side x 45');
  const pull = upper.exercises[0];
  assert.deepEqual(pull.sets.map((s) => [s.reps, Math.round(s.weight_kg / KG_PER_LB)]), [[5, 45], [5, 35], [4, 35], [4, 25]]);
  assert.deepEqual(lower.exercises[4].sets[0], { reps: 10, reps_to: 12 });

  // Deleting a seeded workout does not bring it back.
  await c.del('/api/workouts/w_seed20261109');
  assert.equal((await c.get('/api/workouts')).json.workouts.length, 1);
});

test('workouts: create, read, edit, delete', async function () {
  const c = await fresh();
  await c.login();
  const made = await c.post('/api/workouts', {
    date: '2026-11-11',
    type: 'run',
    title: '  Tempo   run ',
    duration_s: 1800,
    metrics: { distance_m: 6437.4, avg_hr: 158, bogus: 5 },
    notes: 'Felt good',
    sources: [{ provider: 'strava', id: '1' }],
    locked: ['nothing'],
    id: 'w_attacker'
  });
  assert.equal(made.status, 200);
  const w = made.json.workout;
  assert.match(w.id, /^w_[0-9a-f]{16}$/);
  assert.equal(w.title, 'Tempo run');
  assert.deepEqual(w.metrics, { distance_m: 6437.4, avg_hr: 158 });
  assert.deepEqual(w.sources, [], 'a client cannot forge a source link');
  assert.equal(w.origin, 'manual');
  assert.deepEqual(w.locked.sort(), ['date', 'duration_s', 'metrics.avg_hr', 'metrics.distance_m', 'title', 'type']);

  const edited = await c.patch('/api/workouts/' + w.id, { title: 'Tempo', metrics: { avg_hr: null, calories: 410 }, effort: 7 });
  assert.equal(edited.json.workout.title, 'Tempo');
  assert.deepEqual(edited.json.workout.metrics, { distance_m: 6437.4, calories: 410 });
  assert.equal(edited.json.workout.effort, 7);
  assert.equal(edited.json.workout.duration_s, 1800, 'untouched fields stay');
  assert.equal(edited.json.workout.notes, 'Felt good');

  // Moving the date moves it in the index rather than leaving a ghost.
  await c.patch('/api/workouts/' + w.id, { date: '2026-10-01' });
  const all = (await c.get('/api/workouts')).json.workouts;
  assert.equal(all.filter((x) => x.id === w.id).length, 1);
  assert.equal(all[all.length - 1].id, w.id, 'now the oldest');
  assert.deepEqual((await c.get('/api/workouts?from=2026-11-01')).json.workouts.map((x) => x.id).includes(w.id), false);

  assert.equal((await c.del('/api/workouts/' + w.id)).status, 200);
  assert.equal((await c.get('/api/workouts/' + w.id)).status, 404);
  assert.equal((await c.del('/api/workouts/' + w.id)).status, 404);
});

test('workouts: bad input is rejected or trimmed, never stored raw', async function () {
  const c = await fresh();
  await c.login();
  assert.equal((await c.post('/api/workouts', { type: 'run' })).status, 400, 'no date');
  assert.equal((await c.post('/api/workouts', { date: '2026-02-30', type: 'run' })).status, 400, 'impossible date');
  assert.equal((await c.post('/api/workouts', { date: '2026-11-11', type: '../x' })).status, 400, 'bad label');
  assert.equal((await c.post('/api/workouts', 'null')).status, 400);
  assert.equal((await c.get('/api/workouts/..%2Fsettings')).status, 404);
  assert.equal((await c.patch('/api/workouts/w_doesnotexist', { title: 'x' })).status, 404);

  const big = await c.post('/api/workouts', {
    date: '2026-11-11',
    type: 'upper',
    title: 'x'.repeat(500),
    duration_s: -5,
    effort: 99,
    metrics: { distance_m: 'abc', calories: Infinity },
    exercises: [
      { name: '', sets: [{ reps: 5 }] },
      { name: 'Bench <script>alert(1)</script>', sets: [{ reps: 'x' }, { reps: 5, weight_kg: 60 }, { reps: -1 }, null, {}] }
    ],
    tags: ['a', '', 7, 'b'.repeat(99)]
  });
  const w = big.json.workout;
  assert.equal(w.title.length, 140);
  assert.equal(w.duration_s, null);
  assert.equal(w.effort, null);
  assert.deepEqual(w.metrics, {});
  assert.equal(w.exercises.length, 1, 'nameless exercise dropped');
  assert.deepEqual(w.exercises[0].sets, [{ reps: 5, weight_kg: 60 }]);
  assert.equal(w.exercises[0].name, 'Bench <script>alert(1)</script>', 'stored as text; the page must escape it');
  assert.deepEqual(w.tags, ['a', '7', 'b'.repeat(32)]);
});

test('settings: defaults, saving, and custom labels', async function () {
  const c = await fresh();
  await c.login();
  const start = (await c.get('/api/settings')).json.settings;
  assert.equal(start.goal_per_week, 5);
  assert.deepEqual(start.units, { weight: 'lb', distance: 'mi', swim: 'yd' });

  const saved = await c.put('/api/settings', {
    goal_per_week: 6,
    units: { weight: 'kg', distance: 'nonsense', swim: 'm' },
    bodyweight_kg: 79.4,
    types: [{ id: 'climb', name: 'Climbing', family: 'strength' }, { id: 'BAD ID', name: 'x' }, { id: 'row', name: 'Row', family: 'made-up' }]
  });
  const s = saved.json.settings;
  assert.equal(s.goal_per_week, 6);
  assert.deepEqual(s.units, { weight: 'kg', distance: 'mi', swim: 'm' });
  assert.equal(s.bodyweight_kg, 79.4);
  assert.deepEqual(s.types.map((t) => [t.id, t.family]), [['climb', 'strength'], ['row', 'other']]);

  await c.put('/api/settings', { goal_per_week: 4 });
  const again = (await c.get('/api/settings')).json.settings;
  assert.equal(again.goal_per_week, 4);
  assert.equal(again.bodyweight_kg, 79.4, 'a partial save keeps the rest');
  assert.equal((await c.get('/api/workouts')).json.settings.goal_per_week, 4);
});

test('merge: two entries for one session become one', async function () {
  const c = await fresh();
  await c.login();
  const a = (await c.post('/api/workouts', { date: '2026-11-11', type: 'upper', title: 'Upper', exercises: [{ name: 'Dips', sets: [{ reps: 8 }] }] })).json.workout;
  const b = (await c.post('/api/workouts', { date: '2026-11-11', type: 'gym', title: 'Evening Workout', duration_s: 3000, metrics: { calories: 300 }, notes: 'from watch' })).json.workout;
  const out = await c.post('/api/workouts/' + b.id + '/merge', { into: a.id });
  assert.equal(out.status, 200);
  const m = out.json.workout;
  assert.equal(m.id, a.id);
  assert.equal(m.title, 'Upper');
  assert.equal(m.duration_s, 3000);
  assert.equal(m.metrics.calories, 300);
  assert.equal(m.exercises.length, 1);
  assert.equal(m.notes, 'from watch');
  assert.equal((await c.get('/api/workouts/' + b.id)).status, 404);
  assert.equal((await c.post('/api/workouts/' + a.id + '/merge', { into: a.id })).status, 400);
  assert.equal((await c.post('/api/workouts/' + a.id + '/merge', { into: 'w_missing00' })).status, 404);
});

test('export: the whole log as a download', async function () {
  const c = await fresh();
  await c.login();
  await c.get('/api/workouts');
  const res = await c.get('/api/export');
  assert.match(res.headers['content-disposition'], /attachment; filename="training-log-\d{4}-\d\d-\d\d\.json"/);
  assert.equal(res.json.workouts.length, 2);
  assert.equal(res.json.settings.goal_per_week, 5);
});

test('responses are never cacheable or indexable', async function () {
  const c = await fresh();
  await c.login();
  const res = await c.get('/api/workouts');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.match(res.headers['x-robots-tag'], /noindex/);
});
