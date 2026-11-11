import test from 'node:test';
import assert from 'node:assert/strict';
import { FileStore, RedisRest, getJSON, setJSON, openStore, resetStoreCache } from '../api/_lib/store.js';
import { redisAvailable, startRedisRest } from './support/redis-rest.mjs';

/** One contract, run against every driver, so they cannot drift apart. */
function contract(name, open) {
  test(name + ': get, set, del', async function () {
    const s = await open();
    assert.equal(await s.get('a'), null);
    assert.equal(await s.set('a', 'one'), true);
    assert.equal(await s.get('a'), 'one');
    await s.del('a');
    assert.equal(await s.get('a'), null);
  });

  test(name + ': set nx only writes when absent', async function () {
    const s = await open();
    assert.equal(await s.set('claim', 'first', { nx: true }), true);
    assert.equal(await s.set('claim', 'second', { nx: true }), false);
    assert.equal(await s.get('claim'), 'first');
  });

  test(name + ': set nx is atomic under a race', async function () {
    const s = await open();
    const wins = await Promise.all(Array.from({ length: 12 }, (_, i) => s.set('race', 'w' + i, { nx: true })));
    assert.equal(wins.filter(Boolean).length, 1);
  });

  test(name + ': ex expires a key', async function () {
    const s = await open();
    await s.set('brief', 'x', { ex: 1 });
    assert.equal(await s.get('brief'), 'x');
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(await s.get('brief'), null);
  });

  test(name + ': mget keeps order and reports gaps', async function () {
    const s = await open();
    await s.set('m1', '1');
    await s.set('m3', '3');
    assert.deepEqual(await s.mget(['m1', 'm2', 'm3']), ['1', null, '3']);
    assert.deepEqual(await s.mget([]), []);
  });

  test(name + ': mget across the chunk boundary', async function () {
    const s = await open();
    const keys = Array.from({ length: 450 }, (_, i) => 'bulk' + i);
    await s.set('bulk0', 'first');
    await s.set('bulk449', 'last');
    const out = await s.mget(keys);
    assert.equal(out.length, 450);
    assert.equal(out[0], 'first');
    assert.equal(out[449], 'last');
    assert.equal(out[200], null);
  });

  test(name + ': sorted index returns a score range in order', async function () {
    const s = await open();
    await s.zadd('idx', 20261110, 'b');
    await s.zadd('idx', 20261109, 'a');
    await s.zadd('idx', 20270101, 'c');
    assert.deepEqual(await s.zrange('idx', '-inf', '+inf'), ['a', 'b', 'c']);
    assert.deepEqual(await s.zrange('idx', 20261110, 20261231), ['b']);
    await s.zadd('idx', 20280101, 'a'); // re-scoring moves, never duplicates
    assert.deepEqual(await s.zrange('idx', '-inf', '+inf'), ['b', 'c', 'a']);
    await s.zrem('idx', 'c');
    assert.deepEqual(await s.zrange('idx', '-inf', '+inf'), ['b', 'a']);
    assert.deepEqual(await s.zrange('nothing', '-inf', '+inf'), []);
  });

  test(name + ': incr counts and expires', async function () {
    const s = await open();
    assert.equal(await s.incr('n', 1), 1);
    assert.equal(await s.incr('n', 1), 2);
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(await s.incr('n', 1), 1);
  });

  test(name + ': JSON helpers and awkward values', async function () {
    const s = await open();
    const value = { text: 'quote " newline \n emoji 🏋️ slash \\', n: 20.411657, list: [1, null, 'x'] };
    await setJSON(s, 'doc', value);
    assert.deepEqual(await getJSON(s, 'doc'), value);
    assert.equal(await getJSON(s, 'missing'), null);
  });
}

contract('FileStore', async () => new FileStore());

if (redisAvailable()) {
  let rest;
  let n = 0;
  test.before(async function () {
    rest = await startRedisRest('test-token');
  });
  test.after(async function () {
    await rest.stop();
  });
  // Each test gets its own key space by flushing first.
  contract('RedisRest', async function () {
    const s = new RedisRest(rest.url, rest.token);
    if (n++ >= 0) await s.cmd('FLUSHALL');
    return s;
  });

  test('RedisRest: a wrong token is an error, not silent data loss', async function () {
    const s = new RedisRest(rest.url, 'wrong');
    await assert.rejects(() => s.get('a'), /database answered 401/);
  });

  test('RedisRest: a command error surfaces', async function () {
    const s = new RedisRest(rest.url, rest.token);
    await s.set('plain', 'x');
    await assert.rejects(() => s.zadd('plain', 1, 'm'), /WRONGTYPE/);
  });
} else {
  test('RedisRest: skipped, redis-server is not installed', { skip: true }, () => {});
}

test('FileStore persists to disk and reloads', async function () {
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), 'store.json');
  const a = new FileStore(file);
  await a.set('k', 'v');
  await a.zadd('idx', 5, 'm');
  const b = new FileStore(file);
  assert.equal(await b.get('k'), 'v');
  assert.deepEqual(await b.zrange('idx', '-inf', '+inf'), ['m']);
});

test('openStore refuses a file store on Vercel', function () {
  resetStoreCache();
  assert.equal(openStore({ VERCEL: '1', MG_DATA_FILE: '/tmp/x.json' }), null);
  resetStoreCache();
  assert.ok(openStore({ KV_REST_API_URL: 'https://x', KV_REST_API_TOKEN: 't' }) instanceof RedisRest);
  resetStoreCache();
  assert.ok(openStore({ UPSTASH_REDIS_REST_URL: 'https://x', UPSTASH_REDIS_REST_TOKEN: 't' }) instanceof RedisRest);
  resetStoreCache();
});
