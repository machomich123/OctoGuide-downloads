import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizePresence, readPresenceCache, cachePresence } from '../src/presence-cache.mjs';

test('presence cache persists only known accounts and actual online flags', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-presence-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(readPresenceCache(root), null);
  const online = { MICHAEL: false, JAYKE: false, BERNARD: true, AUGUST: false };
  assert.deepEqual(normalizePresence({ BERNARD: {online:true}, AUGUST:{online:false}, OTHER:true }), online);
  const cached = cachePresence(root, online);
  assert.deepEqual(readPresenceCache(root), cached);
  fs.writeFileSync(path.join(root,'presence-cache.json'), 'bad json');
  assert.equal(readPresenceCache(root), null);
});
