// Normalized catalog data from dylanfrankcom/forever-addon-catalog,
// licensed CC BY-SA 4.0. The adapted JSON snapshot retains that license.
import fs from 'node:fs';
const REPO='https://github.com/dylanfrankcom/forever-addon-catalog';
const URL= 'https://raw.githubusercontent.com/dylanfrankcom/forever-addon-catalog/main/catalog.json';
const text=(x,n=180)=>String(x||'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const repoOk=x=>typeof x==='string'&&/^[\w.-]+\/[\w.-]+$/.test(x)&&!x.split('/').some(s=>s==='.'||s==='..');
function safeLink(raw){
  try{
    const u=new globalThis.URL(raw);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
      ['github.com','www.curseforge.com','curseforge.com','addons.wago.io','www.wowinterface.com','tukui.org','www.tukui.org'].includes(u.hostname)?u.href:null;
  }catch{return null;}
}
function icon(raw){
  try{const u=new globalThis.URL(raw);return u.protocol==='https:'&&u.hostname==='raw.githubusercontent.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&
    /^\/dylanfrankcom\/forever-addon-catalog\/main\/icons\/[\w.-]+\.png$/i.test(u.pathname)?u.href:null;}catch{return null;}
}
export function normalizeOpenCatalog(data){
  if(!Array.isArray(data?.addons)||!Array.isArray(data.tagList)||data.addons.length>15000)throw Error('Invalid open catalog.');
  const tags=new Map(data.tagList.map(t=>[t.id,text(t.name,60)])),items=[];
  for(const a of data.addons){
    const edition=a?.editions?.forever;
    if(String(edition?.interface)!=='16001'||edition.upToDate!==true||!/^[-a-z0-9_]{1,100}$/i.test(a.id||''))continue;
    const name=text(a.name,140);if(!name)continue;
    const repo=a.sources?.find(s=>s.type==='github'&&repoOk(s.repo))?.repo;
    const sourceUrl=safeLink(a.links?.repository)||safeLink(a.links?.curseforge)||safeLink(a.links?.wago)||safeLink(a.links?.wowinterface)||(repo?'https://github.com/'+repo:null);
    if(!sourceUrl)continue;
    const folders=(edition.folders||a.folders||[]).filter(x=>typeof x==='string'&&/^[\w! .-]{1,100}$/.test(x)&&!/[. ]$/.test(x)&&x!=='.'&&x!=='..').slice(0,120);
    const categories=(a.tags||[]).map(t=>tags.get(t)).filter(Boolean);
    items.push({id:'index:'+a.id,name,description:text(a.summary,500)||'Forever addon listed in the open community catalog.',
      author:text(a.author,100),category:categories[0]||'Utilities',categories,source:'Open catalog',repo:repo||undefined,url:sourceUrl,
      curseforgeUrl:safeLink(a.links?.curseforge),wagoUrl:safeLink(a.links?.wago),
      curseforgeId:Number.isSafeInteger(a.sources?.find(s=>s.type==='curseforge')?.projectId)?a.sources.find(s=>s.type==='curseforge').projectId:null,
      mode:repo&&folders.length&&!a.linkOnly?'index':'manual',folders,icon:icon(a.icon),image:null,images:[],
      downloads:Number.isFinite(a.downloads?.total)?a.downloads.total:0,updated:text(edition.released,20),
      caution:!!a.trust?.careful,requires:(a.requires||[]).filter(x=>typeof x==='string').slice(0,30)});
  }
  return [...new Map(items.map(x=>[x.id,x])).values()].sort((a,b)=>b.downloads-a.downloads||a.name.localeCompare(b.name));
}
let memory;
export function openSnapshot(){
  if(!memory){
    try{const data=JSON.parse(fs.readFileSync(new globalThis.URL('./forever-open-snapshot.json',import.meta.url),'utf8'));memory=Array.isArray(data.items)?data.items:[];}catch{memory=[];}
  }
  return memory;
}
export function openItem(id){return openSnapshot().find(x=>x.id===id);}
export const OPEN_CATALOG_CREDIT={name:'Forever Add-on Catalog (dylanfrankcom)',url:REPO,license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',modified:'Filtered to current interface 16001 and normalized for Crew Launcher'};
export async function fetchOpenCatalog(request=fetch){
  const r=await request(URL,{redirect:'error',signal:AbortSignal.timeout(25000),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('Open catalog HTTP '+r.status);
  const chunks=[];let count=0;
  for await(const b of r.body){count+=b.length;if(count>20*1024*1024)throw Error('Catalog too large');chunks.push(Buffer.from(b));}
  return normalizeOpenCatalog(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}
export async function refreshOpenCatalog(){
  const fresh=await fetchOpenCatalog();
  if(!fresh.length)throw Error('Open catalog returned no compatible addons.');
  memory=fresh;
  return fresh;
}
