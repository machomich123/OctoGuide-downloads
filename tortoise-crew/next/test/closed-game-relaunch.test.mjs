import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'../src');
const {canRetireClosedGame,retireClosedWow}=await import(pathToFileURL(path.join(root,'closed-game-relaunch.mjs')));
const run={pid:123,loaderPid:456,startedAt:Date.now(),exe:path.resolve('WoW.exe'),focused:true};
const relay={clients:new Set()};
test('only same previously focused owned game with zero local connections',()=>{
 assert.equal(canRetireClosedGame(run,relay,null,123),true);
 assert.equal(canRetireClosedGame({...run,focused:false},relay,null,123),false);
 assert.equal(canRetireClosedGame(run,relay,null,124),false);
 assert.equal(canRetireClosedGame(run,{clients:new Set([{}])},null,123),false);
 assert.equal(canRetireClosedGame(run,relay,{},123),false);
 assert.equal(canRetireClosedGame(null,relay,null,123),false);
 assert.equal(canRetireClosedGame(run,null,null,123),false);
});
test('unexpected platform, errors and unexpected outputs fail closed',async()=>{
 assert.equal(await retireClosedWow(run,{platform:'linux'}),'blocked');
 assert.equal(await retireClosedWow(run,{platform:'win32',invoke:async()=>{throw Error('failure')}}),'blocked');
 assert.equal(await retireClosedWow(run,{platform:'win32',invoke:async()=>({stdout:'unexpected'})}),'blocked');
 for(const s of ['gone','retired','window','identity','writing','blocked'])
  assert.equal(await retireClosedWow(run,{platform:'win32',invoke:async()=>({stdout:s})}),s);
});
test('real Windows helper ignores nonexistent process',{skip:process.platform!=='win32'},async()=>{
 assert.equal(await retireClosedWow({...run,pid:2147483647}),'gone');
});
test('real Windows helper refuses a live unrelated Node process',{skip:process.platform!=='win32'},async()=>{
 assert.equal(await retireClosedWow({pid:process.pid,loaderPid:1,startedAt:Date.now(),exe:process.execPath}),'identity');
});