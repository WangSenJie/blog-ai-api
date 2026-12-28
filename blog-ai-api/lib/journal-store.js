'use strict';

const { createClient } = require('redis');

// All journal keys share a Redis Cluster slot. Only sessions and request IDs expire.
// Members sort by timestamp + random suffix, so paging is stable across new posts.
const prefix = 'journal:{v1}:';
const entries = prefix + 'entries';
const feeds = ['all', 'life', 'thought'].map(kind => prefix + kind);
// Keep private text and IDs out of the original hashes and feeds, including
// for legacy deployments which understand only the public keys.
const privatePrefix = prefix + 'private:';
const privateEntries = privatePrefix + 'entries';
const privateFeeds = ['all', 'life', 'thought'].map(kind => privatePrefix + kind);
const readPage = `
local rows = {}
for i = 1, #KEYS, 2 do
  local ids = redis.call('ZREVRANGEBYLEX', KEYS[i+1], ARGV[1], '-', 'LIMIT', 0, ARGV[2])
  if #ids > 0 then
    local data = redis.call('HMGET', KEYS[i], unpack(ids))
    for _, row in ipairs(data) do
      if row then table.insert(rows, row) end
    end
  end
end
return rows
`;

// Check the revision and update the entry and both indexes in one operation.
const writeEntry = `
local action, id, version, encoded, kind, visibility = unpack(ARGV)
local function find(key)
  return redis.call('HGET', KEYS[1], key) or redis.call('HGET', KEYS[5], key)
end
local old = find(id)
if action == 'publish' then
  local prior = redis.call('GET', KEYS[9])
  if prior then return find(prior) or 'missing' end
  if old then return 'conflict' end
else
  if not old then return 'missing' end
  local previous = cjson.decode(old)
  if previous.version ~= tonumber(version) then return 'conflict' end
  local base = previous.visibility == 'private' and 5 or 1
  for i = base+1, base+3 do redis.call('ZREM', KEYS[i], id) end
  redis.call('HDEL', KEYS[base], id)
end
if action == 'delete' then return 'deleted' end
local base = visibility == 'private' and 5 or 1
redis.call('HSET', KEYS[base], id, encoded)
redis.call('ZADD', KEYS[base+1], 0, id)
redis.call('ZADD', kind == 'life' and KEYS[base+2] or KEYS[base+3], 0, id)
if action == 'publish' then redis.call('SET', KEYS[9], id, 'EX', 86400) end
return encoded
`;

function journalStore(client) {
  return {
    async find(id) {
      const row = await client.eval("return redis.call('HGET', KEYS[1], ARGV[1]) or redis.call('HGET', KEYS[2], ARGV[1])", {
        keys: [entries, privateEntries], arguments: [id]
      });
      return row && JSON.parse(row);
    },
    async page(kind, cursor, limit, scope = 'public') {
      const keys = scope === 'private' ? [] : [entries, prefix + kind];
      if (scope === 'private' || scope === 'author') keys.push(privateEntries, privatePrefix + kind);
      const rows = await client.eval(readPage, {
        keys,
        arguments: [cursor ? '(' + cursor : '+', String(limit + 1)]
      });
      const result = rows.map(row => JSON.parse(row)).sort((a, b) => a.id > b.id ? -1 : a.id < b.id ? 1 : 0);
      const items = result.slice(0, limit);
      return { items, next: result.length > limit ? items[items.length - 1].id : null };
    },
    async write(action, item, requestId) {
      const result = await client.eval(writeEntry, {
        keys: [entries, ...feeds, privateEntries, ...privateFeeds, prefix + 'request:' + requestId],
        arguments: [action, item.id, String(item.version - 1), JSON.stringify(item), item.kind || '', item.visibility || 'public']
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
    active: async id => Math.max(0, await client.pTTL(prefix + 'session:' + id)),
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
