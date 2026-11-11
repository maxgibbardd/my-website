/*
 * middleware.js — the door on /private.
 *
 * Runs on Vercel's edge before any file under /private is served. Without a
 * valid session cookie the visitor is sent to the login page and never receives
 * the apps themselves. The data has its own lock as well: every /api route
 * checks the same cookie, so this is the outer door, not the only one.
 *
 * Edge code cannot use node:crypto, hence Web Crypto here. The token format is
 * the one issued in api/_lib/auth.js: "v1.<expiry>.<nonce>.<hmac-sha256>".
 */

export const config = {
  matcher: ['/private', '/private/:path*']
};

const COOKIE = 'mg_session';

// The login page and what it needs to render. Nothing here is personal.
const OPEN = [/^\/private\/login(\.html)?$/, /^\/private\/assets\//];

function cookieValue(header, name) {
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return '';
}

function base64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validSession(secret, token) {
  if (!secret || !token) return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= Date.now() / 1000) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(parts.slice(0, 3).join('.')));
  return sameText(base64url(mac), parts[3]);
}

function carryOn() {
  // What Vercel's own next() helper returns: let the request through untouched.
  return new Response(null, { headers: { 'x-middleware-next': '1' } });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (OPEN.some((re) => re.test(url.pathname))) return carryOn();

  const token = cookieValue(request.headers.get('cookie'), COOKIE);
  if (await validSession(process.env.SESSION_SECRET, token)) return carryOn();

  const login = new URL('/private/login.html', url);
  login.searchParams.set('next', url.pathname + url.search);
  return new Response(null, {
    status: 307,
    headers: { location: login.toString(), 'cache-control': 'no-store' }
  });
}
