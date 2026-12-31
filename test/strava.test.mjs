import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile } from './support/harness.mjs';
import { startFakeStrava, activity } from './support/fake-strava.mjs';
import { mapActivity, labelFor } from '../api/_lib/strava.js';
import { mapSummary } from '../api/_lib/garmin.js';
import { findSameSession } from '../api/_lib/ingest.js';
import { redisAvailable, startRedisRest } from './support/redis-rest.mjs';

let fake;
test.before(async () => (fake = await startFakeStrava()));
test.after(() => fake.stop());

/** A logged-in client with Strava connected. The handler's own fetch is pointed at this test's world. */
async function connected(extra) {
  fake.state.activities.clear();
  fake.state.subscriptions = [];
  fake.state.calls = [];
  const env = baseEnv(
    Object.assign(
      {
        MG_DATA_FILE: await tempDataFile(),
        STRAVA_CLIENT_ID: '111',
        STRAVA_CLIENT_SECRET: 'strava-secret',
        STRAVA_WEB_BASE: fake.base,
        STRAVA_API_BASE: fake.base,
        CRON_SECRET: 'cron-secret-cron-secret'
      },
      extra || {}
    )
  );
  const c = client(env);
  await c.login();

  // Strava's servers call the webhook on the public internet; here that means the handler.
  const realFetch = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    const url = new URL(typeof input === 'string' ? input : input.url || input);
    if (url.host === 'site.test') {
      return c.call((init && init.method) || 'GET', url.pathname + url.search, init && init.body ? JSON.parse(init.body) : undefined).then(
        (r) => new Response(r.text, { status: r.status, headers: { 'content-type': 'application/json' } })
      );
    }
    return realFetch(input, init);
  };
  c.restore = () => (globalThis.fetch = realFetch);

  const go = await c.get('/api/strava/connect');
  assert.equal(go.status, 302);
  const consent = await realFetch(go.headers.location, { redirect: 'manual' });
  const back = new URL(consent.headers.get('location'));
  c.callbackUrl = back.pathname + back.search;
  const done = await c.get(c.callbackUrl);
  assert.equal(done.status, 302);
  c.landed = done.headers.location;
  return c;
}

const event = (id, aspect, extra) => Object.assign({ object_type: 'activity', object_id: id, aspect_type: aspect || 'create', owner_id: 4242, subscription_id: 901, event_time: 1 }, extra || {});
/** A date `n` days back, for tests of a sync window, which counts from the real clock. */
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const log = async (c) => (await c.get('/api/workouts')).json.workouts;

test('connect: OAuth round trip, tokens encrypted at rest, webhook registered', async function (t) {
  const c = await connected();
  t.after(c.restore);
  assert.equal(c.landed, '/private/workouts/?strava=connected#settings');
  const st = (await c.get('/api/strava/status')).json;
  assert.equal(st.connected, true);
  assert.equal(st.athlete, 'Test Athlete');
  assert.equal(st.webhook, true);
  assert.equal(fake.state.subscriptions[0].callback_url, 'https://site.test/api/strava/webhook');
  assert.doesNotMatch(JSON.stringify(st), /access-|refresh-/, 'status never leaks tokens');
});

test('connect: tokens are not readable in the database', async function (t) {
  const file = await tempDataFile();
  const c = await connected({ MG_DATA_FILE: file });
  t.after(c.restore);
  const fs = await import('node:fs');
  const raw = fs.readFileSync(file, 'utf8');
  assert.match(raw, /strava:auth/);
  assert.doesNotMatch(raw, /access-1|refresh-1/);
});

test('connect: a replayed or forged callback is refused', async function (t) {
  const c = await connected();
  t.after(c.restore);
  const before = fake.state.tokens;
  assert.equal((await c.get(c.callbackUrl)).headers.location, '/private/workouts/?strava=failed#settings', 'state is single use');
  assert.equal((await c.get('/api/strava/callback?code=x&scope=read,activity:read_all&state=made-up')).headers.location, '/private/workouts/?strava=failed#settings');
  assert.equal(fake.state.tokens, before, 'no token exchange attempted');
});

test('webhook: the verification handshake only answers the right token', async function (t) {
  const c = await connected();
  t.after(c.restore);
  const bad = await c.get('/api/strava/webhook?hub.mode=subscribe&hub.verify_token=guess&hub.challenge=abc');
  assert.equal(bad.status, 403);
});

test('webhook: a new upload becomes a workout, with real numbers', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(
    activity(5001, 'Run', '2026-11-11T06:51:19', {
      name: 'Morning Run',
      distance: 8046.72,
      moving_time: 2400,
      elapsed_time: 2500,
      total_elevation_gain: 23.4,
      average_speed: 3.353,
      splits_standard: [
        { distance: 1609.3, moving_time: 480, elapsed_time: 482, elevation_difference: 2.1, average_heartrate: 150.4, split: 1 },
        { distance: 1609.3, moving_time: 470, elapsed_time: 470, elevation_difference: -1, average_heartrate: 155, split: 2 }
      ],
      splits_metric: [{ distance: 1000, moving_time: 298, elapsed_time: 298, elevation_difference: 1, split: 1 }],
      best_efforts: [{ name: '1 mile', distance: 1609, moving_time: 465, elapsed_time: 465, pr_rank: 1 }, { name: '5K', distance: 5000, moving_time: 1490, elapsed_time: 1490, pr_rank: null }]
    })
  );
  assert.deepEqual((await c.post('/api/strava/webhook', event(5001))).json, { ok: true });

  const all = await log(c);
  assert.equal(all.length, 3);
  const run = all[0];
  assert.equal(run.date, '2026-11-11', 'local date, not UTC');
  assert.equal(run.type, 'run');
  assert.equal(run.title, 'Morning Run');
  assert.equal(run.origin, 'strava');
  assert.equal(run.duration_s, 2400, 'moving time for a run');
  assert.equal(run.metrics.distance_m, 8046.7);
  assert.equal(run.metrics.avg_hr, 141);
  assert.equal(run.splits.length, 2, 'mile splits by default');
  assert.deepEqual(run.splits[0], { distance_m: 1609.3, time_s: 480, elev_m: 2.1, avg_hr: 150 });
  assert.deepEqual(run.best_efforts[0], { name: '1 mile', distance_m: 1609, time_s: 465, pr: true });
  assert.equal(run.sources.length, 1);
  assert.equal(run.sources[0].device, 'Garmin Forerunner 955');
  assert.equal(run.sources[0].url, 'https://www.strava.com/activities/5001');
});

test('no duplicates: the same upload delivered again and again', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5002, 'Ride', '2026-11-11T16:04:24', { distance: 31118.9 }));
  await c.post('/api/strava/webhook', event(5002));
  await c.post('/api/strava/webhook', event(5002));
  await Promise.all([1, 2, 3, 4, 5].map(() => c.post('/api/strava/webhook', event(5002))));
  await c.post('/api/strava/sync', { days: 30 });
  await c.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' });
  assert.equal((await log(c)).filter((w) => w.type === 'bike').length, 1);
});

test('no duplicates: five deliveries racing for a brand-new upload', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5003, 'Swim', '2026-11-11T07:00:00', { distance: 2000 }));
  await Promise.all([1, 2, 3, 4, 5].map(() => c.post('/api/strava/webhook', event(5003))));
  assert.equal((await log(c)).filter((w) => w.type === 'swim').length, 1);
});

test('no duplicates: webhook and manual sync overlapping', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  for (let i = 0; i < 6; i++) fake.add(activity(5100 + i, 'Run', daysAgo(i + 1) + 'T07:00:00', { distance: 5000 + i }));
  await Promise.all([c.post('/api/strava/sync', { days: 30 }), c.post('/api/strava/webhook', event(5103)), c.post('/api/strava/sync', { days: 30 })]);
  await c.post('/api/strava/sync', { days: 30 }); // anything a racer backed off from is picked up here
  const runs = (await log(c)).filter((w) => w.type === 'run');
  assert.equal(runs.length, 6);
  assert.equal(new Set(runs.map((w) => w.sources[0].id)).size, 6);
});

test('no duplicates: the same races against a real Redis', { skip: !redisAvailable() }, async function (t) {
  const rest = await startRedisRest('race-token');
  const c = await connected({ MG_DATA_FILE: '', KV_REST_API_URL: rest.url, KV_REST_API_TOKEN: rest.token });
  t.after(async function () {
    c.restore();
    await rest.stop();
  });
  await log(c);
  fake.add(activity(5400, 'Swim', '2026-11-11T07:00:00', { distance: 2000 }));
  fake.add(activity(5401, 'Workout', '2026-11-09T18:41:33', { name: 'Evening Workout' }));
  await Promise.all([
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(() => c.post('/api/strava/webhook', event(5400))),
    ...[1, 2, 3, 4].map(() => c.post('/api/strava/webhook', event(5401))),
    c.post('/api/strava/sync', { days: 30 }),
    c.get('/api/workouts'),
    c.get('/api/workouts')
  ]);
  await c.post('/api/strava/sync', { days: 30 });
  const all = await log(c);
  assert.equal(all.filter((w) => w.type === 'swim').length, 1);
  assert.equal(all.length, 3, 'two seeds (seeded once) plus the swim; the gym upload attached to Upper');
  assert.equal(all.find((w) => w.id === 'w_seed20261109').sources.length, 1);
});

test('same session: a watch upload attaches to the workout already typed in', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c); // seeds: Upper on Nov 9, Lower on Nov 10
  fake.add(activity(5004, 'Workout', '2026-11-09T18:41:33', { name: 'Evening Workout', elapsed_time: 4012, moving_time: 2289, distance: 1538.4, calories: 414 }));
  await c.post('/api/strava/webhook', event(5004));

  const all = await log(c);
  assert.equal(all.length, 2, 'attached, not added');
  const upper = all.find((w) => w.id === 'w_seed20261109');
  assert.equal(upper.title, 'Upper Body Heavy', 'the typed title wins');
  assert.equal(upper.type, 'upper', 'the typed label wins');
  assert.equal(upper.exercises.length, 15);
  assert.equal(upper.duration_s, 4012, 'elapsed time in a gym, not "moving" time');
  assert.equal(upper.metrics.calories, 414);
  assert.equal(upper.metrics.distance_m, undefined, 'steps between machines are not distance');
  assert.equal(upper.sources[0].name, 'Evening Workout');
  assert.ok(upper.start);
});

test('same session: no match across days, labels, or when it would be a guess', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5005, 'Run', '2026-11-09T07:00:00', { distance: 5000 }));
  await c.post('/api/strava/webhook', event(5005));
  assert.equal((await log(c)).length, 3, 'a run is not the upper body session');

  await c.post('/api/workouts', { date: '2026-11-12', type: 'upper', title: 'AM lift' });
  await c.post('/api/workouts', { date: '2026-11-12', type: 'mobility', title: 'PM stretch' });
  fake.add(activity(5006, 'Workout', '2026-11-12T18:00:00'));
  await c.post('/api/strava/webhook', event(5006));
  const day = (await log(c)).filter((w) => w.date === '2026-11-12');
  assert.equal(day.length, 3, 'two candidates: kept separate rather than guessed');
  assert.equal(day.find((w) => w.origin === 'strava').type, 'gym');
});

test('edits stick: a later sync refreshes numbers but not what was changed by hand', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  const a = fake.add(activity(5007, 'Workout', '2026-11-11T19:00:00', { name: 'Evening Workout', calories: 300 }));
  await c.post('/api/strava/webhook', event(5007));
  let w = (await log(c)).find((x) => x.date === '2026-11-11');
  assert.equal(w.type, 'gym');

  await c.patch('/api/workouts/' + w.id, { type: 'full', title: 'Full body circuit', exercises: [{ name: 'Burpees', sets: [{ reps: 20 }] }] });
  a.name = 'Renamed on Strava';
  a.calories = 555;
  a.elapsed_time = 4000;
  await c.post('/api/strava/webhook', event(5007, 'update', { updates: { title: 'Renamed on Strava' } }));

  w = (await log(c)).find((x) => x.date === '2026-11-11');
  assert.equal(w.type, 'full');
  assert.equal(w.title, 'Full body circuit');
  assert.equal(w.exercises.length, 1);
  assert.equal(w.metrics.calories, 555, 'unlocked numbers follow Strava');
  assert.equal(w.duration_s, 4000);
  assert.equal((await log(c)).length, 3);
});

test('deleting here: the workout stays gone through every later sync', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5008, 'Run', '2026-11-11T07:00:00', { distance: 5000 }));
  await c.post('/api/strava/webhook', event(5008));
  const run = (await log(c)).find((w) => w.type === 'run');
  await c.del('/api/workouts/' + run.id);
  await c.post('/api/strava/webhook', event(5008, 'update'));
  await c.post('/api/strava/sync', { days: 30 });
  assert.equal((await log(c)).filter((w) => w.type === 'run').length, 0);
});

test('deleting on Strava: an untouched import goes, an enriched one stays', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5009, 'Run', '2026-11-11T07:00:00', { distance: 5000 }));
  fake.add(activity(5010, 'Ride', '2026-11-11T17:00:00', { distance: 20000 }));
  await c.post('/api/strava/webhook', event(5009));
  await c.post('/api/strava/webhook', event(5010));
  const ride = (await log(c)).find((w) => w.type === 'bike');
  await c.patch('/api/workouts/' + ride.id, { notes: 'Headwind the whole way out' });

  fake.state.activities.delete('5009');
  fake.state.activities.delete('5010');
  await c.post('/api/strava/webhook', event(5009, 'delete'));
  await c.post('/api/strava/webhook', event(5010, 'delete'));
  const after = await log(c);
  assert.equal(after.filter((w) => w.type === 'run').length, 0);
  const kept = after.find((w) => w.type === 'bike');
  assert.ok(kept, 'the one with notes is kept');
  assert.deepEqual(kept.sources, []);
});

test('webhook: events that are not ours do nothing', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  fake.add(activity(5011, 'Run', '2026-11-11T07:00:00', { distance: 5000 }));
  fake.state.calls = [];
  for (const bad of [
    event(5011, 'create', { owner_id: 999 }),
    event(5011, 'create', { subscription_id: 12345 }),
    event('5011; drop', 'create'),
    { object_type: 'something', object_id: 5011, owner_id: 4242 },
    'not an object',
    []
  ]) {
    assert.deepEqual((await c.post('/api/strava/webhook', bad)).json, { ok: true });
  }
  assert.equal((await log(c)).length, 2);
  assert.equal(fake.state.calls.filter((x) => x.includes('/activities/')).length, 0, 'never even asked Strava');
});

test('webhook: Strava revoking access disconnects cleanly', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await c.post('/api/strava/webhook', { object_type: 'athlete', object_id: 4242, aspect_type: 'update', owner_id: 4242, subscription_id: 901, updates: { authorized: 'false' } });
  assert.equal((await c.get('/api/strava/status')).json.connected, false);
  assert.equal((await c.post('/api/strava/sync', {})).status, 409);
});

test('sync: backfill reports what it did and survives Strava errors', async function (t) {
  const c = await connected();
  t.after(c.restore);
  await log(c);
  for (let i = 1; i <= 9; i++) fake.add(activity(5200 + i, i % 2 ? 'Run' : 'Ride', daysAgo(i) + 'T07:00:00', { distance: 5000 }));
  fake.add(activity(5299, 'Run', daysAgo(400) + 'T07:00:00', { distance: 5000 }));

  const out = (await c.post('/api/strava/sync', { days: 30 })).json.result;
  assert.equal(out.created, 9);
  assert.equal(out.checked, 9, 'outside the window is not fetched');
  assert.equal(out.remaining, 0);
  const again = (await c.post('/api/strava/sync', { days: 30 })).json.result;
  assert.equal(again.created + again.attached + again.updated, 0, 'second pass is a no-op');

  fake.state.failNext = 429;
  const limited = await c.post('/api/strava/sync', { days: 30 });
  assert.equal(limited.status, 429);
  assert.match(limited.json.message, /rate limit/);
  assert.equal((await c.post('/api/strava/sync', { days: 30 })).status, 200, 'and recovers');
  assert.match((await c.get('/api/strava/status')).json.last_sync.at, /^\d{4}-/);
});

test('cron: needs its secret', async function (t) {
  const c = await connected();
  t.after(c.restore);
  assert.equal((await c.get('/api/cron/sync')).status, 401);
  assert.equal((await c.get('/api/cron/sync', { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await c.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' })).status, 200);
});

test('disconnect: removes tokens and the webhook', async function (t) {
  const c = await connected();
  t.after(c.restore);
  const st = (await c.post('/api/strava/disconnect')).json;
  assert.equal(st.connected, false);
  assert.equal(st.webhook, false);
  assert.equal(fake.state.subscriptions.length, 0);
});

test('not configured: Strava routes explain themselves instead of failing oddly', async function () {
  const c = client(baseEnv({ MG_DATA_FILE: await tempDataFile(), STRAVA_CLIENT_ID: '', STRAVA_CLIENT_SECRET: '' }));
  await c.login();
  assert.deepEqual((await c.get('/api/strava/status')).json, { configured: false, connected: false, athlete: null, connected_at: null, webhook: false, last_sync: null });
  assert.equal((await c.get('/api/strava/connect')).status, 409);
  assert.deepEqual((await c.post('/api/strava/webhook', event(1))).json, { ok: true });
});

test('garmin: a direct push and the Strava copy of the same session are one workout', async function (t) {
  const c = await connected({ GARMIN_WEBHOOK_TOKEN: 'garmin-token-garmin-token' });
  t.after(c.restore);
  await log(c);
  const start = Date.parse('2026-11-11T11:51:19Z') / 1000;
  const push = { activities: [{ summaryId: 'x1', activityId: 880011, activityName: 'Philadelphia Running', activityType: 'RUNNING', startTimeInSeconds: start, startTimeOffsetInSeconds: -18000, durationInSeconds: 2400, distanceInMeters: 8046.7, averageHeartRateInBeatsPerMinute: 151, activeKilocalories: 540, deviceName: 'Forerunner 955' }] };

  assert.equal((await c.post('/api/garmin/webhook', push)).status, 403, 'no token');
  assert.equal((await c.post('/api/garmin/webhook?token=wrong', push)).status, 403);
  assert.equal((await c.post('/api/garmin/webhook?token=garmin-token-garmin-token', push)).status, 200);
  await c.post('/api/garmin/webhook?token=garmin-token-garmin-token', push);
  let runs = (await log(c)).filter((w) => w.type === 'run');
  assert.equal(runs.length, 1);
  assert.equal(runs[0].date, '2026-11-11');
  assert.equal(runs[0].origin, 'garmin');

  // Garmin Connect forwards the same run to Strava forty seconds later.
  fake.add(activity(5300, 'Run', '2026-11-11T06:51:59', { distance: 8046.7, moving_time: 2390, splits_standard: [{ distance: 1609.3, moving_time: 480, elevation_difference: 0, split: 1 }] }));
  await c.post('/api/strava/webhook', event(5300));
  runs = (await log(c)).filter((w) => w.type === 'run');
  assert.equal(runs.length, 1, 'recognised by start time');
  assert.deepEqual(runs[0].sources.map((s) => s.provider).sort(), ['garmin', 'strava']);
  assert.equal(runs[0].splits.length, 1, 'and it gained the splits Strava had');

  // A second run later the same day is a different session.
  fake.add(activity(5301, 'Run', '2026-11-11T18:30:00', { distance: 3000 }));
  await c.post('/api/strava/webhook', event(5301));
  assert.equal((await log(c)).filter((w) => w.type === 'run').length, 2);
});

test('mapping: what each kind of Strava activity becomes', function () {
  const cases = [
    ['Run', 'Morning Run', 'run'],
    ['TrailRun', 'Wissahickon', 'run'],
    ['Ride', 'Afternoon Ride', 'bike'],
    ['VirtualRide', 'Zwift', 'bike'],
    ['Swim', 'Morning Swim', 'swim'],
    ['WeightTraining', 'Afternoon Weight Training', 'gym'],
    ['Workout', 'Evening Workout', 'gym'],
    ['Workout', 'Morning Hike', 'other'],
    ['Workout', 'Upper body heavy', 'upper'],
    ['Workout', 'Leg day', 'lower'],
    ['WeightTraining', 'Full body', 'full'],
    ['Yoga', 'Yoga', 'mobility'],
    ['Walk', 'Maple Walk', 'other'],
    ['Kitesurf', 'Something new', 'other']
  ];
  for (const [sport, name, want] of cases) assert.equal(labelFor(sport, name), want, sport + ' / ' + name);

  const km = mapActivity(activity(1, 'Run', '2026-11-11T07:00:00', { splits_metric: [{ distance: 1000, moving_time: 300 }], splits_standard: [{ distance: 1609, moving_time: 480 }] }), 'km');
  assert.equal(km.splits[0].distance_m, 1000);
  const late = mapActivity(activity(2, 'Run', '2026-11-11T23:30:00', { offsetHours: -5 }));
  assert.equal(late.date, '2026-11-11', 'late-night run stays on its local day');
  assert.equal(late.start.slice(0, 10), '2026-11-12', 'even though it is tomorrow in UTC');
  assert.deepEqual(late.links, [{ provider: 'garmin', id: '700002' }]);
  const power = mapActivity(activity(3, 'Ride', '2026-11-11T07:00:00', { average_watts: 180, device_watts: false }));
  assert.equal(power.metrics.avg_watts, undefined, 'estimated power is not recorded as measured');
});

test('mapping: Garmin summaries', function () {
  const m = mapSummary({ activityId: 9, activityType: 'LAP_SWIMMING', startTimeInSeconds: 1794398400, startTimeOffsetInSeconds: -18000, durationInSeconds: 1800, distanceInMeters: 1500 });
  assert.equal(m.type, 'swim');
  assert.equal(m.metrics.distance_m, 1500);
  assert.equal(mapSummary({ activityId: 9, activityType: 'STRENGTH_TRAINING', startTimeInSeconds: 1, distanceInMeters: 50 }).metrics.distance_m, undefined);
});

test('matching rules, directly', function () {
  const act = { provider: 'strava', date: '2026-11-11', family: 'strength', start: '2026-11-11T23:00:00Z' };
  const manual = (o) => Object.assign({ id: 'w', date: '2026-11-11', type: 'upper', sources: [] }, o);
  assert.equal(findSameSession([manual()], act).id, 'w');
  assert.equal(findSameSession([manual({ type: 'mobility' })], act).id, 'w', 'a watch cannot tell lifting from mobility');
  assert.equal(findSameSession([manual({ type: 'run' })], act), null);
  assert.equal(findSameSession([manual({ date: '2026-11-10' })], act), null);
  assert.equal(findSameSession([manual({ sources: [{ provider: 'strava', id: '1' }] })], act), null, 'already has a Strava record');
  assert.equal(findSameSession([manual({ id: 'a' }), manual({ id: 'b' })], act), null, 'ambiguous');
  const timed = (id, start) => manual({ id: id, start: start, sources: [{ provider: 'garmin', id: id }] });
  assert.equal(findSameSession([timed('near', '2026-11-11T23:06:00Z'), timed('far', '2026-11-11T12:00:00Z')], act).id, 'near');
  assert.equal(findSameSession([timed('far', '2026-11-11T12:00:00Z')], act), null);
});
