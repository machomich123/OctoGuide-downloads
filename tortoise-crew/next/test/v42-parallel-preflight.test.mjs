import {test} from 'node:test';import assert from 'node:assert/strict';import {prepareInParallel} from '../src/v42-parallel-preflight.mjs';
test('both independent operations start before either resolves',async()=>{
 let releaseA,releaseF;const a=new Promise(r=>releaseA=r),f=new Promise(r=>releaseF=r),calls=[];const key=Buffer.alloc(40,1);
 const p=prepareInParallel(()=>{calls.push('a');return a;},()=>{calls.push('f');return f;});await Promise.resolve();assert.deepEqual(calls,['a','f']);releaseA({key});releaseF('digest');assert.deepEqual(await p,{auth:{key},fingerprint:'digest'});assert.equal(key[0],1);
});
test('fingerprint rejection or cancellation wipes successful auth key',async()=>{
 for(const cancelled of [false,true]){const key=Buffer.alloc(40,1);await assert.rejects(prepareInParallel(async()=>({key}),async()=>{if(!cancelled)throw Error('fingerprint failed');return 'hash';},()=>cancelled));assert.deepEqual(key,Buffer.alloc(40));}
});
test('failed authentication never produces a ticket and both rejections are handled',async()=>{await assert.rejects(prepareInParallel(()=>{throw Error('auth');},()=>{throw Error('fingerprint');}),/auth/);});
