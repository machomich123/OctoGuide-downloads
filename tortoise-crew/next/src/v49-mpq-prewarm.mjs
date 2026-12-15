// Candidate for read-only OS cache warming. Preserve archive order, index
// priority, source identity checks and byte budget. Never launch the game.
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { mpqRanges } from './v49-mpq-ranges.mjs';

const same=(a,b)=>a.ino===b.ino&&a.dev===b.dev&&a.size===b.size&&a.mtimeMs===b.mtimeMs;
async function orderedMap(rows, concurrency, fn) {
  const out=new Array(rows.length);
  let next=0;
  await Promise.all(Array.from({length:Math.min(concurrency,rows.length)},async()=>{
    while(next<rows.length){const i=next++;out[i]=await fn(rows[i]);}
  }));
  return out;
}

export async function warmMpq(game,{budget=32*1024*1024,timeoutMs=900,signal,trace=[],concurrency=4}={}){
  if(!Number.isSafeInteger(budget)||budget<0||!Number.isFinite(timeoutMs)||timeoutMs<0||
    !Number.isInteger(concurrency)||concurrency<1||concurrency>4)throw Error('Invalid warm budget or concurrency');
  const started=performance.now(),data=path.join(game,'Data');
  const stop=()=>signal?.aborted||performance.now()-started>=timeoutMs;
  let reserved=0,bytes=0,indexBytes=0,reads=0,archives=0,indexComplete=0,traceFiles=0,stale=0;
  const result=()=>({bytes,indexBytes,archives,indexComplete,traceFiles,stale,reads,elapsedMs:Math.round(performance.now()-started),cancelled:!!signal?.aborted});
  if(!budget||stop())return result();
  const entries=(await fs.readdir(data,{withFileTypes:true})).filter(e=>e.isFile()&&/^[a-z0-9-]+\.mpq$/i.test(e.name));
  const byName=new Map(trace.map(r=>[r.file.toLowerCase(),r]));
  entries.sort((a,b)=>(byName.get(b.name.toLowerCase())?.readMs||0)-(byName.get(a.name.toLowerCase())?.readMs||0)||a.name.localeCompare(b.name));
  async function withFile(name,expected,fn){
    if(stop())return;
    let f;
    try{
      const file=path.join(data,name),before=await fs.lstat(file);
      if(!before.isFile()||before.isSymbolicLink()||(expected&&!same(expected,before)))return;
      f=await fs.open(file,'r');
      const st=await f.stat();
      if(!same(st,before)||stop())return;
      return await fn(f,st);
    }catch{}finally{await f?.close().catch(()=>{});}
  }
  const headers=(await orderedMap(entries,concurrency,e=>withFile(e.name,null,async(f,st)=>{
    const head=Buffer.alloc(44),h=await f.read(head,0,44,0);
    const ranges=mpqRanges(head.subarray(0,h.bytesRead),st.size);
    return ranges.length?{name:e.name,st,ranges,row:byName.get(e.name.toLowerCase())}:null;
  }))).filter(Boolean);
  function reserve(ranges){
    const planned=[];
    for(const {offset,length} of ranges){
      if(reserved>=budget)break;
      const n=Math.min(length,budget-reserved);
      if(n>0){planned.push({offset,length:n});reserved+=n;}
    }
    return planned;
  }
  async function readRanges(f,ranges){
    const buffer=Buffer.allocUnsafe(1024*1024);
    let done=0;
    for(const {offset,length} of coalesceAdjacent(ranges)){
      let at=0;
      while(at<length&&!stop()){
        const n=Math.min(buffer.length,length-at);
        const r=await f.read(buffer,0,n,offset+at);
        if(!r.bytesRead)break;
        at+=r.bytesRead;done+=r.bytesRead;reads++;
      }
    }
    return done;
  }
  // Allocate the shared budget in original priority order before workers run.
  // Failed or cancelled jobs never hand unused bytes to lower-priority reads.
  const indexes=[];
  for(const h of headers){
    if(reserved>=budget||stop())break;
    const ranges=reserve(h.ranges);
    indexes.push({...h,planned:ranges});
  }
  const checked=(await orderedMap(indexes,concurrency,h=>withFile(h.name,h.st,async(f)=>{
    archives++;
    const n=await readRanges(f,h.planned);
    bytes+=n;indexBytes+=n;
    if(n===h.ranges.reduce((s,r)=>s+r.length,0))indexComplete++;
    if(!h.row)return;
    if(h.row.size!==h.st.size||h.row.mtimeMs!==Math.trunc(h.st.mtimeMs)){stale++;return;}
    return h;
  }))).filter(Boolean);
  const traceJobs=[];
  for(const h of checked){
    if(reserved>=budget||stop())break;
    const ranges=(h.row.ranges||[]).filter(([a,b])=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b>a&&b<=h.st.size).map(([a,b])=>({offset:a,length:b-a}));
    traceJobs.push({...h,planned:reserve(ranges)});
  }
  await orderedMap(traceJobs,concurrency,h=>withFile(h.name,h.st,async(f)=>{
    traceFiles++;
    const n=await readRanges(f,h.planned);
    bytes+=n;
  }));
  if(bytes>budget)throw Error('Warm budget exceeded');
  return result();
}

export function coalesceAdjacent(ranges){
  const out=[];
  for(const r of ranges){
    const last=out.at(-1);
    if(last && last.offset+last.length===r.offset && last.length+r.length<=16*1024*1024) last.length+=r.length;
    else out.push({...r});
  }
  return out;
}
