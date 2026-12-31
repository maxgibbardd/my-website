/*
 * auth.js: one owner, one password, a signed cookie.
 *
 * The password is never stored. PRIVATE_PASSWORD_HASH holds an scrypt hash made
 * by `npm run hash-password`, and a login compares against it in constant time.
 * A session is a stateless token: "v1.<expiry>.<nonce>.<hmac>", signed with
 * SESSION_SECRET. Changing SESSION_SECRET signs every device out at once.
 */

import crypto from 'node:crypto';

export const COOKIE = 'mg_session';
export const SESSION_DAYS = 30;

const SCRYPT = { N: 16384, r: 8, p: 1, len: 32 };

function b64u(buf) {
  return Buffer.from(buf).toString('base64url');
}

/* Password ----------------------------------------------------------------- */

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.len, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, b64u(salt), b64u(hash)].join('.');
}

export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.trim().split('.');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!(N >= 1024 && N <= 1 << 20) || !(r > 0 && r <= 32) || !(p > 0 && p <= 16)) return false;
  let salt;
  let want;
  try {
    salt = Buffer.from(parts[4], 'base64url');
    want = Buffer.from(parts[5], 'base64url');
  } catch (e) {
    return false;
  }
  if (!salt.length || !want.length) return false;
  let got;
  try {
    got = crypto.scryptSync(password, salt, want.length, { N: N, r: r, p: p, maxmem: 256 * N * r });
  } catch (e) {
    return false;
  }
  return crypto.timingSafeEqual(got, want);
}

/* Session ------------------------------------------------------------------ */

function sign(secret, text) {
  return b64u(crypto.createHmac('sha256', secret).update(text).digest());
}

export function issueSession(secret, now) {
  const exp = Math.floor((now || Date.now()) / 1000) + SESSION_DAYS * 86400;
  const body = 'v1.' + exp + '.' + b64u(crypto.randomBytes(9));
  return body + '.' + sign(secret, body);
}

export function verifySession(secret, token, now) {
  if (!secret || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const body = parts.slice(0, 3).join('.');
  const want = Buffer.from(sign(secret, body));
  const got = Buffer.from(parts[3]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return false;
  const exp = Number(parts[1]);
  return Number.isFinite(exp) && exp > Math.floor((now || Date.now()) / 1000);
}

export function sessionCookie(token, secure) {
  return [
    COOKIE + '=' + token,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + SESSION_DAYS * 86400,
    secure ? 'Secure' : ''
  ]
    .filter(Boolean)
    .join('; ');
}

export function clearCookie(secure) {
  return [COOKIE + '=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', secure ? 'Secure' : '']
    .filter(Boolean)
    .join('; ');
}

/* Secrets kept at rest ----------------------------------------------------- */

// Third-party tokens (Strava) are encrypted before they reach the database, so
// a leaked database alone does not hand over the accounts connected to it.

function sealKey(secret) {
  return crypto.createHash('sha256').update('mg-seal:' + secret).digest();
}

export function seal(secret, value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sealKey(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return ['s1', b64u(iv), b64u(cipher.getAuthTag()), b64u(body)].join('.');
}

export function unseal(secret, sealed) {
  if (typeof sealed !== 'string') return null;
  const parts = sealed.split('.');
  if (parts.length !== 4 || parts[0] !== 's1') return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', sealKey(secret), Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    const body = Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]);
    return JSON.parse(body.toString('utf8'));
  } catch (e) {
    return null;
  }
}

export function randomToken(bytes) {
  return b64u(crypto.randomBytes(bytes || 18));
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/* Rate limit --------------------------------------------------------------- */

export const LOGIN_WINDOW_S = 15 * 60;
export const LOGIN_MAX_PER_IP = 8;
export const LOGIN_MAX_TOTAL = 150;

/** Throws nothing; returns { ok } or { ok: false, retry } before the password is even checked. */
export async function loginAllowed(store, ip) {
  const [mine, all] = await store.mget(['auth:fail:' + ip, 'auth:fail:all']);
  if (Number(mine) >= LOGIN_MAX_PER_IP || Number(all) >= LOGIN_MAX_TOTAL) {
    return { ok: false, retry: LOGIN_WINDOW_S };
  }
  return { ok: true };
}

export async function recordLoginFailure(store, ip) {
  await store.incr('auth:fail:' + ip, LOGIN_WINDOW_S);
  await store.incr('auth:fail:all', LOGIN_WINDOW_S);
}

export async function clearLoginFailures(store, ip) {
  await store.del('auth:fail:' + ip);
}
