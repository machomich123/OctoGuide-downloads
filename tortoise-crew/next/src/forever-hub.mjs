import fs from 'node:fs';
import { allowedImageUrl } from './addon-details.mjs';

const BASE='https://hub.wowup.io/addons/';
const MAX=24*1024*1024;
const cached=new Map();
const clean=(v,n=200)=>String(v||'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
function plain(html){
  return String(html||'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<\/?(?:p|div|h[1-6]|li|br|ul|ol)\b[^>]*>/gi,'\n')
    .replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/gi,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '}[m.toLowerCase()]||m))
    .replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n\n').trim().slice(0,10000);
}
function githubRepo(raw){
  try{const u=new URL(raw);if(u.protocol==='https:'&&u.hostname==='github.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/[\w.-]+\/[\w.-]+\/?$/.test(u.pathname))return u.pathname.slice(1).replace(/\/$/,'');}catch{}
  return null;
}
function authorImage(raw,repo){
  let value=String(raw||'').replace(/&amp;/g,'&');
  if(!value||/badge|shields\.io|patreon|donat|discord|funding|\.svg(?:\?|$)/i.test(value))return null;
  try{
    if(!/^https?:\/\//i.test(value)&&repo)value=new URL(value,'https://raw.githubusercontent.com/'+repo+'/HEAD/').href;
    const u=new URL(value);
    if(u.hostname==='github.com'&&u.pathname.includes('/blob/')){
      value='https://raw.githubusercontent.com'+u.pathname.replace('/blob/','/');
    }
    return allowedImageUrl(value);
  }catch{return null;}
}
function category(a,name){
  const s=[name,a.repository_name,...(a.topics||[])].join(' ').toLowerCase();
  for(const [cat,re] of [['Questing',/quest|leveling/],['Bags',/bag|inventory/],['Economy',/auction|vendor|price|gold/],['Dungeons',/boss|raid|dungeon|instance|bigwigs|dbm/],['Navigation',/map|waypoint|tomtom|flight/],['Graphics',/render|graphic|spectacle|model/],['Combat',/combat|damage|threat|aura|nameplate|cooldown/],['Interface',/ui|frame|masque|bar|skin/],['Gear',/rating|itemlevel|gear|loot/]])if(re.test(s))return cat;
  return 'Utilities';
}
export function normalizeHub(a){
  if(!Number.isSafeInteger(a?.id)||a.id<=0||!Array.isArray(a.releases))return null;
  const repo=githubRepo(a.repository);
  const releases=a.releases.filter(r=>!r.prerelease&&r.game_versions?.some(v=>v.game_type==='forever'&&(String(v.interface)==='16001'||v.interfaces?.includes('16001'))))
    .sort((x,y)=>Date.parse(y.published_at)-Date.parse(x.published_at));
  const r=releases[0];if(!r)return null;
  const v=r.game_versions.find(v=>v.game_type==='forever'&&(String(v.interface)==='16001'||v.interfaces?.includes('16001')));
  const name=clean(r.toc_titles?.forever||v.title||a.repository_name,120);if(!name)return null;
  const desc=plain(a.description);
  const previews=[...(r.previews||[]).filter(p=>p.preview_type==='image').map(p=>p.url),...[...String(a.description||'').matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1])];
  const images=[...new Set(previews.map(x=>authorImage(x,repo)).filter(Boolean))].slice(0,12);
  let direct=false;
  try{const u=new URL(r.download_url);direct=!!repo&&u.protocol==='https:'&&u.hostname==='github.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname.toLowerCase().startsWith('/'+repo.toLowerCase()+'/releases/download/')&&/\.zip$/i.test(u.pathname);}catch{}
  return {id:'hub:'+a.id,hubId:a.id,name,description:desc.split(/\n+/).filter(x=>x.length>35)[0]?.slice(0,260)||'Forever addon from the author’s release.',
    documentation:desc,category:category(a,name),source:'WowUp Hub',author:clean(a.owner_name||v.authors),repo:repo||undefined,
    url:'https://wowup.io/addons/'+a.id,mode:direct?'hub':'manual',releaseUrl:direct?r.download_url:undefined,
    version:clean(r.tag_name||v.version),updated:clean(r.published_at),downloads:Number.isFinite(a.total_download_count)?a.total_download_count:0,
    image:authorImage(a.image_url,repo),icon:authorImage(a.owner_image_url,repo),images};
}
async function json(url,request=fetch){
  const r=await request(url,{redirect:'error',signal:AbortSignal.timeout(18000),headers:{Accept:'application/json','User-Agent':'CrewLauncher-Forever'}});
  if(!r.ok)throw Error('WowUp Hub HTTP '+r.status);
  const chunks=[];let n=0;
  for await(const b of r.body){n+=b.length;if(n>MAX)throw Error('Hub response too large');chunks.push(Buffer.from(b));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function normalizeHubList(raw){
  const items=[...(Array.isArray(raw?.addons)?raw.addons:[]),...(Array.isArray(raw?.recent)?raw.recent:[])].map(normalizeHub).filter(Boolean);
  return [...new Map(items.map(x=>[x.id,x])).values()];
}
export async function hubSearch(query='',{request=fetch,force=false}={}){
  query=String(query).trim().slice(0,80);const key=query.toLowerCase();
  const old=cached.get(key);if(!force&&old&&Date.now()-old.at<300000)return old.items;
  const endpoint=query?'search/forever?query='+encodeURIComponent(query)+'&limit=100':'featured/forever?count=100&recent=30';
  const items=normalizeHubList(await json(BASE+endpoint,request));
  if(cached.size>=40)cached.delete(cached.keys().next().value);
  cached.set(key,{at:Date.now(),items});
  return items;
}
export async function hubItem(id,{request=fetch}={}){
  if(!/^hub:[1-9]\d{0,11}$/.test(id))throw Error('Invalid Hub addon ID.');
  const raw=await json(BASE+id.slice(4),request);
  const item=normalizeHub(raw.addon||raw);
  if(!item||item.id!==id)throw Error('No matching Forever release found.');
  return item;
}
export function hubSnapshot(){
  try{const data=JSON.parse(fs.readFileSync(new URL('./forever-hub-snapshot.json',import.meta.url),'utf8'));return Array.isArray(data)?data:[];}catch{return [];}
}
export function curatedMedia(){
  try{return JSON.parse(fs.readFileSync(new URL('./forever-curated-media.json',import.meta.url),'utf8'));}catch{return {};}
}
