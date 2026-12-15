import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Same ordered hash input as the existing addonFingerprint. Only stat and
// metadata reads run concurrently, in bounded batches; no persistent cache.
export async function addonFingerprintAsync(game, account, batchSize=16) {
  if (!Number.isInteger(batchSize)||batchSize<1||batchSize>64) throw Error('Invalid batch size');
  const hash=crypto.createHash('sha256');
  const base=path.join(game,'Interface','AddOns');
  const files=[];let entries=0;
  function walk(folder){
    if(!fs.existsSync(folder))return;
    for(const entry of fs.readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      if(++entries>100000)throw Error('Addon fingerprint limit.');
      const file=path.join(folder,entry.name);
      if(entry.isSymbolicLink())throw Error('Linked addon files cannot be prefetched.');
      if(entry.isDirectory()){if(entry.name!=='.git')walk(file);}
      else if(entry.isFile())files.push({file,contentMetadata:/\.(toc|pub)$/i.test(entry.name)});
    }
  }
  walk(base);
  for(let i=0;i<files.length;i+=batchSize){
    const rows=await Promise.all(files.slice(i,i+batchSize).map(async ({file,contentMetadata})=>{
      const stat=await fsp.stat(file);
      return {meta:JSON.stringify([path.relative(base,file),stat.size,contentMetadata?null:stat.mtimeMs]),data:contentMetadata?await fsp.readFile(file):null};
    }));
    for(const {meta,data} of rows){hash.update(meta);if(data)hash.update(data);}
  }
  const enabled=path.join(game,'WTF','Account',account,'AddOns.txt');
  if(fs.existsSync(enabled))hash.update(await fsp.readFile(enabled));
  return hash.digest('hex');
}
