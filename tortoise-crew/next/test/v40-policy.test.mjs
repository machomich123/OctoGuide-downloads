import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {shouldPrepare,singleFlight} from '../src/v40-startup-policy.mjs';
import {mpqRanges} from '../src/v49-mpq-ranges.mjs'; import {warmMpq} from '../src/v49-mpq-prewarm.mjs';
test('ready and in-flight sessions preserved on ordinary refresh; force still invalidates',()=>{
  assert.equal(shouldPrepare({status:{verified:true}}),false);assert.equal(shouldPrepare({status:{status:'verifying'}}),false);assert.equal(shouldPrepare({force:true,status:{verified:true}}),true);assert.equal(shouldPrepare({force:true,running:true}),false);assert.equal(shouldPrepare({shuttingDown:true}),false);assert.equal(shouldPrepare(),true);
});
test('manifest requests coalesce but failures and completion release the lock',async()=>{
  let calls=0;const f=singleFlight(async()=>{calls++;await new Promise(r=>setTimeout(r,5));if(calls===1)throw Error('fail');return calls;});
  const a=f(),b=f();assert.equal(a,b);await assert.rejects(a,/fail/);await assert.rejects(b,/fail/);assert.equal(await f(),2);assert.equal(await f(),3);
});
function header(){const h=Buffer.alloc(32);h.writeUInt32LE(0x1a51504d);h.writeUInt32LE(32,4);h.writeUInt32LE(64,16);h.writeUInt32LE(128,20);h.writeUInt32LE(2,24);h.writeUInt32LE(2,28);return h;}
test('valid classic MPQ ranges, malformed and out-of-bounds tables rejected',()=>{
  assert.deepEqual(mpqRanges(header(),160),[{offset:64,length:32},{offset:128,length:32}]);assert.deepEqual(mpqRanges(header(),70),[]);assert.deepEqual(mpqRanges(Buffer.alloc(32),1000),[]);
});
test('warmer respects bounds, cancellation, stale trace, original bytes unchanged',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'crew-v40-'));try{const data=path.join(root,'Data');await fs.mkdir(data);const file=path.join(data,'patch-9.mpq');const content=Buffer.alloc(4096,23);header().copy(content);await fs.writeFile(file,content);const st=await fs.stat(file);const trace=[{file:'patch-9.mpq',size:st.size,mtimeMs:Math.trunc(st.mtimeMs),ranges:[[256,1024],[0,999999]]}];const a=await warmMpq(root,{budget:100,trace});assert.equal(a.bytes,100);assert.equal(a.traceFiles,1);const b=await warmMpq(root,{trace:[{...trace[0],size:5}]});assert.equal(b.stale,1);assert.equal(b.bytes,64);const c=new AbortController();c.abort();assert.equal((await warmMpq(root,{signal:c.signal})).bytes,0);assert.deepEqual(await fs.readFile(file),content);}finally{await fs.rm(root,{recursive:true,force:true});}
});
