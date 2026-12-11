import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { avatars, setAvatar } from '../src/avatars.mjs';
import { parseForeverProgress } from '../src/forever-progress.mjs';

test('avatar is persistent per account and only accepts existing portraits', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-avatar-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(avatars(root).MICHAEL, 10);
  setAvatar(root, 'MICHAEL', 15);
  assert.equal(avatars(root).MICHAEL, 15);
  assert.equal(avatars(root).BERNARD, 3);
  for (const index of [-1, 16, '2', 1.5, null]) assert.throws(() => setAvatar(root, 'MICHAEL', index));
  assert.throws(() => setAvatar(root, 'UNKNOWN', 1));
  assert.equal(avatars(root).MICHAEL, 15);
});
test('progress has no invented percentage, speed or ETA before downloader reports counters', () => {
  assert.deepEqual(parseForeverProgress('Starting...'), {percent:null,mb:null,speed:null,etaSeconds:null,phase:'Preparing client',estimated:true});
});
test('download progress uses known file totals, observed network speed and recent completed files', () => {
  const progress = parseForeverProgress([
    'install manifest: 10 of 20 loose files match Windows',
    'download manifest: 90 of 100 stored files match Windows (plus the build own files)',
    'data: 80 to fetch in 40 requests, 20 already stored',
    '... 20 MB downloaded (2.0 MB/s), 10 loose files, 20 data files',
    '... 60 MB downloaded (4.0 MB/s), 10 loose files, 40 data files',
  ].join('\n'));
  assert.equal(progress.speed,4);
  assert.equal(progress.mb,60);
  assert.equal(progress.phase,'Downloading');
  assert.ok(Math.abs(progress.percent - 70/110*100)<0.001);
  assert.equal(progress.etaSeconds,20);
});
test('verification counts reused files and never shows 100% before completion', () => {
  const progress = parseForeverProgress('install manifest: 1 of 1 loose files\ndownload manifest: 100 of 100 stored files\n... 0 MB downloaded (0.0 MB/s), 0 loose files, 0 data files\nVerified local files: 102 reused without downloading');
  assert.equal(progress.percent,99.9);
  assert.equal(progress.speed,0);
  assert.equal(progress.etaSeconds,null);
});
