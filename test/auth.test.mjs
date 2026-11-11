import test from 'node:test';
import assert from 'node:assert/strict';
import * as auth from '../api/_lib/auth.js';
import middleware from '../middleware.js';
import { FileStore } from '../api/_lib/store.js';

const SECRET = 'a-long-secret-a-long-secret-a-long-secret';

test('password: hash verifies, and nothing else does', function () {
  const hash = auth.hashPassword('correct horse battery');
  assert.match(hash, /^scrypt\.16384\.8\.1\.[\w-]+\.[\w-]+$/);
  assert.equal(auth.verifyPassword('correct horse battery', hash), true);
  assert.equal(auth.verifyPassword('correct horse batterx', hash), false);
  assert.equal(auth.verifyPassword('', hash), false);
  assert.equal(auth.verifyPassword(undefined, hash), false);
  assert.notEqual(auth.hashPassword('correct horse battery'), hash, 'salted');
});

test('password: malformed stored hashes fail closed', function () {
  for (const bad of ['', 'plaintext', 'scrypt.1.8.1.aa.bb', 'scrypt.16384.8.1..', 'bcrypt.16384.8.1.aa.bb', null, 'scrypt.99999999.8.1.aa.bb']) {
    assert.equal(auth.verifyPassword('anything', bad), false, String(bad));
  }
});

test('session: valid until expiry, and only with the right secret', function () {
  const now = Date.UTC(2026, 10, 11);
  const token = auth.issueSession(SECRET, now);
  assert.equal(auth.verifySession(SECRET, token, now), true);
  assert.equal(auth.verifySession(SECRET, token, now + 29 * 86400000), true);
  assert.equal(auth.verifySession(SECRET, token, now + 31 * 86400000), false);
  assert.equal(auth.verifySession('another-secret-another-secret-another', token, now), false);
  assert.equal(auth.verifySession('', token, now), false);
});

test('session: any tampering invalidates it', function () {
  const token = auth.issueSession(SECRET);
  const p = token.split('.');
  const later = [p[0], String(Number(p[1]) + 999999), p[2], p[3]].join('.');
  assert.equal(auth.verifySession(SECRET, later), false, 'extended expiry');
  assert.equal(auth.verifySession(SECRET, token.slice(0, -2) + 'xx'), false, 'changed signature');
  assert.equal(auth.verifySession(SECRET, p.slice(0, 3).join('.')), false, 'missing signature');
  assert.equal(auth.verifySession(SECRET, 'v2.' + p.slice(1).join('.')), false, 'other version');
  for (const junk of ['', 'a.b.c.d', undefined, null, 42, {}]) assert.equal(auth.verifySession(SECRET, junk), false);
});

test('session: the edge check and the server check agree', async function () {
  // The edge code is a second implementation of verifySession, so it is tested against the first.
  const through = async (secret, token) => {
    process.env.SESSION_SECRET = secret;
    const res = await middleware(new Request('https://site.test/private/workouts/', { headers: { cookie: 'mg_session=' + token } }));
    delete process.env.SESSION_SECRET;
    return res.headers.get('x-middleware-next') === '1';
  };
  const token = auth.issueSession(SECRET);
  assert.equal(await through(SECRET, token), true);
  assert.equal(auth.verifySession(SECRET, token), true);
  assert.equal(await through(SECRET, token.slice(0, -2) + 'xx'), false);
  assert.equal(await through('some-other-secret-some-other-secret-xx', token), false);
  assert.equal(await through(SECRET, auth.issueSession(SECRET, Date.now() - 40 * 86400000)), false, 'expired');
  assert.equal(await through('', token), false);
  assert.equal(await through(SECRET, ''), false);
  const p = token.split('.');
  assert.equal(await through(SECRET, [p[0], String(Number(p[1]) + 999999), p[2], p[3]].join('.')), false, 'extended expiry');
});

test('middleware: turns strangers away from /private and lets the login page through', async function () {
  process.env.SESSION_SECRET = SECRET;
  const at = (path, cookie) => middleware(new Request('https://site.test' + path, { headers: cookie ? { cookie: cookie } : {} }));

  for (const path of ['/private', '/private/', '/private/workouts/', '/private/workouts/js/app.js', '/private/index.html']) {
    const res = await at(path);
    assert.equal(res.status, 307, path);
    const to = new URL(res.headers.get('location'));
    assert.equal(to.pathname, '/private/login.html');
    assert.equal(to.searchParams.get('next'), path);
  }
  for (const path of ['/private/login.html', '/private/assets/private.css', '/private/assets/login.js']) {
    assert.equal((await at(path)).headers.get('x-middleware-next'), '1', path);
  }

  const good = 'other=1; mg_session=' + auth.issueSession(SECRET);
  assert.equal((await at('/private/workouts/', good)).headers.get('x-middleware-next'), '1');
  assert.equal((await at('/private/workouts/', 'mg_session=forged.token.goes.here')).status, 307);

  // A path that only looks like the login page is still locked.
  assert.equal((await at('/private/login.html/../workouts/')).status, 307);
  assert.equal((await at('/private/loginx')).status, 307);

  delete process.env.SESSION_SECRET;
  assert.equal((await at('/private/workouts/', good)).status, 307, 'no secret configured means nobody gets in');
});

test('seal: round trips, and rejects the wrong key or a changed byte', function () {
  const sealed = auth.seal(SECRET, { refresh_token: 'abc', n: 1 });
  assert.doesNotMatch(sealed, /abc/);
  assert.deepEqual(auth.unseal(SECRET, sealed), { refresh_token: 'abc', n: 1 });
  assert.equal(auth.unseal('different-secret-different-secret-xxxx', sealed), null);
  const p = sealed.split('.');
  p[3] = p[3].slice(0, -2) + (p[3].endsWith('AA') ? 'BB' : 'AA');
  assert.equal(auth.unseal(SECRET, p.join('.')), null);
  assert.equal(auth.unseal(SECRET, null), null);
  assert.equal(auth.unseal(SECRET, 'garbage'), null);
});

test('login limiter: locks an address after repeated failures, then lets go', async function () {
  const store = new FileStore();
  for (let i = 0; i < auth.LOGIN_MAX_PER_IP; i++) {
    assert.equal((await auth.loginAllowed(store, '1.1.1.1')).ok, true);
    await auth.recordLoginFailure(store, '1.1.1.1');
  }
  assert.equal((await auth.loginAllowed(store, '1.1.1.1')).ok, false);
  assert.equal((await auth.loginAllowed(store, '2.2.2.2')).ok, true, 'other addresses unaffected');
  await auth.clearLoginFailures(store, '1.1.1.1');
  assert.equal((await auth.loginAllowed(store, '1.1.1.1')).ok, true);
});

test('safeEqual: constant-time compare that rejects empties', function () {
  assert.equal(auth.safeEqual('abc', 'abc'), true);
  assert.equal(auth.safeEqual('abc', 'abd'), false);
  assert.equal(auth.safeEqual('', ''), false);
  assert.equal(auth.safeEqual(undefined, undefined), false);
});
