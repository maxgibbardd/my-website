/*
 * fake-strava.mjs: a stand-in for the parts of Strava this site talks to: the OAuth token
 * exchange, the activity list and detail endpoints, and webhook subscriptions.
 *
 * Tests add activities to `state.activities` and watch what the site does.
 */

import http from 'node:http';

export async function startFakeStrava() {
  const state = {
    athlete: { id: 4242, firstname: 'Test', lastname: 'Athlete' },
    activities: new Map(),
    subscriptions: [],
    calls: [],
    tokens: 0,
    failNext: null
  };

  const server = http.createServer(function (req, res) {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async function () {
      const url = new URL(req.url, 'http://x');
      state.calls.push(req.method + ' ' + url.pathname);
      const json = (status, body) => {
        res.statusCode = status;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(body));
      };
      if (state.failNext) {
        const status = state.failNext;
        state.failNext = null;
        return json(status, { message: 'forced' });
      }

      if (url.pathname === '/oauth/authorize') {
        const back = new URL(url.searchParams.get('redirect_uri'));
        back.searchParams.set('code', 'code-1');
        back.searchParams.set('scope', url.searchParams.get('scope'));
        back.searchParams.set('state', url.searchParams.get('state'));
        res.statusCode = 302;
        res.setHeader('location', back.toString());
        return res.end();
      }
      if (url.pathname === '/oauth/token') {
        const body = JSON.parse(raw || '{}');
        if (body.client_secret !== 'strava-secret') return json(401, { message: 'bad secret' });
        state.tokens++;
        return json(200, {
          access_token: 'access-' + state.tokens,
          refresh_token: 'refresh-' + state.tokens,
          expires_at: Math.floor(Date.now() / 1000) + 21600,
          athlete: state.athlete
        });
      }
      if (url.pathname === '/oauth/deauthorize') return json(200, {});

      if (url.pathname === '/push_subscriptions') {
        if (req.method === 'GET') return json(200, state.subscriptions);
        const form = new URLSearchParams(raw);
        if (state.subscriptions.length) return json(400, { message: 'already exists' });
        // Like the real thing: prove the callback is theirs before accepting.
        const check = new URL(form.get('callback_url'));
        check.searchParams.set('hub.mode', 'subscribe');
        check.searchParams.set('hub.verify_token', form.get('verify_token'));
        check.searchParams.set('hub.challenge', 'challenge-xyz');
        const back = await fetch(check).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!back || back['hub.challenge'] !== 'challenge-xyz') return json(400, { message: 'callback did not verify' });
        const sub = { id: 900 + state.subscriptions.length + 1, callback_url: form.get('callback_url') };
        state.subscriptions.push(sub);
        return json(201, { id: sub.id });
      }
      const subMatch = /^\/push_subscriptions\/(\d+)$/.exec(url.pathname);
      if (subMatch && req.method === 'DELETE') {
        state.subscriptions = state.subscriptions.filter((s) => s.id !== Number(subMatch[1]));
        res.statusCode = 204;
        return res.end();
      }

      if (!/^Bearer access-/.test(req.headers.authorization || '')) return json(401, { message: 'no token' });

      if (url.pathname === '/athlete/activities') {
        const after = Number(url.searchParams.get('after') || 0);
        const page = Number(url.searchParams.get('page') || 1);
        const per = Number(url.searchParams.get('per_page') || 30);
        const all = [...state.activities.values()]
          .filter((a) => Date.parse(a.start_date) / 1000 > after)
          .sort((a, b) => Date.parse(a.start_date) - Date.parse(b.start_date));
        return json(200, all.slice((page - 1) * per, page * per));
      }
      const act = /^\/activities\/(\d+)$/.exec(url.pathname);
      if (act) {
        const found = state.activities.get(act[1]);
        return found ? json(200, found) : json(404, { message: 'Record Not Found' });
      }
      json(404, { message: 'no such route' });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  return {
    base: base,
    state: state,
    add(activity) {
      state.activities.set(String(activity.id), activity);
      return activity;
    },
    stop: () => new Promise((r) => server.close(r))
  };
}

/** An activity in Strava's own shape. `local` is wall-clock time, `offsetHours` the zone. */
export function activity(id, sport, local, over) {
  const offset = (over && over.offsetHours) ?? -5;
  const utc = new Date(Date.parse(local + 'Z') - offset * 3600000).toISOString().replace('.000', '');
  return Object.assign(
    {
      id: id,
      name: 'Morning ' + sport,
      sport_type: sport,
      type: sport,
      start_date: utc,
      start_date_local: local + 'Z',
      elapsed_time: 3600,
      moving_time: 3300,
      distance: 0,
      total_elevation_gain: 0,
      calories: 400,
      average_heartrate: 141.2,
      max_heartrate: 172,
      device_name: 'Garmin Forerunner 955',
      external_id: 'garmin_ping_' + (700000 + Number(id))
    },
    over || {}
  );
}
