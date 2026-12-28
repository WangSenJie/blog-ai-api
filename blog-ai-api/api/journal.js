'use strict';

const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { contentType, declaredContentLength, sendJson } = require('../lib/http');
const { connectJournal } = require('../lib/journal-store');
const { blobStorage, clientItem, prepareImages, removeImages, saveImages } = require('../lib/journal-images');

const entryId = /^\d{13}-[a-f0-9]{24}$/;
const tokenFormat = /^[a-zA-Z0-9_-]{43}$/;
const digest = text => createHash('sha256').update(text).digest('hex');
const kinds = ['life', 'thought'];
const isPublic = item => item.visibility === 'public' || item.visibility === undefined;
const maxBody = 24 * 1024;
const maxMediaBody = 4 * 1024 * 1024;
const cookieName = '__Host-dmh-journal';
function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=None; Partitioned; Max-Age=' + (token ? 28800 : 0));
}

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

function createJournalHandler(env = process.env, connect = connectJournal, media = blobStorage(env)) {
  const production = env.VERCEL_ENV === 'production';
  const origins = (env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || 'https://wangsenjie.github.io')
    .split(',').map(value => value.trim()).filter(Boolean);
  if (!env.VERCEL_ENV) origins.push('http://localhost:4000', 'http://127.0.0.1:4000');
  const url = (env.JOURNAL_REDIS_URL || '').trim();
  const keyHash = (env.JOURNAL_KEY_SHA256 || '').trim();
  const configured = url && /^[a-f0-9]{64}$/.test(keyHash) &&
    (!env.VERCEL_ENV || production || env.JOURNAL_ENVIRONMENT_SCOPE === env.VERCEL_ENV);

  return async function journal(req, res) {
    const send = (status, data) => sendJson(res, status, data);
    const fail = (status, error) => send(status, { error });
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin, Authorization, Cookie');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (origin && !origins.includes(origin)) return fail(403, 'origin');
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Max-Age', '3600');
      res.statusCode = 204;
      return res.end();
    }
    if (!configured) return fail(503, 'unconfigured');
    const sessionKey = token => digest(keyHash + ':' + token);
    const cookie = (req.headers.cookie || '').split(/;\s*/).find(pair => pair.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    const remembered = origin && cookie && tokenFormat.test(cookie) ? cookie : '';
    const token = req.headers.authorization
      ? /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization)?.[1] : remembered;
    try {
      if (req.method === 'GET') {
        const params = new URL(req.url, 'https://localhost').searchParams;
        if (params.has('image')) {
          const id = params.get('image');
          const slot = params.get('slot');
          if (!entryId.test(id) || !/^[1-6]$/.test(slot)) return fail(400, 'query');
          const store = await connect(url);
          const item = await store.find(id);
          if (!item || String(item.version) !== params.get('version') ||
              (!isPublic(item) && !(token && await store.active(sessionKey(token))))) return fail(404, 'missing');
          const image = item.images?.find(row => row.slot === Number(slot));
          if (!image) return fail(404, 'missing');
          const bytes = await media.read(image.url);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'image/jpeg');
          return res.end(bytes);
        }
        const kind = params.get('kind') || 'all';
        const cursor = params.get('before') || '';
        const view = params.get('view') || 'public';
        if (!['public', 'timeline', 'private', 'author'].includes(view) ||
            (kind !== 'all' && !kinds.includes(kind)) || (cursor && !entryId.test(cursor))) return fail(400, 'query');
        const store = await connect(url);
        const sessionMs = token && await store.active(sessionKey(token));
        const author = Boolean(sessionMs);
        if (!author && (view === 'private' || view === 'author' || req.headers.authorization)) return fail(401, 'expired');
        // Older clients persist the public feed, even with a valid login cookie.
        const scope = !author || view === 'public' ? 'public' : view === 'private' ? 'private' : 'author';
        const page = await store.page(kind, cursor, 20, scope);
        const items = page.items.filter(item => scope === 'author' ||
          (scope === 'private' ? item.visibility === 'private' : isPublic(item)));
        return send(200, { items: items.map(clientItem), next: page.next, author,
          ...(author && Number.isInteger(sessionMs) ? { sessionMs } : {}) });
      }
      if (req.method !== 'POST') return fail(405, 'method');
      if (!origin) return fail(403, 'origin');
      if (contentType(req) !== 'application/json') return fail(415, 'type');
      if (declaredContentLength(req) > maxMediaBody) return fail(413, 'size');
      let body;
      try {
        const data = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
        if (Buffer.byteLength(data) > maxMediaBody) return fail(413, 'size');
        body = JSON.parse(data);
        if (!body?.images && Buffer.byteLength(data) > maxBody) return fail(413, 'size');
      } catch {
        return fail(400, 'body');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'body');
      const { id, version, kind, requestId } = body;
      // Distinct verbs ensure an older API can never publish a private draft.
      const scoped = body.action === 'create' || body.action === 'update';
      const action = scoped ? (body.action === 'create' ? 'publish' : 'edit') : body.action;
      if (action === 'login') {
        const store = await connect(url);
        const peer = req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
        if (!await store.allowLogin(digest(peer))) return fail(429, 'slow_down');
        if (typeof body.key !== 'string' || !tokenFormat.test(body.key) ||
          !timingSafeEqual(Buffer.from(digest(body.key), 'hex'), Buffer.from(keyHash, 'hex'))) return fail(401, 'bad_key');
        const token = randomBytes(32).toString('base64url');
        await store.start(sessionKey(token));
        if (body.remember === true) setSessionCookie(res, token);
        else if (remembered) setSessionCookie(res, '');
        return send(200, { token });
      }
      if (!token) return fail(401, 'expired');
      const store = await connect(url);
      const session = sessionKey(token);
      if (action === 'logout') {
        await store.end(session);
        setSessionCookie(res, '');
        return send(200, { ok: true });
      }
      if (!await store.active(session)) return fail(401, 'expired');
      if (!['publish', 'edit', 'delete'].includes(action)) return fail(400, 'action');
      if ((scoped || body.visibility !== undefined) && !['private', 'public'].includes(body.visibility)) return fail(400, 'visibility');
      const creating = action === 'publish';
      if (creating) {
        if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) return fail(400, 'request');
      } else if (typeof id !== 'string' || !entryId.test(id) || !Number.isSafeInteger(version) || version < 1) {
        return fail(400, 'entry');
      }
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (action !== 'delete' && (!kinds.includes(kind) || !text || text.length > 3000)) return fail(400, 'content');
      const previous = creating ? null : await store.find(id);
      if (!creating && !previous) return fail(404, 'missing');
      if (previous && previous.version !== version) return fail(409, 'conflict');
      const visibility = body.visibility ?? previous?.visibility ?? 'public';
      const priorImages = previous ? clientItem(previous).images || [] : [];
      const prepared = action === 'delete' ? [] : prepareImages(text, body.images ?? priorImages, priorImages);
      if (!prepared) return fail(400, 'image');
      const saved = await saveImages(media, prepared, previous);
      if (!saved) return fail(503, 'upload');
      const now = Date.now();
      const item = {
        id: creating ? now + '-' + randomBytes(12).toString('hex') : id,
        createdAt: creating ? now : Number(id.split('-')[0]),
        updatedAt: now,
        version: creating ? 1 : version + 1,
        ...(saved.images.length ? { images: saved.images } : {}),
        ...(body.format === 'math' ? { format: 'math' } : {}),
        visibility,
        kind,
        text
      };
      const result = await store.write(action, item, creating ? requestId : id);
      // On duplicate publishes Redis returns the original item. Drop only the
      // newly uploaded copies. A network timeout has an unknown commit outcome.
      if (result === 'missing' || result === 'conflict' || (creating && result.id !== item.id)) {
        await removeImages(media, saved.uploaded);
        if (result === 'missing') return fail(404, result);
        if (result === 'conflict') return fail(409, result);
      } else if (priorImages.length) {
        const kept = new Set(saved.images.map(row => row.url));
        await removeImages(media, previous.images.map(row => row.url).filter(url => !kept.has(url)));
      }
      return send(creating ? 201 : 200, result === 'deleted' ? { ok: true } : { item: clientItem(result) });
    } catch (error) {
      if (production) console.error('journal.unavailable', failureType(error));
      return fail(503, 'unavailable');
    }
  };
}

module.exports = createJournalHandler();
module.exports.createJournalHandler = createJournalHandler;
