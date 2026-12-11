import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { safeName } from './addons.mjs';
import { unpackZip } from './safe-zip.mjs';
import { readJson, writeJsonAtomic } from './config.mjs';
import { FOREVER_CATALOG, FOREVER_PACKS, FOREVER_MODS } from './forever-catalog.mjs';
import { hubItem } from './forever-hub.mjs';
import { openItem } from './forever-open-catalog.mjs';

const FILE_TYPES = new Set(['.toc','.lua','.xml','.tga','.blp','.dds','.png','.jpg','.jpeg','.gif','.bmp','.ttf','.otf','.wav','.ogg','.mp3','.txt','.md','.ini','.json','.csv','.dat','.bin','.webp']);
const MAX_ZIP = 220*1024*1024;
const MAX_EXPANDED = 900*1024*1024;
const PROTECTED = /^(blizzard(?:_|$)|everlake$)/i;
const digest = data=>crypto.createHash('sha256').update(data).digest('hex');
const catalogById = id=>FOREVER_CATALOG.find(x=>x.id===id);
function plain(dir) {
  const abs=path.resolve(dir);
  for(let p=abs;p!==path.dirname(p);p=path.dirname(p)){
    if(fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) throw Error('Linked folders are not supported: '+p);
  }
  return abs;
}
function gameDirs(game) {
  game=plain(game);
  if(path.basename(game).toLowerCase()!=='_forever_' || !fs.existsSync(path.join(game,'Wow.exe')))
    throw Error('Install the Forever client first. No files were changed.');
  return {game,addons:plain(path.join(game,'Interface','AddOns')),store:plain(path.join(game,'Interface','.crew-forever-manager'))};
}
function stateFile(d){return path.join(d.store,'packages.json');}
function load(d){return readJson(stateFile(d),{packages:{},history:[]});}
function idle(guard){if(guard?.())throw Error('Close WoW and finish Forever download or repair before changing files.');}
export function foreverToc(text){
  const values=[...text.matchAll(/^##[ \t]*Interface[ \t]*:[ \t]*([^\r\n]*)$/gim)].flatMap(([,v])=>v.split(/[\s,]+/));
  const required=[...text.matchAll(/^##[ \t]*(?:Dependencies|RequiredDeps)[ \t]*:[ \t]*([^\r\n]*)$/gim)]
    .flatMap(([,v])=>v.split(/[,\s]+/)).filter(Boolean);
  return {compatible:values.includes('16001'),interfaces:values.filter(Boolean),
    version:text.match(/^##[ \t]*Version[ \t]*:[ \t]*([^\r\n]*)$/im)?.[1]?.trim()||'',
    title:text.match(/^##[ \t]*Title[ \t]*:[ \t]*([^\r\n]*)$/im)?.[1]?.trim()||'',required};
}
function inspect(dir,name=path.basename(dir)){
  const candidates=fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isFile()&&/\.toc$/i.test(x.name));
  const ranked=candidates.map(x=>({...foreverToc(fs.readFileSync(path.join(dir,x.name),'utf8')),toc:x.name}))
    .filter(x=>[name+'.toc',name+'_Forever.toc',name+'_Camelot.toc',name+'-Forever.toc',name+'-Camelot.toc'].some(v=>v.toLowerCase()===x.toc.toLowerCase()))
    .sort((a,b)=>Number(/[_-](Forever|Camelot)\.toc$/i.test(b.toc))-Number(/[_-](Forever|Camelot)\.toc$/i.test(a.toc)));
  return ranked[0]||{compatible:false,interfaces:[],version:'',required:[],toc:''};
}
function hashTree(dir){
  const entries=[];
  function walk(base,relative=''){
    for(const x of fs.readdirSync(base,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      if(!safeName(x.name)||x.isSymbolicLink())throw Error('Unsafe addon file: '+x.name);
      const rel=relative+x.name,full=path.join(base,x.name);
      if(x.isDirectory())walk(full,rel+'/');
      else if(x.isFile())entries.push([rel,digest(fs.readFileSync(full))]);
      else throw Error('Unsupported addon file type.');
    }
  }
  walk(dir);return digest(JSON.stringify(entries));
}
function installed(d,state=load(d)){
  if(!fs.existsSync(d.addons))return [];
  return fs.readdirSync(d.addons,{withFileTypes:true}).filter(x=>x.isDirectory()&&!x.isSymbolicLink()&&safeName(x.name)&&!x.name.startsWith('.')).map(x=>{
    const packageId=Object.keys(state.packages).find(id=>state.packages[id].folders.some(f=>f.name.toLowerCase()===x.name.toLowerCase()));
    try{return {name:x.name,...inspect(path.join(d.addons,x.name),x.name),packageId:packageId||null,protected:PROTECTED.test(x.name)};}
    catch(error){return {name:x.name,compatible:false,required:[],error:error.message,packageId:packageId||null};}
  });
}
export function foreverLibrary(game){
  const d=gameDirs(game),state=load(d),items=installed(d,state),names=new Set(items.filter(x=>x.compatible).map(x=>x.name.toLowerCase()));
  return {installed:items,packages:state.packages,canRollback:state.history.length>0,
    missing:items.flatMap(x=>x.required.filter(dep=>!names.has(dep.toLowerCase())&&!/^Blizzard_/i.test(dep)).map(dep=>({addon:x.name,dependency:dep})))};
}
function extractFolders(base,expected=[]){
  const out=[],seen=new Set();
  const required=new Set(expected.map(n=>n.toLowerCase()));
  function visit(dir,depth=0){
    if(depth>5)return;
    const children=fs.readdirSync(dir,{withFileTypes:true});
    if(children.some(x=>x.isFile()&&/\.toc$/i.test(x.name))){
      const name=path.basename(dir),meta=inspect(dir,name);
      if(required.size&&!required.has(name.toLowerCase()))return;
      if(!safeName(name)||PROTECTED.test(name)||!meta.compatible)throw Error('Incompatible or protected addon: '+name+' (requires interface 16001).');
      if(seen.has(name.toLowerCase()))throw Error('Duplicate addon folder: '+name);
      seen.add(name.toLowerCase());out.push({name,dir,meta,hash:hashTree(dir)});return;
    }
    for(const child of children)if(child.isDirectory()&&!child.isSymbolicLink()&&!child.name.startsWith('.'))visit(path.join(dir,child.name),depth+1);
  }
  visit(base);
  if(!out.length)throw Error('No compatible Forever addon folders found in ZIP.');
  if([...required].some(n=>!seen.has(n)))throw Error('Release is missing one or more expected Forever addon folders.');
  return out;
}
function findName(dir,name){
  if(!fs.existsSync(dir))return null;
  return fs.readdirSync(dir).find(x=>x.toLowerCase()===name.toLowerCase())||null;
}
function transact(d,id,prepared,record,guard){
  idle(guard);
  fs.mkdirSync(d.addons,{recursive:true});fs.mkdirSync(d.store,{recursive:true});
  const state=load(d),prior=state.packages[id]||null;
  const old=new Map((prior?.folders||[]).map(f=>[f.name.toLowerCase(),f]));
  const incoming=new Map(prepared.map(f=>[f.name.toLowerCase(),f]));
  const names=[...new Set([...old.keys(),...incoming.keys()])];
  const backup=path.join(d.store,'backup-'+crypto.randomUUID());fs.mkdirSync(backup);
  const moves=[];
  try{
    // Preflight ALL destinations before moving anything.
    for(const key of names){
      const before=old.get(key),after=incoming.get(key),name=findName(d.addons,before?.name||after.name);
      if(name){
        const dir=plain(path.join(d.addons,name));
        if(!before||!fs.statSync(dir).isDirectory()||hashTree(dir)!==before.hash)
          throw Error('Existing addon '+name+' is unmanaged or locally modified. Move it out manually before replacing it.');
      }else if(before)throw Error('Managed addon folder missing: '+before.name);
      moves.push({key,name:name||after?.name||before.name,before:!!name,after:!!after});
    }
    idle(guard);
    for(const m of moves){
      const target=path.join(d.addons,m.name);
      if(m.before){fs.renameSync(target,path.join(backup,m.name));m.saved=true;}
      if(m.after){fs.renameSync(incoming.get(m.key).dir,target);m.applied=true;}
    }
    const next={packages:{...state.packages},history:[...state.history,{id,backup:path.basename(backup),prior,moves:moves.map(({name,before,after})=>({name,before,after}))}]};
    if(record)next.packages[id]={...record,folders:prepared.map(({name,hash})=>({name,hash}))};else delete next.packages[id];
    writeJsonAtomic(stateFile(d),next);
  }catch(error){
    for(const m of moves.reverse()){
      const target=path.join(d.addons,m.name);
      if(m.applied)fs.rmSync(target,{recursive:true,force:true});
      if(m.saved)fs.renameSync(path.join(backup,m.name),target);
    }
    fs.rmSync(backup,{recursive:true,force:true});throw error;
  }
  return foreverLibrary(d.game);
}
export function installForeverZip(game,bytes,{id,version='',source='Local ZIP',published='',expected=[],guard}={}){
  idle(guard);
  if(bytes.length>MAX_ZIP)throw Error('ZIP is too large.');
  const d=gameDirs(game);fs.mkdirSync(d.store,{recursive:true});
  const stage=fs.mkdtempSync(path.join(d.store,'stage-'));
  try{
    unpackZip(bytes,stage,{extensions:FILE_TYPES,maxFiles:40000,maxBytes:MAX_EXPANDED});
    const prepared=extractFolders(stage,expected);
    const key=id||'local:'+prepared.map(x=>x.name.toLowerCase()).sort().join('+');
    return transact(d,key,prepared,{version:version||prepared[0].meta.version,source,published},guard);
  }finally{fs.rmSync(stage,{recursive:true,force:true});}
}
export function importForeverZip(game,filename,guard){
  if(typeof filename!=='string'||!path.isAbsolute(filename)||!filename.toLowerCase().endsWith('.zip'))throw Error('Choose an absolute path to a Forever addon ZIP.');
  const file=plain(filename);
  if(!fs.statSync(file).isFile()||fs.statSync(file).size>MAX_ZIP)throw Error('ZIP missing or too large.');
  return installForeverZip(game,fs.readFileSync(file),{guard});
}
export function removeForeverPackage(game,id,guard){
  const d=gameDirs(game);
  if(!Object.hasOwn(load(d).packages,id))throw Error('Only Crew-managed packages can be removed here.');
  return transact(d,id,[],null,guard);
}
export function rollbackForever(game,guard){
  idle(guard);const d=gameDirs(game),state=load(d),h=state.history.at(-1);
  if(!h)throw Error('No previous addon operation to restore.');
  const backup=plain(path.join(d.store,h.backup)),current=state.packages[h.id];
  if(!/^backup-[a-f0-9-]+$/.test(h.backup))throw Error('Invalid backup.');
  for(const m of h.moves){
    if(!safeName(m.name)||PROTECTED.test(m.name))throw Error('Invalid backup folder.');
    const target=plain(path.join(d.addons,m.name)),saved=plain(path.join(backup,m.name));
    const owned=current?.folders.find(f=>f.name.toLowerCase()===m.name.toLowerCase());
    if(m.after&&(!owned||!fs.existsSync(target)||hashTree(target)!==owned.hash))throw Error('Addon has been modified since installation: '+m.name);
    if(!m.after&&fs.existsSync(target))throw Error('Conflicting addon: '+m.name);
    if(m.before&&!fs.existsSync(saved))throw Error('Backup missing: '+m.name);
  }
  const temp=fs.mkdtempSync(path.join(d.store,'rollback-')),done=[];
  try{
    for(const m of h.moves){
      const target=path.join(d.addons,m.name),entry={...m,target};done.push(entry);
      if(m.after){fs.renameSync(target,path.join(temp,m.name));entry.moved=true;}
      if(m.before){fs.renameSync(path.join(backup,m.name),target);entry.restored=true;}
    }
    if(h.prior)state.packages[h.id]=h.prior;else delete state.packages[h.id];
    state.history.pop();writeJsonAtomic(stateFile(d),state);
  }catch(error){
    for(const m of done.reverse()){
      if(m.restored)fs.renameSync(m.target,path.join(backup,m.name));
      if(m.moved)fs.renameSync(path.join(temp,m.name),m.target);
    }
    throw error;
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
  fs.rmSync(backup,{recursive:true,force:true});
  return foreverLibrary(game);
}
const HOSTS=new Set(['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com']);
async function get(url,limit,request=fetch){
  for(let i=0;i<5;i++){
    const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||!HOSTS.has(u.hostname))throw Error('Unapproved addon download URL.');
    const r=await request(url,{redirect:'manual',signal:AbortSignal.timeout(180000),headers:{'User-Agent':'CrewLauncher-Forever','Accept':'*/*'}});
    if([301,302,303,307,308].includes(r.status)){url=new URL(r.headers.get('location'),u).href;continue;}
    if(!r.ok)throw Error('GitHub download failed (HTTP '+r.status+').');
    if(Number(r.headers.get('content-length')||0)>limit)throw Error('Download is too large.');
    const chunks=[];let total=0;
    for await(const b of r.body){total+=b.length;if(total>limit)throw Error('Download exceeds size limit.');chunks.push(Buffer.from(b));}
    return Buffer.concat(chunks);
  }
  throw Error('Too many download redirects.');
}
const releaseCache=new Map();
export async function foreverRelease(item,{request=fetch,force=false}={}){
  if(item.mode!=='direct')return null;
  const saved=releaseCache.get(item.repo);
  let releases;
  if(!force&&saved&&Date.now()-saved.at<300000)releases=saved.releases;
  else{
    releases=JSON.parse((await get('https://api.github.com/repos/'+item.repo+'/releases?per_page=30',4*1024*1024,request)).toString('utf8'));
    if(!Array.isArray(releases))throw Error('Invalid release data.');
    releaseCache.set(item.repo,{at:Date.now(),releases});
  }
  for(const release of releases){
    if(release.draft||release.prerelease||!new RegExp(item.tag,'i').test(release.tag_name))continue;
    const asset=release.assets?.find(a=>new RegExp(item.asset,'i').test(a.name)&&a.size>0&&a.size<=MAX_ZIP);
    if(!asset)continue;
    const url=new URL(asset.browser_download_url);
    if(url.hostname!=='github.com'||!url.pathname.toLowerCase().startsWith('/'+item.repo.toLowerCase()+'/releases/download/'))throw Error('Unexpected release asset.');
    return {version:release.tag_name,url:url.href,size:asset.size,published:release.published_at||'',sha256:/^sha256:[a-f0-9]{64}$/i.test(asset.digest||'')?asset.digest.slice(7).toLowerCase():null};
  }
  throw Error('No supported stable release found for '+item.name+'.');
}
// The open catalog gives evidence of the Forever TOC, not permission to use
// arbitrary source regexes. Select only a clear stable author ZIP and validate
// each expected addon folder before any mutation. Ambiguous releases fail closed.
export function selectIndexAsset(releases,item){
  const stable=releases.filter(r=>!r.draft&&!r.prerelease&&Number.isFinite(Date.parse(r.published_at)))
    .sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
  const minimum=Date.parse(item.updated||'');
  for(const release of stable){
    if(Number.isFinite(minimum)&&Date.parse(release.published_at)<minimum-86400000)break;
    const zips=(release.assets||[]).filter(a=>/\.zip$/i.test(a.name)&&a.size>0&&a.size<=MAX_ZIP&&!/source[-_ ]?code|debug|symbols|standalone|installer/i.test(a.name));
    const forever=zips.filter(a=>/forever|camelot|16001/i.test(a.name));
    const generic=zips.filter(a=>!/retail|classic|mists|wrath|tbc|cata|anniversary|midnight|macos|linux|windows/i.test(a.name));
    const asset=forever.length===1?forever[0]:forever.length===0&&generic.length===1?generic[0]:null;
    if(!asset)continue;
    let url;
    try{url=new URL(asset.browser_download_url);}catch{continue;}
    if(url.protocol!=='https:'||url.hostname!=='github.com'||url.username||url.password||url.port||url.search||url.hash||
      !url.pathname.toLowerCase().startsWith('/'+item.repo.toLowerCase()+'/releases/download/'))continue;
    return {version:release.tag_name,url:url.href,size:asset.size,published:release.published_at,
      sha256:/^sha256:[a-f0-9]{64}$/i.test(asset.digest||'')?asset.digest.slice(7).toLowerCase():null};
  }
  throw Error('No unambiguous compatible author ZIP was found. Use Original source and import the Forever release manually.');
}
async function indexRelease(item,request=fetch){
  if(!item||item.mode!=='index')throw Error('Open the author’s source and import the Forever ZIP.');
  const releases=JSON.parse((await get('https://api.github.com/repos/'+item.repo+'/releases?per_page=30',4*1024*1024,request)).toString('utf8'));
  if(!Array.isArray(releases))throw Error('Invalid GitHub release data.');
  return selectIndexAsset(releases,item);
}
export async function installForeverCatalog(game,id,guard,{request=fetch}={}){
  if(id.startsWith('hub:')){
    const item=await hubItem(id,{request});
    if(item.mode!=='hub')throw Error('This addon requires installation from its author.');
    return importForeverRelease(game,item.releaseUrl,guard,{request,id});
  }
  if(id.startsWith('index:')){
    idle(guard);
    const item=openItem(id),release=await indexRelease(item,request);
    const previous=load(gameDirs(game)).packages[id];
    if(previous?.published&&Date.parse(previous.published)>Date.parse(release.published))
      throw Error('Older release detected; refusing to downgrade automatically.');
    const bytes=await get(release.url,MAX_ZIP,request);
    if(bytes.length!==release.size||release.sha256&&digest(bytes)!==release.sha256)throw Error('Release integrity check failed.');
    return installForeverZip(game,bytes,{id,version:release.version,source:item.repo,published:release.published,expected:item.folders,guard});
  }
  const item=catalogById(id);if(!item||item.mode!=='direct')throw Error('Download this addon from its author and import its Forever ZIP.');
  idle(guard);const release=await foreverRelease(item,{request});
  const bytes=await get(release.url,MAX_ZIP,request);
  if(bytes.length!==release.size||release.sha256&&digest(bytes)!==release.sha256)throw Error('Release integrity check failed.');
  const previous=load(gameDirs(game)).packages[id];
  if(previous?.published&&release.published&&Date.parse(previous.published)>Date.parse(release.published))throw Error('Older release detected; refusing to downgrade automatically.');
  return installForeverZip(game,bytes,{id,version:release.version,source:item.repo,published:release.published,guard});
}
export async function importForeverRelease(game,raw,guard,{request=fetch,id}={}){
  idle(guard);
  let url;
  try{url=new URL(raw);}catch{throw Error('Paste a GitHub release ZIP URL.');}
  const match=url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/releases\/download\/.+\/[^/]+\.zip$/i);
  if(url.protocol!=='https:'||url.hostname!=='github.com'||url.username||url.password||url.port||url.search||url.hash||!match||['.','..'].includes(match[1])||['.','..'].includes(match[2]))
    throw Error('Only original GitHub release ZIP links are supported.');
  const repo=match[1]+'/'+match[2];
  const releases=JSON.parse((await get('https://api.github.com/repos/'+repo+'/releases?per_page=30',4*1024*1024,request)).toString('utf8'));
  if(!Array.isArray(releases))throw Error('Invalid GitHub release metadata.');
  const release=releases.find(r=>!r.draft&&!r.prerelease&&r.assets?.some(a=>a.browser_download_url===url.href));
  const asset=release?.assets.find(a=>a.browser_download_url===url.href);
  if(!asset||asset.size<=0||asset.size>MAX_ZIP)throw Error('ZIP not found among the author’s recent stable releases, or it exceeds the size limit.');
  const bytes=await get(url.href,MAX_ZIP,request);
  if(bytes.length!==asset.size||(/^sha256:[a-f0-9]{64}$/i.test(asset.digest||'')&&digest(bytes)!==asset.digest.slice(7).toLowerCase()))
    throw Error('Release integrity check failed.');
  const previous=id?load(gameDirs(game)).packages[id]:null;
  if(previous?.published&&release.published_at&&Date.parse(previous.published)>Date.parse(release.published_at))
    throw Error('Older release detected; refusing to downgrade automatically.');
  return installForeverZip(game,bytes,{id,version:release.tag_name,source:repo,published:release.published_at||'',guard});
}
export async function foreverUpdates(game,{force=false}={}){
  const d=gameDirs(game),state=load(d);
  const entries=Object.entries(state.packages).filter(([id])=>id.startsWith('hub:')||id.startsWith('index:')||catalogById(id)?.mode==='direct');
  if(force)for(const [id] of entries){const item=catalogById(id);if(item)releaseCache.delete(item.repo);}
  const results=[];
  for(const [id,p] of entries){
    try{const h=id.startsWith('hub:')?await hubItem(id):null,idx=id.startsWith('index:')?openItem(id):null;const r=h?{version:h.version,published:h.updated}:id.startsWith('index:')?await indexRelease(idx):await foreverRelease(catalogById(id));const older=p.published&&r.published&&Date.parse(p.published)>Date.parse(r.published);results.push({id,name:h?.name||idx?.name,installed:p.version,latest:r.version,available:!older&&p.version!==r.version,error:older?'Provider returned an older release.':undefined});}
    catch(error){results.push({id,error:error.message,available:false});}
  }
  return results;
}
export async function installForeverPack(game,id,guard){
  const pack=FOREVER_PACKS.find(x=>x.id===id);if(!pack)throw Error('Unknown pack.');
  const results=[];
  for(const item of pack.items){
    try{await installForeverCatalog(game,item,guard);results.push({id:item,ok:true});}
    catch(error){results.push({id:item,ok:false,error:error.message});break;}
  }
  return {results,library:foreverLibrary(game)};
}
function configPaths(game){
  const d=gameDirs(game);return {...d,config:plain(path.join(d.game,'WTF','Config.wtf')),saved:path.join(d.store,'graphics-original.json')};
}
export function graphicsStatus(game){
  const d=configPaths(game);return {profiles:FOREVER_MODS,active:readJson(path.join(d.store,'graphics-active.json'),null),canRestore:fs.existsSync(d.saved)};
}
function replaceConfig(file,text){
  fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.crew-'+crypto.randomUUID();
  try{fs.writeFileSync(tmp,text,{flag:'wx'});fs.renameSync(tmp,file);}finally{try{fs.unlinkSync(tmp);}catch{}}
}
export function applyForeverGraphics(game,id,guard){
  idle(guard);const d=configPaths(game),profile=FOREVER_MODS.find(x=>x.id===id);if(!profile)throw Error('Unknown graphics profile.');
  if(!fs.existsSync(d.config))throw Error('Start Forever once and exit to create its Config.wtf before applying a profile.');
  let text=fs.readFileSync(d.config,'utf8');const keys=Object.keys(profile.values);
  if(!fs.existsSync(d.saved)){
    const before=Object.fromEntries(keys.map(key=>[key,text.split(/\r?\n/).filter(line=>new RegExp('^\\s*SET\\s+'+key+'\\s','i').test(line))]));
    writeJsonAtomic(d.saved,before);
  }
  for(const [key,value] of Object.entries(profile.values)){
    text=text.replace(new RegExp('^\\s*SET\\s+'+key+'\\s+[^\\r\\n]*(?:\\r?\\n|$)','gim'),'').replace(/[\r\n]+$/,'')+'\r\nSET '+key+' "'+value+'"\r\n';
  }
  idle(guard);replaceConfig(d.config,text);writeJsonAtomic(path.join(d.store,'graphics-active.json'),{id});
  return graphicsStatus(game);
}
export function restoreForeverGraphics(game,guard){
  idle(guard);const d=configPaths(game),saved=readJson(d.saved,null);if(!saved)throw Error('No graphics backup.');
  let text=fs.readFileSync(d.config,'utf8');
  for(const key of Object.keys(FOREVER_MODS[0].values)){
    text=text.replace(new RegExp('^\\s*SET\\s+'+key+'\\s+[^\\r\\n]*(?:\\r?\\n|$)','gim'),'');
    if(saved[key]?.length)text=text.replace(/[\r\n]+$/,'')+'\r\n'+saved[key].join('\r\n')+'\r\n';
  }
  replaceConfig(d.config,text);fs.unlinkSync(d.saved);writeJsonAtomic(path.join(d.store,'graphics-active.json'),null);
  return graphicsStatus(game);
}
