'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { createClient } = require('redis');
const { createJournalHandler } = require('../api/journal');
const { journalStore } = require('../lib/journal-store');

const key = randomBytes(32).toString('base64url');
const origin = 'https://wangsenjie.github.io';
const env = {
  VERCEL_ENV: 'production', JOURNAL_REDIS_URL: 'test',
  JOURNAL_KEY_SHA256: createHash('sha256').update(key).digest('hex')
};

function api(handler) {
  return async (body, token, overrides) => {
    const req = {
      method: body ? 'POST' : 'GET', url: '/api/journal', body,
      headers: { origin, 'content-type': 'application/json', authorization: token ? 'Bearer ' + token : '' },
      ...overrides
    };
    const headers = {};
    let data;
    const res = {
      setHeader(name, value) { headers[name] = value; },
      end(text) { data = text ? JSON.parse(text) : null; }
    };
    await handler(req, res);
    return { status: res.statusCode, headers, data };
  };
}

test('journal rejects missing settings, preview production reuse, cross-origin writes and bad inputs', async () => {
  for (const settings of [{}, { ...env, VERCEL_ENV: 'preview' }, { ...env, JOURNAL_REDIS_URL: '', REDIS_URL: 'other' }]) {
    const read = api(createJournalHandler(settings));
    assert.equal((await read()).data.error, 'unconfigured');
  }
  const send = api(createJournalHandler(env, async () => { throw Error('private'); }));
  const preflight = await send(null, '', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['Access-Control-Allow-Origin'], origin);
  assert.match(preflight.headers['Access-Control-Allow-Headers'], /Authorization/);
  for (const site of [undefined, 'https://example.org', 'http://localhost:4000']) {
    assert.equal((await send({ action: 'login' }, '', { headers: { origin: site } })).status, 403);
  }
  assert.equal((await send({ action: 'publish' })).status, 401);
  assert.equal((await send('{')).status, 400);
  assert.equal((await send({ text: 'x'.repeat(25000) })).status, 413);
  for (const url of ['?kind=invalid', '?before=invalid']) {
    assert.equal((await send(null, '', { url })).status, 400);
  }
  assert.deepEqual((await send()).data, { error: 'unavailable' });
});

test('journal sessions are revocable and fail closed', async () => {
  const sessions = new Set();
  let attempts = 0;
  const send = api(createJournalHandler(env, async () => ({
    allowLogin: () => ++attempts <= 2,
    start: id => sessions.add(id), end: id => sessions.delete(id), active: id => sessions.has(id)
  })));
  assert.equal((await send({ action: 'login', key: 'a'.repeat(43) })).status, 401);
  const { data, headers } = await send({ action: 'login', key });
  assert.match(headers['Cache-Control'], /no-store/);
  assert.ok(!sessions.has(data.token));
  assert.equal((await send({ action: 'login', key })).status, 429);
  const invalid = { action: 'publish', text: ' ', kind: 'life', requestId: 'a'.repeat(32) };
  assert.equal((await send(invalid, data.token)).status, 400);
  assert.equal((await send({ ...invalid, text: 'a'.repeat(3001) }, data.token)).status, 400);
  assert.equal((await send({ action: 'logout' }, data.token)).status, 200);
  assert.equal((await send(invalid, data.token)).status, 401);
});

// Opt in only with a disposable, empty Redis instance on a Unix socket.
const socket = process.env.JOURNAL_TEST_SOCKET;
test('Redis journal paging, idempotency, reclassification, stale edits and deletion', { skip: !socket }, async t => {
  const client = createClient({ socket: { path: socket, reconnectStrategy: false } });
  await client.connect();
  t.after(() => client.destroy());
  const store = journalStore(client);
  assert.deepEqual(await store.page('all', '', 1), { items: [], next: null });
  const send = api(createJournalHandler(env, async () => store));
  const { data: { token } } = await send({ action: 'login', key });
  const batch = randomBytes(15).toString('hex');
  const publish = i => send({
    action: 'publish', kind: 'life', text: '  日常 ' + i + '  ', requestId: batch + i.toString(16).padStart(2, '0')
  }, token);
  for (let i = 0; i < 21; i++) assert.equal((await publish(i)).status, 201);
  const first = (await send()).data;
  const last = (await send(null, '', { url: '?before=' + first.next })).data;
  assert.equal(first.items.length, 20);
  assert.equal(last.items.length, 1);
  assert.equal(last.next, null);
  const all = [...first.items, ...last.items];
  assert.equal(new Set(all.map(item => item.id)).size, 21);
  const item = (await publish(1)).data.item;
  assert.deepEqual(item, all.find(row => row.text === '日常 1'));
  const edit = { ...item, action: 'edit', kind: 'thought', text: '新想法' };
  const results = await Promise.all([send(edit, token), send(edit, token)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await store.page('life', '', 30)).items.length, 20);
  assert.equal((await store.page('thought', '', 20)).items[0].text, '新想法');
  assert.equal((await send({ ...item, action: 'delete' }, token)).status, 409);
  for (const row of (await store.page('all', '', 30)).items) {
    assert.equal((await send({ ...row, action: 'delete' }, token)).status, 200);
  }
  assert.equal((await send(edit, token)).status, 404);
  assert.equal((await send()).data.items.length, 0);
});

test('remembered sessions use an HttpOnly cookie and remain revocable', async () => {
  const sessions = new Set();
  const send = api(createJournalHandler(env, async () => ({
    allowLogin: () => true, page: () => ({ items: [], next: null }),
    start: id => sessions.add(id), end: id => sessions.delete(id), active: id => sessions.has(id)
  })));
  const { headers } = await send({ action: 'login', key, remember: true });
  const setCookie = headers['Set-Cookie'];
  for (const attr of ['Secure', 'HttpOnly', 'Partitioned', 'SameSite=None', 'Max-Age=28800']) {
    assert.ok(setCookie.includes(attr));
  }
  const cookie = setCookie.split(';')[0];
  const saved = { headers: { origin, cookie, 'content-type': 'application/json' } };
  assert.equal((await send(null, '', saved)).data.author, true);
  assert.equal((await send(null, '', { headers: { cookie } })).data.author, false);
  assert.equal((await send({ action: 'logout' }, '', saved)).status, 200);
  assert.equal((await send(null, '', saved)).data.author, false);
  assert.equal((await send({ action: 'publish' }, '', saved)).status, 401);
});

test('image posts authenticate before upload, never store bytes and clean up replacements', async () => {
  let saved;
  let serial = 0;
  const files = new Set();
  const media = {
    async upload() {
      const url = 'https://example.public.blob.vercel-storage.com/journal/' + ++serial + '.jpg';
      files.add(url);
      return url;
    },
    async remove(urls) { urls.forEach(url => files.delete(url)); }
  };
  const store = {
    active: () => true, find: () => saved,
    write(action, item) {
      if (action === 'delete') return 'deleted';
      if (saved && action === 'publish') return saved;
      return saved = item;
    }
  };
  const send = api(createJournalHandler(env, async () => store, media));
  const token = randomBytes(32).toString('base64url');
  const image = { slot: 1, width: 60, height: 90, data: Buffer.from('ffd8ffe0' + '00'.repeat(22) + 'ffd9', 'hex').toString('base64') };
  const body = { action: 'publish', requestId: 'c'.repeat(32), text: '【图片1】 $x^2$', images: [image], kind: 'life', format: 'math' };
  assert.equal((await send(body)).status, 401);
  for (const invalid of [{ ...image, data: 'bad' }, { ...image, width: 8000 }, { ...image, url: 'https://example.org' }]) {
    assert.equal((await send({ ...body, images: [invalid] }, token)).status, 400);
  }
  assert.equal(serial, 0);
  const { data: { item } } = await send(body, token);
  assert.equal(item.format, 'math');
  assert.ok(files.has(item.images[0].url));
  assert.equal(item.images[0].data, undefined);
  await send(body, token);
  assert.equal(files.size, 1);
  const edit = { ...item, action: 'edit' };
  assert.equal((await send({ ...edit, images: [{ slot: 1, url: 'https://example.org' }] }, token)).status, 400);
  assert.equal((await send(edit, token)).status, 200);
  assert.equal((await send({ ...edit, version: 2, images: [image] }, token)).status, 200);
  assert.equal(files.size, 1);
  assert.ok(!files.has(item.images[0].url));
  assert.equal((await send({ ...saved, action: 'delete' }, token)).status, 200);
  assert.equal(files.size, 0);
});
