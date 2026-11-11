/*
 * strava.js — the Strava connection.
 *
 * Three ways an activity gets from Strava into the log, each a safety net for
 * the one before it:
 *
 *   webhook   Strava calls /api/strava/webhook seconds after an upload.
 *   on open   The app asks for anything new when it loads.
 *   nightly   A scheduled job sweeps the last few days.
 *
 * All three end in ingestActivity(), so overlap between them cannot duplicate.
 *
 * Garmin reaches here too: with Garmin Connect set to share with Strava, a
 * watch upload shows up as a Strava activity whose device is the watch.
 */

import { getJSON, setJSON } from './store.js';
import { seal, unseal, randomToken } from './auth.js';
import { ingestActivity, removeActivity, unseen } from './ingest.js';
import { familyOf } from '../../private/workouts/lib/types.js';

const SCOPE = 'read,activity:read_all';

export class StravaError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status || 502;
  }
}

function bases(env) {
  return {
    web: (env.STRAVA_WEB_BASE || 'https://www.strava.com').replace(/\/+$/, ''),
    api: (env.STRAVA_API_BASE || 'https://www.strava.com/api/v3').replace(/\/+$/, '')
  };
}

export function stravaConfigured(env) {
  return Boolean(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);
}

/* ------------------------------------------------------------------ Tokens */

async function loadAuth(ctx) {
  return unseal(ctx.env.SESSION_SECRET, await ctx.store.get('strava:auth'));
}

async function saveAuth(ctx, auth) {
  await ctx.store.set('strava:auth', seal(ctx.env.SESSION_SECRET, auth));
}

async function tokenRequest(ctx, params) {
  const res = await ctx.fetch(bases(ctx.env).web + '/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(
      Object.assign({ client_id: ctx.env.STRAVA_CLIENT_ID, client_secret: ctx.env.STRAVA_CLIENT_SECRET }, params)
    )
  });
  if (!res.ok) throw new StravaError('Strava refused the token request (' + res.status + ').', 502);
  return res.json();
}

async function accessToken(ctx) {
  const auth = await loadAuth(ctx);
  if (!auth) throw new StravaError('Strava is not connected.', 409);
  if (auth.expires_at - 300 > Date.now() / 1000) return auth.access_token;
  const fresh = await tokenRequest(ctx, { grant_type: 'refresh_token', refresh_token: auth.refresh_token });
  auth.access_token = fresh.access_token;
  auth.refresh_token = fresh.refresh_token || auth.refresh_token;
  auth.expires_at = fresh.expires_at;
  await saveAuth(ctx, auth);
  return auth.access_token;
}

async function api(ctx, path) {
  const res = await ctx.fetch(bases(ctx.env).api + path, {
    headers: { authorization: 'Bearer ' + (await accessToken(ctx)) }
  });
  if (res.status === 404) return null;
  if (res.status === 429) throw new StravaError('Strava rate limit reached. Try again in fifteen minutes.', 429);
  if (res.status === 401) throw new StravaError('Strava no longer accepts the saved login. Reconnect it.', 409);
  if (!res.ok) throw new StravaError('Strava answered ' + res.status + '.', 502);
  return res.json();
}

/* ------------------------------------------------------------------- OAuth */

export async function authorizeUrl(ctx, origin) {
  const state = randomToken(18);
  await ctx.store.set('strava:state:' + state, '1', { ex: 600 });
  const q = new URLSearchParams({
    client_id: ctx.env.STRAVA_CLIENT_ID,
    redirect_uri: origin + '/api/strava/callback',
    response_type: 'code',
    approval_prompt: 'auto',
    scope: SCOPE,
    state: state
  });
  return bases(ctx.env).web + '/oauth/authorize?' + q.toString();
}

export async function finishAuthorize(ctx, query) {
  if (query.error) throw new StravaError('Strava access was not granted.', 400);
  const state = String(query.state || '');
  if (!state || !(await ctx.store.get('strava:state:' + state))) {
    throw new StravaError('That Strava link expired. Start the connection again.', 400);
  }
  await ctx.store.del('strava:state:' + state);
  if (!String(query.scope || '').includes('activity:read')) {
    throw new StravaError('Strava was connected without permission to read activities.', 400);
  }
  const out = await tokenRequest(ctx, { grant_type: 'authorization_code', code: String(query.code || '') });
  await saveAuth(ctx, {
    access_token: out.access_token,
    refresh_token: out.refresh_token,
    expires_at: out.expires_at,
    athlete_id: out.athlete && out.athlete.id,
    athlete_name: out.athlete ? [out.athlete.firstname, out.athlete.lastname].filter(Boolean).join(' ') : '',
    scope: String(query.scope || ''),
    connected_at: new Date().toISOString()
  });
}

export async function disconnect(ctx) {
  const auth = await loadAuth(ctx);
  const sub = await getJSON(ctx.store, 'strava:sub');
  if (sub && sub.id) {
    const q = new URLSearchParams({ client_id: ctx.env.STRAVA_CLIENT_ID, client_secret: ctx.env.STRAVA_CLIENT_SECRET });
    await ctx
      .fetch(bases(ctx.env).api + '/push_subscriptions/' + sub.id + '?' + q.toString(), { method: 'DELETE' })
      .catch(() => {});
  }
  if (auth) {
    await ctx
      .fetch(bases(ctx.env).web + '/oauth/deauthorize', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + auth.access_token }
      })
      .catch(() => {});
  }
  await ctx.store.del('strava:auth', 'strava:sub', 'strava:last_sync');
}

export async function status(ctx) {
  const configured = stravaConfigured(ctx.env);
  const auth = configured ? await loadAuth(ctx) : null;
  const sub = await getJSON(ctx.store, 'strava:sub');
  const last = await getJSON(ctx.store, 'strava:last_sync');
  return {
    configured: configured,
    connected: Boolean(auth),
    athlete: auth ? auth.athlete_name : null,
    connected_at: auth ? auth.connected_at : null,
    webhook: Boolean(sub && sub.id),
    last_sync: last
  };
}

/* ----------------------------------------------------------------- Mapping */

const SPORTS = {
  Run: 'run',
  TrailRun: 'run',
  VirtualRun: 'run',
  Ride: 'bike',
  VirtualRide: 'bike',
  GravelRide: 'bike',
  MountainBikeRide: 'bike',
  EBikeRide: 'bike',
  EMountainBikeRide: 'bike',
  Swim: 'swim',
  WeightTraining: 'gym',
  Workout: 'gym',
  Crossfit: 'gym',
  HighIntensityIntervalTraining: 'gym',
  Yoga: 'mobility',
  Pilates: 'mobility'
};

/** A watch says "Workout". The name sometimes says more. */
export function labelFor(sport, name) {
  const type = SPORTS[sport] || 'other';
  if (type !== 'gym') return type;
  const n = String(name || '').toLowerCase();
  if (/\b(hike|hiking|walk)\b/.test(n)) return 'other';
  if (/\bupper\b|\bpush\b|\bpull\b/.test(n)) return 'upper';
  if (/\blower\b|\blegs?\b/.test(n)) return 'lower';
  if (/\bfull[- ]body\b/.test(n)) return 'full';
  if (/\bmobility\b|\bstretch|\byoga\b/.test(n)) return 'mobility';
  return 'gym';
}

function round(n, places) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined;
  const f = Math.pow(10, places || 0);
  return Math.round(n * f) / f;
}

function positive(n, places) {
  const v = round(n, places);
  return v && v > 0 ? v : undefined;
}

/**
 * Strava activity (summary or detail) -> the shape ingestActivity() takes.
 * `distanceUnit` picks mile or kilometre splits.
 */
export function mapActivity(a, distanceUnit) {
  const sport = a.sport_type || a.type || 'Workout';
  const type = labelFor(sport, a.name);
  const family = familyOf(type);
  const cardio = family === 'run' || family === 'bike' || family === 'swim' || family === 'other';
  const local = String(a.start_date_local || a.start_date || '');

  const metrics = {
    calories: positive(a.calories),
    avg_hr: positive(a.average_heartrate),
    max_hr: positive(a.max_heartrate),
    moving_s: positive(a.moving_time),
    elapsed_s: positive(a.elapsed_time),
    effort_score: positive(a.suffer_score)
  };
  if (cardio) {
    // A watch counts steps between machines as "distance". Only keep it where it means something.
    Object.assign(metrics, {
      distance_m: positive(a.distance, 1),
      elev_m: positive(a.total_elevation_gain, 1),
      avg_speed: positive(a.average_speed, 3),
      max_speed: positive(a.max_speed, 3),
      avg_cadence: positive(a.average_cadence, 1)
    });
    if (family === 'bike') {
      Object.assign(metrics, {
        avg_watts: a.device_watts ? positive(a.average_watts) : undefined,
        np_watts: a.device_watts ? positive(a.weighted_average_watts) : undefined,
        kilojoules: positive(a.kilojoules)
      });
    }
  }
  for (const k of Object.keys(metrics)) if (metrics[k] === undefined) delete metrics[k];

  let splits = [];
  if (family === 'run') {
    const src = (distanceUnit === 'km' ? a.splits_metric : a.splits_standard) || [];
    splits = src.map((s) => ({
      distance_m: round(s.distance, 1),
      time_s: s.moving_time || s.elapsed_time,
      elev_m: round(s.elevation_difference, 1),
      avg_hr: positive(s.average_heartrate)
    }));
  } else if ((family === 'swim' || family === 'bike') && Array.isArray(a.laps) && a.laps.length > 1) {
    splits = a.laps.slice(0, 200).map((l) => ({
      label: l.name,
      distance_m: round(l.distance, 1),
      time_s: l.moving_time || l.elapsed_time,
      avg_hr: positive(l.average_heartrate)
    }));
  }
  splits = splits.filter((s) => s.distance_m > 0 && s.time_s > 0);
  for (const s of splits) for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k];

  const best = (a.best_efforts || []).map((e) => {
    const out = { name: e.name, distance_m: e.distance, time_s: e.moving_time || e.elapsed_time };
    if (e.pr_rank === 1) out.pr = true;
    return out;
  });

  // Strava notes which upload an activity came from, e.g. "garmin_ping_123".
  const links = [];
  const garmin = /^garmin_(?:ping|push)_(\d+)/.exec(String(a.external_id || ''));
  if (garmin) links.push({ provider: 'garmin', id: garmin[1] });

  return {
    provider: 'strava',
    id: String(a.id),
    links: links,
    name: a.name || '',
    sport: sport,
    type: type,
    family: family,
    date: local.slice(0, 10),
    start: a.start_date || null,
    // Moving time means little in a gym, where standing still is the rest interval.
    duration_s: (cardio ? a.moving_time : a.elapsed_time) || a.elapsed_time || null,
    metrics: metrics,
    splits: splits,
    best_efforts: best,
    device: a.device_name || undefined,
    url: 'https://www.strava.com/activities/' + a.id
  };
}

/* -------------------------------------------------------------------- Sync */

async function distanceUnit(ctx) {
  const settings = (await getJSON(ctx.store, 'settings')) || {};
  return settings.units && settings.units.distance === 'km' ? 'km' : 'mi';
}

export async function importActivity(ctx, id) {
  const detail = await api(ctx, '/activities/' + id);
  if (!detail) return removeActivity(ctx.store, 'strava', id);
  return ingestActivity(ctx.store, mapActivity(detail, await distanceUnit(ctx)));
}

/**
 * Pull in anything from the last `days` that the log has not seen. Works
 * newest first and stops when the time budget runs out, reporting how many are
 * left so the caller can simply ask again.
 */
export async function sync(ctx, opts) {
  const days = Math.max(1, Math.min(3650, Number(opts && opts.days) || 14));
  const budget = Date.now() + ((opts && opts.budget_ms) || 40000);
  const after = Math.floor(Date.now() / 1000) - days * 86400;
  const result = { created: 0, attached: 0, updated: 0, skipped: 0, remaining: 0, checked: 0 };

  const fresh = [];
  for (let page = 1; page <= 40; page++) {
    const list = await api(ctx, '/athlete/activities?after=' + after + '&per_page=100&page=' + page);
    if (!Array.isArray(list) || !list.length) break;
    result.checked += list.length;
    fresh.push(...(await unseen(ctx.store, 'strava', list.map((a) => String(a.id)))));
    if (list.length < 100) break;
  }

  // Strava lists oldest first here; the newest are the ones worth having soonest.
  fresh.reverse();
  for (let i = 0; i < fresh.length; i++) {
    if (Date.now() > budget) {
      result.remaining = fresh.length - i;
      break;
    }
    const out = await importActivity(ctx, fresh[i]);
    if (result[out.action] !== undefined) result[out.action]++;
    else result.skipped++;
  }

  await setJSON(ctx.store, 'strava:last_sync', { at: new Date().toISOString(), result: result });
  return result;
}

/* ----------------------------------------------------------------- Webhook */

export async function subscribe(ctx, origin) {
  const existing = await getJSON(ctx.store, 'strava:sub');
  const callback = origin + '/api/strava/webhook';
  if (existing && existing.id && existing.callback_url === callback) return existing;

  const verify = randomToken(18);
  // Saved first: Strava calls the webhook to check it before this request returns.
  await setJSON(ctx.store, 'strava:sub', { verify_token: verify, callback_url: callback });

  const form = new URLSearchParams({
    client_id: ctx.env.STRAVA_CLIENT_ID,
    client_secret: ctx.env.STRAVA_CLIENT_SECRET,
    callback_url: callback,
    verify_token: verify
  });
  let res = await ctx.fetch(bases(ctx.env).api + '/push_subscriptions', { method: 'POST', body: form });

  if (!res.ok) {
    // One subscription per Strava app. If a stale one exists, replace it.
    const q = new URLSearchParams({ client_id: ctx.env.STRAVA_CLIENT_ID, client_secret: ctx.env.STRAVA_CLIENT_SECRET });
    const listed = await ctx.fetch(bases(ctx.env).api + '/push_subscriptions?' + q.toString());
    const subs = listed.ok ? await listed.json() : [];
    if (Array.isArray(subs) && subs.length) {
      for (const s of subs) {
        await ctx.fetch(bases(ctx.env).api + '/push_subscriptions/' + s.id + '?' + q.toString(), { method: 'DELETE' });
      }
      res = await ctx.fetch(bases(ctx.env).api + '/push_subscriptions', { method: 'POST', body: form });
    }
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    await ctx.store.del('strava:sub');
    throw new StravaError(
      'Strava would not register the webhook (' + res.status + '). ' +
        'It has to be able to reach ' + callback + ' over https. ' + detail.slice(0, 200),
      502
    );
  }
  const out = await res.json();
  const sub = { id: out.id, verify_token: verify, callback_url: callback, created_at: new Date().toISOString() };
  await setJSON(ctx.store, 'strava:sub', sub);
  return sub;
}

/** Strava's one-time check that the callback URL is ours. */
export async function verifyChallenge(ctx, query) {
  const sub = await getJSON(ctx.store, 'strava:sub');
  if (!sub || query['hub.mode'] !== 'subscribe' || query['hub.verify_token'] !== sub.verify_token) return null;
  return { 'hub.challenge': String(query['hub.challenge'] || '') };
}

/**
 * An event from Strava. Nothing in it is trusted beyond "go look": the activity
 * is fetched from Strava with our own token, so a forged event can at worst
 * make us re-read one of our own activities.
 */
export async function handleEvent(ctx, event) {
  const auth = await loadAuth(ctx);
  const sub = await getJSON(ctx.store, 'strava:sub');
  if (!auth || !event || typeof event !== 'object') return { action: 'ignored' };
  if (sub && sub.id && event.subscription_id && Number(event.subscription_id) !== Number(sub.id)) {
    return { action: 'ignored' };
  }
  if (Number(event.owner_id) !== Number(auth.athlete_id)) return { action: 'ignored' };

  if (event.object_type === 'athlete') {
    if (event.updates && String(event.updates.authorized) === 'false') {
      await ctx.store.del('strava:auth');
      return { action: 'deauthorized' };
    }
    return { action: 'ignored' };
  }
  if (event.object_type !== 'activity' || !/^\d+$/.test(String(event.object_id))) return { action: 'ignored' };

  if (event.aspect_type === 'delete') return removeActivity(ctx.store, 'strava', String(event.object_id));
  return importActivity(ctx, String(event.object_id));
}
