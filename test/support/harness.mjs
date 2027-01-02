/*
 * Call the API handler directly, the way the platform would, without a socket.
 */

import { Readable } from 'node:stream';
import handler from '../../api/index.js';
import { FileStore, RedisRest } from '../../api/_lib/store.js';
import { hashPassword } from '../../api/_lib/auth.js';

const MANAGED = [
  'SESSION_SECRET',
  'PRIVATE_PASSWORD_HASH',
  'PUBLIC_ORIGIN',
  'MG_DATA_FILE',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'STRAVA_CLIENT_ID',
  'STRAVA_CLIENT_SECRET',
  'STRAVA_WEB_BASE',
  'STRAVA_API_BASE',
  'CRON_SECRET',
  'GARMIN_WEBHOOK_TOKEN',
  'ALPHA_VANTAGE_KEY',
  'ALPHA_VANTAGE_BASE',
  'ALPHA_VANTAGE_GAP_MS',
  'SIMPLEFIN_ALLOW_ORIGIN',
  'PLAID_CLIENT_ID',
  'PLAID_SECRET',
  'PLAID_ENV',
  'PLAID_API_BASE',
  'VERCEL'
];

export const PASSWORD = 'correct horse battery';
const HASH = hashPassword(PASSWORD);

export function baseEnv(extra) {
  return Object.assign(
    {
      SESSION_SECRET: 'test-secret-test-secret-test-secret-0123',
      PRIVATE_PASSWORD_HASH: HASH,
      PUBLIC_ORIGIN: 'https://site.test'
    },
    extra || {}
  );
}

/** Replace process.env for the handler and hand back a client bound to one cookie jar. */
export function client(env, store) {
  let cookie = '';

  // Every setting the API reads is set or cleared before each call, so one
  // test's environment can never leak into the next.
  function withEnv(fn) {
    for (const k of MANAGED) {
      if (env[k] === undefined || env[k] === '') delete process.env[k];
      else process.env[k] = env[k];
    }
    return fn();
  }

  async function call(method, path, body, headers) {
    const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
    const req = Readable.from(payload);
    req.method = method;
    req.url = path;
    req.headers = Object.assign(
      { host: 'site.test', 'x-forwarded-for': '203.0.113.9' },
      cookie ? { cookie: cookie } : {},
      body === undefined ? {} : { 'content-type': 'application/json' },
      headers || {}
    );
    req.socket = { remoteAddress: '127.0.0.1' };

    const out = { status: 0, headers: {}, text: '' };
    const res = {
      statusCode: 200,
      writableEnded: false,
      setHeader: (k, v) => (out.headers[k.toLowerCase()] = v),
      getHeader: (k) => out.headers[k.toLowerCase()],
      end(chunk) {
        out.status = res.statusCode;
        out.text = chunk ? String(chunk) : '';
        res.writableEnded = true;
      }
    };

    await withEnv(() => handler(req, res));

    const set = out.headers['set-cookie'];
    if (set) {
      const pair = String(set).split(';')[0];
      cookie = pair.endsWith('=') ? '' : pair;
    }
    try {
      out.json = out.text ? JSON.parse(out.text) : null;
    } catch (e) {
      out.json = null;
    }
    return out;
  }

  return {
    call: call,
    get: (p, h) => call('GET', p, undefined, h),
    post: (p, b, h) => call('POST', p, b === undefined ? {} : b, h),
    patch: (p, b) => call('PATCH', p, b),
    put: (p, b) => call('PUT', p, b),
    del: (p) => call('DELETE', p),
    login: () => call('POST', '/api/auth/login', { password: PASSWORD }),
    setCookie: (c) => (cookie = c),
    get cookie() {
      return cookie;
    }
  };
}

/** A fresh local data file per test, selected through the env like production selects Redis. */
export async function tempDataFile() {
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mg-api-')), 'store.json');
}

export { FileStore, RedisRest };
