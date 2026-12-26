'use strict';

const { createClient } = require('redis');

// All journal keys share a Redis Cluster slot. Only sessions and request IDs expire.
// Members sort by timestamp + random suffix, so paging is stable across new posts.
const prefix = 'journal:{v1}:';
const entries = prefix + 'entries';
const feeds = ['all', 'life', 'thought'].map(kind => prefix + kind);
const readPage = `
local ids = redis.call('ZREVRANGEBYLEX', KEYS[2], ARGV[1], '-', 'LIMIT', 0, ARGV[2])
if #ids == 0 then return {} end
return redis.call('HMGET', KEYS[1], unpack(ids))
`;

// Check the revision and update the entry and both indexes in one operation.
const writeEntry = `
local action, id, version, encoded, kind = unpack(ARGV)
local old = redis.call('HGET', KEYS[1], id)
if action == 'publish' then
  local prior = redis.call('GET', KEYS[5])
  if prior then return redis.call('HGET', KEYS[1], prior) or 'missing' end
  if old then return 'conflict' end
else
  if not old then return 'missing' end
  if cjson.decode(old).version ~= tonumber(version) then return 'conflict' end
  redis.call('ZREM', KEYS[3], id)
  redis.call('ZREM', KEYS[4], id)
end
if action == 'delete' then
  redis.call('ZREM', KEYS[2], id)
  redis.call('HDEL', KEYS[1], id)
  return 'deleted'
end
redis.call('HSET', KEYS[1], id, encoded)
redis.call('ZADD', KEYS[2], 0, id)
redis.call('ZADD', kind == 'life' and KEYS[3] or KEYS[4], 0, id)
if action == 'publish' then redis.call('SET', KEYS[5], id, 'EX', 86400) end
return encoded
`;

function journalStore(client) {
  return {
    async find(id) {
      const row = await client.hGet(entries, id);
      return row && JSON.parse(row);
    },
    async page(kind, cursor, limit) {
      const result = await client.eval(readPage, {
        keys: [entries, prefix + kind],
        arguments: [cursor ? '(' + cursor : '+', String(limit + 1)]
      });
      const items = result.slice(0, limit).map(row => JSON.parse(row));
      return { items, next: result.length > limit ? items[items.length - 1].id : null };
    },
    async write(action, item, requestId) {
      const result = await client.eval(writeEntry, {
        keys: [entries, ...feeds, prefix + 'request:' + requestId],
        arguments: [action, item.id, String(item.version - 1), JSON.stringify(item), item.kind || '']
      });
      return result.startsWith('{') ? JSON.parse(result) : result;
    },
    async allowLogin(peer) {
      const count = await client.eval(`
        local n = redis.call('INCR', KEYS[1])
        if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
        return n`, { keys: [prefix + 'attempts:' + peer], arguments: [] });
      return count <= 10;
    },
    start: id => client.set(prefix + 'session:' + id, '1', { EX: 8 * 3600 }),
    active: id => client.exists(prefix + 'session:' + id),
    end: id => client.del(prefix + 'session:' + id)
  };
}

let client;
let connecting;
async function connectJournal(url) {
  if (!client) {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: { connectTimeout: 3500, reconnectStrategy: false }
    });
    // Command errors are handled by the API. Never log connection strings.
    client.on('error', () => {});
  }
  if (!client.isReady) {
    if (!connecting) connecting = client.connect().finally(() => { connecting = null; });
    await connecting;
  }
  return journalStore(client);
}

module.exports = { connectJournal, journalStore };
