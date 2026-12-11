import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAndSaveClient } from '../src/client-discovery.mjs';

test('client discovery uses verified legacy path first and preserves unrelated settings', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-client-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'next'), legacy = path.join(home, 'old');
  fs.mkdirSync(root); fs.mkdirSync(legacy);
  const client = path.join(home, 'my old game', 'WoW.exe');
  fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ username: 'AUGUST', wowPath: 'invalid', other: 42 }));
  fs.writeFileSync(path.join(legacy, 'settings.json'), JSON.stringify({ WowPath: client }));
  const verify = candidate => { if (candidate !== client) throw Error('wrong client'); };
  assert.equal(discoverAndSaveClient(root, legacy, { home, drives: [], verify }), client);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'settings.json'))), {username:'AUGUST',wowPath:client,other:42});
});
test('client discovery looks in nested Downloads and rejects unrelated WoW executables', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-client-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'next'), legacy = path.join(home, 'old');
  const client = path.join(home, 'Downloads', 'custom folder', 'Turtle', 'WoW.exe');
  fs.mkdirSync(path.dirname(client), {recursive:true});
  fs.writeFileSync(client, 'fixture');
  const verify = candidate => { if (candidate !== client) throw Error('wrong client'); };
  assert.equal(discoverAndSaveClient(root, legacy, { home, drives: [], verify }), client);
  assert.equal(discoverAndSaveClient(root, legacy, { home, drives: [], verify: () => {throw Error('bad hash');} }), '');
});
