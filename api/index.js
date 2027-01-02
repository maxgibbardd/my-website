/*
 * /api — every private endpoint, in one function.
 *
 * vercel.json sends /api/<anything> here. One function keeps the whole private
 * side inside a single cold start and well clear of the per-deployment function
 * limit as more apps are added.
 *
 * Nothing is served without a valid session except the routes marked `open`,
 * and those are the ones an outside service has to be able to call.
 */

import { openStore } from './_lib/store.js';
import { HttpError, parseCookies, readJSON, send, redirect, clientIp, originOf, isSecure, sameOrigin } from './_lib/http.js';
import * as auth from './_lib/auth.js';
import * as wk from './_lib/workouts.js';
import * as strava from './_lib/strava.js';
import { handlePush } from './_lib/garmin.js';
import { ensureSeed } from './_lib/seed.js';
import * as fin from './_lib/finance.js';
import * as market from './_lib/market.js';
import * as bank from './_lib/simplefin.js';
import * as plaid from './_lib/plaid.js';
import * as feeds from './_lib/feeds.js';
import * as spend from './_lib/spending.js';

/* ------------------------------------------------------------------ Setup */

function missingConfig(env, store) {
  const missing = [];
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) missing.push('SESSION_SECRET');
  if (!env.PRIVATE_PASSWORD_HASH) missing.push('PRIVATE_PASSWORD_HASH');
  if (!store) missing.push('KV_REST_API_URL and KV_REST_API_TOKEN');
  return missing;
}

function routePath(req) {
  const url = new URL(req.url, 'http://x');
  let path = url.pathname;
  // After a rewrite some hosts report the destination; the original path then rides in the query.
  if (path === '/api' || path === '/api/' || path === '/api/index') {
    const q = url.searchParams.getAll('path');
    if (q.length) path = '/api/' + q.join('/');
  }
  url.searchParams.delete('path');
  return {
    parts: path.replace(/^\/api\/?/, '').split('/').filter(Boolean),
    query: Object.fromEntries(url.searchParams)
  };
}

/* ----------------------------------------------------------------- Routes */

const routes = [];
function route(method, pattern, handler, opts) {
  routes.push({ method: method, parts: pattern.split('/').filter(Boolean), handler: handler, open: Boolean(opts && opts.open) });
}

function match(method, parts) {
  let pathMatched = false;
  for (const r of routes) {
    if (r.parts.length !== parts.length) continue;
    const params = {};
    const ok = r.parts.every(function (p, i) {
      if (p[0] === ':') {
        params[p.slice(1)] = decodeURIComponent(parts[i]);
        return true;
      }
      return p === parts[i];
    });
    if (!ok) continue;
    pathMatched = true;
    if (r.method === method) return { route: r, params: params };
  }
  return pathMatched ? { wrongMethod: true } : null;
}

/* Auth ------------------------------------------------------------------- */

route('GET', 'auth/session', async (c) => ({ authenticated: c.authed }), { open: true });

route(
  'POST',
  'auth/login',
  async function (c) {
    const ip = clientIp(c.req);
    const gate = await auth.loginAllowed(c.store, ip);
    if (!gate.ok) throw new HttpError(429, 'Too many tries. Try again in fifteen minutes.');
    const body = await readJSON(c.req);
    if (!auth.verifyPassword(String(body.password || ''), c.env.PRIVATE_PASSWORD_HASH)) {
      await auth.recordLoginFailure(c.store, ip);
      throw new HttpError(401, 'Incorrect password.');
    }
    await auth.clearLoginFailures(c.store, ip);
    c.res.setHeader('set-cookie', auth.sessionCookie(auth.issueSession(c.env.SESSION_SECRET), isSecure(c.req, c.env)));
    return { authenticated: true };
  },
  { open: true }
);

route(
  'POST',
  'auth/logout',
  async function (c) {
    c.res.setHeader('set-cookie', auth.clearCookie(isSecure(c.req, c.env)));
    return { authenticated: false };
  },
  { open: true }
);

/* Workouts ---------------------------------------------------------------- */

route('GET', 'workouts', async function (c) {
  await ensureSeed(c.store);
  const [workouts, settings] = await Promise.all([
    wk.listWorkouts(c.store, { from: c.query.from, to: c.query.to }),
    wk.getSettings(c.store)
  ]);
  return { workouts: workouts, settings: settings };
});

route('POST', 'workouts', async function (c) {
  return { workout: await wk.createWorkout(c.store, await readJSON(c.req)) };
});

route('GET', 'workouts/:id', async function (c) {
  const workout = await wk.getWorkout(c.store, c.params.id);
  if (!workout) throw new HttpError(404, 'That workout does not exist.');
  return { workout: workout };
});

route('PATCH', 'workouts/:id', async function (c) {
  const workout = await wk.patchWorkout(c.store, c.params.id, await readJSON(c.req));
  if (!workout) throw new HttpError(404, 'That workout does not exist.');
  return { workout: workout };
});

route('DELETE', 'workouts/:id', async function (c) {
  if (!(await wk.deleteWorkout(c.store, c.params.id))) throw new HttpError(404, 'That workout does not exist.');
  return { deleted: true };
});

route('POST', 'workouts/:id/merge', async function (c) {
  const body = await readJSON(c.req);
  const workout = await wk.mergeWorkouts(c.store, c.params.id, String(body.into || ''));
  if (!workout) throw new HttpError(404, 'One of those workouts does not exist.');
  return { workout: workout };
});

route('GET', 'settings', async (c) => ({ settings: await wk.getSettings(c.store) }));
route('PUT', 'settings', async (c) => ({ settings: await wk.saveSettings(c.store, await readJSON(c.req)) }));

route('GET', 'export', async function (c) {
  const out = {
    exported_at: new Date().toISOString(),
    settings: await wk.getSettings(c.store),
    workouts: await wk.listWorkouts(c.store)
  };
  c.res.setHeader('content-disposition', 'attachment; filename="training-log-' + out.exported_at.slice(0, 10) + '.json"');
  return out;
});

/* Strava ----------------------------------------------------------------- */

function needStrava(c) {
  if (!strava.stravaConfigured(c.env)) {
    throw new HttpError(409, 'Strava is not set up on the server yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET.');
  }
}

route('GET', 'strava/status', async (c) => strava.status(c));

route('GET', 'strava/connect', async function (c) {
  needStrava(c);
  redirect(c.res, await strava.authorizeUrl(c, originOf(c.req, c.env)));
});

route('GET', 'strava/callback', async function (c) {
  needStrava(c);
  let note = 'connected';
  try {
    await strava.finishAuthorize(c, c.query);
    // Turning on push is part of connecting. If Strava cannot reach us (a
    // localhost run, say) the connection still stands and sync-on-open covers it.
    await strava.subscribe(c, originOf(c.req, c.env)).catch(function () {
      note = 'connected-nopush';
    });
  } catch (err) {
    note = 'failed';
  }
  redirect(c.res, '/private/workouts/?strava=' + note + '#settings');
});

route('POST', 'strava/sync', async function (c) {
  needStrava(c);
  const body = await readJSON(c.req);
  return { result: await strava.sync(c, { days: body.days }) };
});

route('POST', 'strava/subscribe', async function (c) {
  needStrava(c);
  await strava.subscribe(c, originOf(c.req, c.env));
  return strava.status(c);
});

route('POST', 'strava/disconnect', async function (c) {
  needStrava(c);
  await strava.disconnect(c);
  return strava.status(c);
});

route(
  'GET',
  'strava/webhook',
  async function (c) {
    const answer = await strava.verifyChallenge(c, c.query);
    if (!answer) throw new HttpError(403, 'Not recognised.');
    return answer;
  },
  { open: true }
);

route(
  'POST',
  'strava/webhook',
  async function (c) {
    // Always 200: Strava retries anything else, and a retry of a bad event is still bad.
    try {
      if (strava.stravaConfigured(c.env)) await strava.handleEvent(c, await readJSON(c.req));
    } catch (err) {
      console.error('strava webhook:', err.message);
    }
    return { ok: true };
  },
  { open: true }
);

/* Garmin ----------------------------------------------------------------- */

route(
  'POST',
  'garmin/webhook',
  async function (c) {
    if (!c.env.GARMIN_WEBHOOK_TOKEN || !auth.safeEqual(c.query.token, c.env.GARMIN_WEBHOOK_TOKEN)) {
      throw new HttpError(403, 'Not recognised.');
    }
    try {
      await handlePush(c.store, await readJSON(c.req));
    } catch (err) {
      console.error('garmin webhook:', err.message);
    }
    return { ok: true };
  },
  { open: true }
);

/* Finances ---------------------------------------------------------------- */

route('GET', 'finance', async (c) => Object.assign(await fin.snapshot(c.store), await feeds.summary(c)));

route('POST', 'finance/accounts', async function (c) {
  return { account: await fin.createAccount(c.store, await readJSON(c.req)) };
});

route('PATCH', 'finance/accounts/:id', async function (c) {
  const account = await fin.patchAccount(c.store, c.params.id, await readJSON(c.req));
  if (!account) throw new HttpError(404, 'That account does not exist.');
  // Which side of the ledger a linked account is on decides whether its transactions are counted.
  if (account.source) await bank.reconsider(c, account.id);
  return { account: account };
});

route('DELETE', 'finance/accounts/:id', async function (c) {
  const account = (await fin.readAccounts(c.store)).find((a) => a.id === c.params.id);
  if (!account || !(await fin.deleteAccount(c.store, c.params.id))) throw new HttpError(404, 'That account does not exist.');
  await bank.forget(c, account);
  return { deleted: true };
});

route('POST', 'finance/accounts/:id/absorb', async function (c) {
  const account = await bank.absorb(c, c.params.id, String((await readJSON(c.req)).other || ''));
  if (!account) throw new HttpError(404, 'One of those accounts does not exist.');
  return { account: account };
});

/* Linked bank accounts, through Plaid */

route('POST', 'finance/plaid/start', async (c) => plaid.startLink(c, await readJSON(c.req), originOf(c.req, c.env)));
route('POST', 'finance/plaid/finish', async (c) => plaid.finishLink(c, { tz: (await readJSON(c.req)).tz }));

route('DELETE', 'finance/plaid/:item', async function (c) {
  if (!(await plaid.removeItem(c, c.params.item))) throw new HttpError(404, 'That bank is not linked.');
  return { removed: true };
});

/* Linked bank accounts, through SimpleFIN: no longer offered, but a link made earlier keeps working */

route('POST', 'finance/link', async (c) => ({ result: await bank.connect(c, await readJSON(c.req)) }));

route('POST', 'finance/link/sync', async function (c) {
  const body = await readJSON(c.req);
  return { result: await feeds.sync(c, { force: Boolean(body.force), tz: body.tz }) };
});

route('DELETE', 'finance/link', async function (c) {
  if (!(await bank.disconnect(c))) throw new HttpError(409, 'No accounts are linked.');
  return { disconnected: true };
});

route('POST', 'finance/link/restore', async function (c) {
  if (!(await bank.restore(c, String((await readJSON(c.req)).key || '')))) throw new HttpError(404, 'That account is not on the left-out list.');
  return { restored: true };
});

route('GET', 'finance/tx/:month', async (c) => ({ transactions: await bank.monthDetail(c, c.params.month) }));
route('PATCH', 'finance/tx/:month', async (c) => ({ transactions: await bank.overrule(c, c.params.month, await readJSON(c.req)) }));

route('PUT', 'finance/balances', async (c) => fin.setBalances(c.store, await readJSON(c.req)));

route('PUT', 'finance/flow/:month', async (c) => fin.setFlowMonth(c.store, c.params.month, await readJSON(c.req)));

route('DELETE', 'finance/flow/:month', async function (c) {
  if (!(await fin.deleteFlowMonth(c.store, c.params.month))) throw new HttpError(404, 'Nothing is recorded for that month.');
  return { deleted: true };
});

route('GET', 'finance/market', async (c) => market.view(c));
route('POST', 'finance/market/refresh', async function (c) {
  // The page asks in short rounds so rows fill in as they arrive; anything else gets the default.
  const ms = Number((await readJSON(c.req)).ms);
  return market.refresh(c, Number.isFinite(ms) ? { budgetMs: Math.min(25000, Math.max(1000, ms)) } : undefined);
});
route('POST', 'finance/watch', async (c) => market.addSymbol(c, await readJSON(c.req)));

route('DELETE', 'finance/watch/:symbol', async function (c) {
  const out = await market.removeSymbol(c, c.params.symbol);
  if (!out) throw new HttpError(404, 'That company is not on the list.');
  return out;
});

/* Spending, from pasted statements */

route('GET', 'finance/spending', async (c) => Object.assign(await spend.snapshot(c.store), { linked: await feeds.spending(c) }));

route('POST', 'finance/spending/import', async (c) => spend.importText(c.store, await readJSON(c.req)));

route('DELETE', 'finance/spending/imports/:id', async function (c) {
  if (!(await spend.undoImport(c.store, c.params.id))) throw new HttpError(404, 'That import is not here.');
  return { undone: true };
});

route('PUT', 'finance/spending/rules/:merchant', async function (c) {
  const body = await readJSON(c.req);
  return spend.setRule(c.store, c.params.merchant, body.category === undefined ? null : body.category);
});

route('PUT', 'finance/spending/subs/:key', async (c) => spend.setSub(c.store, c.params.key, await readJSON(c.req)));

route('GET', 'finance/export', async function (c) {
  const out = Object.assign({ exported_at: new Date().toISOString(), note: 'Amounts are in cents.' }, await fin.snapshot(c.store), await bank.exportData(c), { watchlist: await market.watchlist(c.store) }, await spend.exportData(c.store));
  c.res.setHeader('content-disposition', 'attachment; filename="finances-' + out.exported_at.slice(0, 10) + '.json"');
  return out;
});

/* Nightly sweep ---------------------------------------------------------- */

route(
  'GET',
  'cron/sync',
  async function (c) {
    const bearer = String(c.req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!c.env.CRON_SECRET || !auth.safeEqual(bearer, c.env.CRON_SECRET)) throw new HttpError(401, 'Not recognised.');
    // Unrelated jobs. One failing, or not being set up, must not stop the others.
    const out = {};
    try {
      if (!strava.stravaConfigured(c.env)) out.skipped = 'strava not configured';
      else if (!(await strava.status(c)).connected) out.skipped = 'strava not connected';
      else out.result = await strava.sync(c, { days: 7 });
    } catch (err) {
      console.error('cron strava:', err.message);
      out.error = 'strava sync failed';
    }
    try {
      const linked = (await feeds.summary(c)).link.connected;
      out.bank = linked ? await feeds.sync(c, {}) : { skipped: 'no accounts linked' };
    } catch (err) {
      console.error('cron bank:', err.message);
      out.bank = { error: 'sync failed' };
    }
    try {
      if (!market.marketConfigured(c.env)) out.market = { skipped: 'no price feed key' };
      else {
        const m = await market.refresh(c, { budgetMs: 35000 });
        out.market = { pending: m.pending, used: m.budget.used };
      }
    } catch (err) {
      console.error('cron market:', err.message);
      out.market = { error: 'refresh failed' };
    }
    return out;
  },
  { open: true }
);

/* ---------------------------------------------------------------- Handler */

export default async function handler(req, res) {
  const env = process.env;
  try {
    const store = openStore(env);
    const { parts, query } = routePath(req);
    const method = String(req.method || 'GET').toUpperCase();

    const missing = missingConfig(env, store);
    if (missing.length) {
      // Say what is missing, never fall back to something insecure.
      return send(res, 503, { error: 'not_configured', message: 'The private area is not set up yet.', missing: missing });
    }

    const found = match(method, parts);
    if (!found) return send(res, 404, { error: 'not_found', message: 'No such endpoint.' });
    if (found.wrongMethod) return send(res, 405, { error: 'method_not_allowed', message: 'Method not allowed.' });

    const cookies = parseCookies(req.headers.cookie);
    const authed = auth.verifySession(env.SESSION_SECRET, cookies[auth.COOKIE]);
    if (!found.route.open && !authed) {
      return send(res, 401, { error: 'unauthenticated', message: 'Sign in first.' });
    }
    if (method !== 'GET' && !sameOrigin(req, env) && (authed || parts[0] === 'auth')) {
      return send(res, 403, { error: 'cross_origin', message: 'Cross-site requests are not accepted.' });
    }

    const ctx = { req: req, res: res, env: env, store: store, query: query, params: found.params, authed: authed, fetch: globalThis.fetch };
    const body = await found.route.handler(ctx);
    if (!res.writableEnded) send(res, 200, body === undefined ? { ok: true } : body);
  } catch (err) {
    if (res.writableEnded) return;
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('api:', err);
    send(
      res,
      status,
      Object.assign({}, err instanceof HttpError ? err.extra : null, {
        error: status >= 500 ? 'server_error' : 'bad_request',
        message: status >= 500 && !(err instanceof HttpError) && !err.status ? 'Something went wrong on the server.' : err.message
      })
    );
  }
}
