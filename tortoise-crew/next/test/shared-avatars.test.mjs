import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import store from '../installer/shared-avatars.cjs';
import { cacheSharedAvatars, avatars } from '../src/avatars.mjs';
test('shared avatar choice persists and is identical across two client caches',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'crew-avatars-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'server.json');
  const first=store.createAvatarStore(file);
  first.set('MICHAEL',2); first.set('BERNARD',15);
  const fresh=store.createAvatarStore(file).read();
  for(const client of ['a','b']) {
    const dir=path.join(root,client);
    cacheSharedAvatars(dir,fresh);
    assert.deepEqual(avatars(dir),fresh);
  }
  assert.throws(()=>first.set('OTHER',1));
  assert.throws(()=>first.set('BERNARD',16));
  assert.throws(()=>cacheSharedAvatars(root,{MICHAEL:2}));
});
