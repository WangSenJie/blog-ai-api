'use strict';

const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { contentType, declaredContentLength, sendJson } = require('../lib/http');
const { connectJournal } = require('../lib/journal-store');

const entryId = /^\d{13}-[a-f0-9]{24}$/;
const tokenFormat = /^[a-zA-Z0-9_-]{43}$/;
const digest = text => createHash('sha256').update(text).digest('hex');
const kinds = ['life', 'thought'];
const maxBody = 24 * 1024;

// Only fixed categories reach runtime logs. Provider errors may contain credentials.
function failureType(error) {
  const code = error?.code;
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ERR_INVALID_URL'].includes(code)) return code;
  const message = String(error?.message || '');
  if (/wrongpass|noauth|auth failed/i.test(message)) return 'authentication';
  if (/noperm|denied/i.test(message)) return 'permission';
  if (/script|command|syntax/i.test(message)) return 'command';
  if (/timeout/i.test(message)) return 'timeout';
  if (/socket|connection/i.test(message)) return 'connection';
  if (/certificate|ssl|tls/i.test(message)) return 'tls';
  if (/quota|limit|out of memory/i.test(message)) return 'capacity';
  return error instanceof TypeError ? 'type' : 'unknown';
}

function createJournalHandler(env = process.env, connect = connectJournal) {
  const production = env.VERCEL_ENV === 'production';
  const origins = (env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || 'https://wangsenjie.github.io')
    .split(',').map(value => value.trim()).filter(Boolean);
  if (!env.VERCEL_ENV) origins.push('http://localhost:4000', 'http://127.0.0.1:4000');
  const url = (env.JOURNAL_REDIS_URL || (production && env.REDIS_URL) || '').trim();
  const keyHash = (env.JOURNAL_KEY_SHA256 || '').trim();
  const configured = url && /^[a-f0-9]{64}$/.test(keyHash) &&
    (!env.VERCEL_ENV || production || env.JOURNAL_ENVIRONMENT_SCOPE === env.VERCEL_ENV);

  return async function journal(req, res) {
    const send = (status, data) => sendJson(res, status, data);
    const fail = (status, error) => send(status, { error });
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (origin && !origins.includes(origin)) return fail(403, 'origin');
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
    if (!configured) return fail(503, 'unconfigured');
    try {
      if (req.method === 'GET') {
        const params = new URL(req.url, 'https://localhost').searchParams;
        const kind = params.get('kind') || 'all';
        const cursor = params.get('before') || '';
        if ((kind !== 'all' && !kinds.includes(kind)) || (cursor && !entryId.test(cursor))) return fail(400, 'query');
        const store = await connect(url);
        return send(200, await store.page(kind, cursor, 20));
      }
      if (req.method !== 'POST') return fail(405, 'method');
      if (!origin) return fail(403, 'origin');
      if (contentType(req) !== 'application/json') return fail(415, 'type');
      if (declaredContentLength(req) > maxBody) return fail(413, 'size');
      let body;
      try {
        const data = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
        if (Buffer.byteLength(data) > maxBody) return fail(413, 'size');
        body = JSON.parse(data);
      } catch {
        return fail(400, 'body');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'body');
      const { action, id, version, kind, requestId } = body;
      const sessionKey = token => digest(keyHash + ':' + token);
      if (action === 'login') {
        const store = await connect(url);
        const peer = req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
        if (!await store.allowLogin(digest(peer))) return fail(429, 'slow_down');
        if (typeof body.key !== 'string' || !tokenFormat.test(body.key) ||
          !timingSafeEqual(Buffer.from(digest(body.key), 'hex'), Buffer.from(keyHash, 'hex'))) return fail(401, 'bad_key');
        const token = randomBytes(32).toString('base64url');
        await store.start(sessionKey(token));
        return send(200, { token });
      }
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
      if (!token) return fail(401, 'expired');
      const store = await connect(url);
      const session = sessionKey(token);
      if (action === 'logout') {
        await store.end(session);
        return send(200, { ok: true });
      }
      if (!await store.active(session)) return fail(401, 'expired');
      if (!['publish', 'edit', 'delete'].includes(action)) return fail(400, 'action');
      const creating = action === 'publish';
      if (creating) {
        if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) return fail(400, 'request');
      } else if (typeof id !== 'string' || !entryId.test(id) || !Number.isSafeInteger(version) || version < 1) {
        return fail(400, 'entry');
      }
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (action !== 'delete' && (!kinds.includes(kind) || !text || text.length > 3000)) return fail(400, 'content');
      const now = Date.now();
      const item = {
        id: creating ? now + '-' + randomBytes(12).toString('hex') : id,
        createdAt: creating ? now : Number(id.split('-')[0]),
        updatedAt: now,
        version: creating ? 1 : version + 1,
        kind,
        text
      };
      const result = await store.write(action, item, creating ? requestId : id);
      if (result === 'missing') return fail(404, result);
      if (result === 'conflict') return fail(409, result);
      return send(creating ? 201 : 200, result === 'deleted' ? { ok: true } : { item: result });
    } catch (error) {
      if (production) console.error('journal.unavailable', failureType(error));
      return fail(503, 'unavailable');
    }
  };
}

module.exports = createJournalHandler();
module.exports.createJournalHandler = createJournalHandler;
