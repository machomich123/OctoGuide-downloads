import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopApp } from '../src/desktop-window.mjs';

const url = 'http://127.0.0.1:34567/?key='+'a'.repeat(64);
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'crew-browser-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const calls=[];
  const spawnProcess=(exe,args)=>{
    calls.push({exe,args});
    const child=new EventEmitter();child.unref=()=>{};
    queueMicrotask(()=>child.emit('spawn'));
    return child;
  };
  return {root,calls,spawnProcess};
}
test('no standard browser: use registered custom location in app mode',async t=>{
  const f=fixture(t);
  const exe=path.join(f.root,'chrome.exe');
  const result=await openDesktopApp(url,f.root,{},{
    exists:()=>false,findRegistered:()=>[{name:'Google Chrome',exe}],spawnProcess:f.spawnProcess});
  assert.equal(result,'Google Chrome');
  assert.equal(f.calls[0].exe,exe);
  assert.equal(f.calls[0].args[0],'--app='+url);
});
test('no Chromium browser: default Windows browser opens only validated local URL',async t=>{
  const f=fixture(t),options={exists:()=>false,findRegistered:()=>[],spawnProcess:f.spawnProcess};
  assert.match(await openDesktopApp(url,f.root,{},options),/recovery tab/);
  assert.match(f.calls[0].exe,/explorer\.exe$/i);
  assert.deepEqual(f.calls[0].args,[url]);
  await assert.rejects(openDesktopApp('https://example.com',f.root,{},options),/unexpected/);
  assert.equal(f.calls.length,1);
});
