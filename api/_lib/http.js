/*
 * http.js — reading a request and writing a response with nothing but Node's
 * own objects, so the same handler runs on Vercel and under scripts/dev.mjs.
 */

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}

const MAX_BODY = 2 * 1024 * 1024;

/** JSON body, whether the platform already parsed it or left the stream untouched. */
export async function readJSON(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return parse(req.body.toString('utf8'));
    if (typeof req.body === 'string') return parse(req.body);
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'That request is too large.');
    chunks.push(chunk);
  }
  return parse(Buffer.concat(chunks).toString('utf8'));
}

function parse(text) {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

export function send(res, status, body, headers) {
  res.statusCode = status;
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  for (const [k, v] of Object.entries(headers || {})) res.setHeader(k, v);
  if (body === undefined || body === null) return res.end();
  if (typeof body === 'string') {
    if (!res.getHeader('content-type')) res.setHeader('content-type', 'text/plain; charset=utf-8');
    return res.end(body);
  }
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export function redirect(res, location) {
  send(res, 302, '', { location: location });
}

export function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers['x-real-ip'] || '') || (req.socket && req.socket.remoteAddress) || 'unknown';
}

/** The public origin of this deployment, as the browser sees it. */
export function originOf(req, env) {
  if (env.PUBLIC_ORIGIN) return env.PUBLIC_ORIGIN.replace(/\/+$/, '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0] || (/^(localhost|127\.)/.test(host) ? 'http' : 'https');
  return proto + '://' + host;
}

export function isSecure(req, env) {
  return originOf(req, env).startsWith('https://');
}

/**
 * A browser attaches Origin to every cross-site write. If it is there and it is
 * not us, the request did not come from this site's own pages.
 */
export function sameOrigin(req, env) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(originOf(req, env)).host;
  } catch (e) {
    return false;
  }
}
