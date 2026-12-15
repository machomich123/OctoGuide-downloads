import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

import {warmMpq as candidate,coalesceAdjacent} from '../src/v49-mpq-prewarm.mjs';
test('coalescing preserves requested coverage and ordering, never reads gaps',()=>{
  const ranges=[{offset:100,length:20},{offset:120,length:40},{offset:200,length:30},{offset:10,length:5}];
  assert.deepEqual(coalesceAdjacent(ranges),[{offset:100,length:60},{offset:200,length:30},{offset:10,length:5}]);
  assert.equal(ranges[0].length,20);
});
test('integrated module keeps exact budget and index completion, stale trace and cancel behavior',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'crew-round38-'));
  try{
    const data=path.join(root,'Data');await fs.mkdir(data);
    const trace=[];
    for(const file of ['a.mpq','b.mpq','c.mpq']){
      const b=Buffer.alloc(8192);b.writeUInt32LE(0x1a51504d);b.writeUInt32LE(32,4);
      b.writeUInt32LE(256,16);b.writeUInt32LE(512,20);b.writeUInt32LE(4,24);b.writeUInt32LE(4,28);
      const p=path.join(data,file);await fs.writeFile(p,b);const st=await fs.stat(p);
      trace.push({file,size:st.size,mtimeMs:Math.trunc(st.mtimeMs),readMs:10,ranges:[[1024,2048],[2048,4096],[4096,8192]]});
    }
    trace[2].mtimeMs--;
    for(const budget of [0,64,128,200,1000,8192,32768]){
      const a=await candidate(root,{trace,budget,timeoutMs:5000,concurrency:1}),b=await candidate(root,{trace,budget,timeoutMs:5000});
      for(const k of ['bytes','indexBytes','indexComplete'])assert.equal(b[k],a[k],k);
      assert.ok(b.bytes<=budget);
    }
    const c=new AbortController();c.abort();
    assert.equal((await candidate(root,{signal:c.signal,trace})).bytes,0);
    await assert.rejects(candidate(root,{concurrency:5}),/Invalid/);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
