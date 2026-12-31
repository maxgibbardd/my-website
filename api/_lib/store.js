/*
 * store.js: the only file that knows where data lives.
 *
 * Everything else talks to this small key-value interface, so moving to a
 * different database later means rewriting one driver, not the apps.
 *
 *   get(key)                      -> string | null
 *   set(key, value, {nx, ex})     -> true if written (nx = only if absent, ex = ttl seconds)
 *   del(...keys)
 *   mget(keys)                    -> (string | null)[]
 *   zadd(key, score, member)      sorted index
 *   zrem(key, member)
 *   zrange(key, min, max)         -> members with min <= score <= max, ascending
 *   incr(key, ttlSeconds)         -> counter value; the ttl is refreshed on every hit
 *
 * Two drivers:
 *   RedisRest  Upstash Redis over its REST API. Plain fetch, no client library.
 *   FileStore  A JSON file under .data/, for local development and tests.
 */

import fs from 'node:fs';
import path from 'node:path';

const PREFIX = 'mg:';

/* Redis -------------------------------------------------------------------- */

export class RedisRest {
  constructor(url, token, fetchImpl) {
    this.url = url.replace(/\/+$/, '');
    this.token = token;
    this.fetch = fetchImpl || globalThis.fetch;
  }

  async pipeline(commands) {
    if (!commands.length) return [];
    const res = await this.fetch(this.url + '/pipeline', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + this.token,
        'content-type': 'application/json'
      },
      body: JSON.stringify(commands)
    });
    if (!res.ok) {
      throw new Error('store: database answered ' + res.status);
    }
    const out = await res.json();
    return out.map(function (entry) {
      if (entry && entry.error) throw new Error('store: ' + entry.error);
      return entry ? entry.result : null;
    });
  }

  async cmd(...args) {
    return (await this.pipeline([args]))[0];
  }

  async get(key) {
    return this.cmd('GET', PREFIX + key);
  }

  async set(key, value, opts) {
    const args = ['SET', PREFIX + key, String(value)];
    if (opts && opts.ex) args.push('EX', String(Math.ceil(opts.ex)));
    if (opts && opts.nx) args.push('NX');
    return (await this.cmd(...args)) === 'OK';
  }

  async del(...keys) {
    if (!keys.length) return;
    await this.cmd('DEL', ...keys.map((k) => PREFIX + k));
  }

  async mget(keys) {
    const out = [];
    // Chunked so one request never grows without bound as the log gets long.
    for (let i = 0; i < keys.length; i += 200) {
      const slice = keys.slice(i, i + 200).map((k) => PREFIX + k);
      out.push(...(await this.cmd('MGET', ...slice)));
    }
    return out;
  }

  async zadd(key, score, member) {
    await this.cmd('ZADD', PREFIX + key, String(score), member);
  }

  async zrem(key, member) {
    await this.cmd('ZREM', PREFIX + key, member);
  }

  async zrange(key, min, max) {
    return this.cmd('ZRANGE', PREFIX + key, String(min), String(max), 'BYSCORE');
  }

  async incr(key, ttl) {
    const out = await this.pipeline([
      ['INCR', PREFIX + key],
      ['EXPIRE', PREFIX + key, String(ttl)]
    ]);
    return Number(out[0]);
  }
}

/* File --------------------------------------------------------------------- */

export class FileStore {
  constructor(file) {
    this.file = file || null;
    this.kv = new Map(); // key -> { v, exp }
    this.z = new Map(); // key -> Map(member -> score)
    if (this.file && fs.existsSync(this.file)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        for (const [k, e] of Object.entries(raw.kv || {})) this.kv.set(k, e);
        for (const [k, m] of Object.entries(raw.z || {})) this.z.set(k, new Map(Object.entries(m)));
      } catch (err) {
        throw new Error('store: ' + this.file + ' is not valid JSON (' + err.message + ')');
      }
    }
  }

  flush() {
    if (!this.file) return;
    const z = {};
    for (const [k, m] of this.z) z[k] = Object.fromEntries(m);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ kv: Object.fromEntries(this.kv), z: z }));
    fs.renameSync(tmp, this.file);
  }

  live(key) {
    const e = this.kv.get(key);
    if (!e) return null;
    if (e.exp && e.exp <= Date.now()) {
      this.kv.delete(key);
      return null;
    }
    return e;
  }

  async get(key) {
    const e = this.live(key);
    return e ? e.v : null;
  }

  async set(key, value, opts) {
    if (opts && opts.nx && this.live(key)) return false;
    this.kv.set(key, { v: String(value), exp: opts && opts.ex ? Date.now() + opts.ex * 1000 : 0 });
    this.flush();
    return true;
  }

  async del(...keys) {
    for (const k of keys) {
      this.kv.delete(k);
      this.z.delete(k);
    }
    this.flush();
  }

  async mget(keys) {
    return keys.map((k) => {
      const e = this.live(k);
      return e ? e.v : null;
    });
  }

  async zadd(key, score, member) {
    if (!this.z.has(key)) this.z.set(key, new Map());
    this.z.get(key).set(member, Number(score));
    this.flush();
  }

  async zrem(key, member) {
    const m = this.z.get(key);
    if (m) m.delete(member);
    this.flush();
  }

  async zrange(key, min, max) {
    const m = this.z.get(key);
    if (!m) return [];
    const lo = min === '-inf' ? -Infinity : Number(min);
    const hi = max === '+inf' ? Infinity : Number(max);
    return [...m.entries()]
      .filter(([, s]) => s >= lo && s <= hi)
      .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
      .map(([member]) => member);
  }

  async incr(key, ttl) {
    const e = this.live(key);
    const n = (e ? Number(e.v) : 0) + 1;
    this.kv.set(key, { v: String(n), exp: Date.now() + ttl * 1000 });
    this.flush();
    return n;
  }
}

/* Helpers ------------------------------------------------------------------ */

export async function getJSON(store, key) {
  const raw = await store.get(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

export function setJSON(store, key, value, opts) {
  return store.set(key, JSON.stringify(value), opts);
}

/* Choice ------------------------------------------------------------------- */

export function redisEnv(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url, token: token } : null;
}

const opened = new Map();

/** The store for this deployment, or null when none is configured. */
export function openStore(env) {
  env = env || process.env;
  const redis = redisEnv(env);
  let key = null;
  if (redis) key = 'redis:' + redis.url + ':' + redis.token;
  // Local only. A serverless filesystem is thrown away between requests, so a
  // file store is refused on Vercel rather than silently losing every write.
  else if (env.MG_DATA_FILE && !env.VERCEL) key = 'file:' + env.MG_DATA_FILE;
  if (!key) return null;
  if (!opened.has(key)) {
    opened.set(key, redis ? new RedisRest(redis.url, redis.token) : new FileStore(env.MG_DATA_FILE));
  }
  return opened.get(key);
}

export function resetStoreCache() {
  opened.clear();
}
