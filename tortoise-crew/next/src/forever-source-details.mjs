import fs from 'node:fs';
import { allowedImageUrl, githubReadmeImages, addonDetails } from './addon-details.mjs';

const staticMedia=JSON.parse(fs.readFileSync(new URL('./forever-source-media.json',import.meta.url),'utf8'));
const cfIds={tomtom:18808,auctionator:6124,baganator:914482,syndicator:988370,details:61284,
  'deadly-boss-mods':3358,'big-wigs':2382,'leatrix-plus':94855,'plater-nameplates':100547,pawn:4646,
  'heal-bot-continued':2743,bartender4:13501,spectacle:1782643};
for(const [id,record] of Object.entries(staticMedia))record.curseforgeId=cfIds[id];
const cache=new Map();
const max=2*1024*1024;
const clean=(v,n=300)=>String(v||'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const image=v=>!/badge|shields\.io|patreon|donat|discord|\.svg(?:\?|$)/i.test(String(v||''))?allowedImageUrl(v):null;
const images=values=>[...new Set(values.map(image).filter(Boolean))].slice(0,12);
export function sourceMedia(){return staticMedia;}
async function body(url,request=fetch,headers={},limit=max){
  const r=await request(url,{redirect:'error',headers,signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Source HTTP '+r.status);
  const chunks=[];let size=0;
  for await(const b of r.body){size+=b.length;if(size>limit)throw Error('Source metadata too large');chunks.push(Buffer.from(b));}
  return Buffer.concat(chunks).toString('utf8');
}
function htmlText(html){
  return String(html||'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<h[1-6]\b[^>]*>/gi,'\n## ').replace(/<li\b[^>]*>/gi,'\n- ')
    .replace(/<\/?(?:p|div|br|ul|ol|h[1-6])\b[^>]*>/gi,'\n')
    .replace(/<[^>]+>/g,'').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/gi,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '}[m.toLowerCase()]||m))
    .replace(/\n\s*\n+/g,'\n\n').trim().slice(0,24000);
}
function htmlImages(html){return [...String(html||'').matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1].replace(/&amp;/g,'&'));}
export function normalizeCurseForge(mod,description=''){
  return {author:clean(mod.authors?.map(a=>a.name).join(', '),120),description:clean(mod.summary,500),
    documentation:htmlText(description),icon:image(mod.logo?.url||mod.logo?.thumbnailUrl),
    images:images([...(mod.screenshots||[]).map(x=>x.url||x.thumbnailUrl),...htmlImages(description)]),
    mediaSource:'CurseForge'};
}
export function normalizeWago(props){
  const a=props?.addon;if(!a||a.is_hidden_from_external||a.is_unlisted)return null;
  const readme=String(props.description||'').slice(0,24000);
  return {author:clean(props.metadata?.owner,120),description:clean(a.summary,500),documentation:readme,
    icon:image(a.thumbnail_image),images:images([...htmlImages(readme),...[...readme.matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g)].map(x=>x[1]),
      ...(Array.isArray(a.images)?a.images.map(x=>typeof x==='string'?x:x.url||x.image_url):[])]),mediaSource:'Wago'};
}
function wagoPath(raw){
  try{const u=new URL(raw);if(u.protocol==='https:'&&u.hostname==='addons.wago.io'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/addons\/[\w-]{1,100}\/?$/.test(u.pathname))return u.pathname.replace(/\/$/,'');}catch{}
  return null;
}
function wagoProps(html){
  const m=html.match(/<script\s+data-page="app"\s+type="application\/json">([\s\S]*?)<\/script>/);
  return m?JSON.parse(m[1]).props:null;
}
async function wagoDetails(raw,request,full){
  const path=wagoPath(raw);if(!path)return null;
  const url='https://addons.wago.io'+path;
  const props=wagoProps(await body(url,request));
  const result=normalizeWago(props);if(!result)return null;
  if(full){
    try{
      const gallery=wagoProps(await body(url+'/gallery',request));
      result.images=images([...result.images,...(gallery?.images?.data||[]).map(x=>x.url||x.image_url||x.image||x.full_url)]);
    }catch{}
  }
  return result;
}
async function cfDetails(id,request,full,key){
  if(!Number.isSafeInteger(id)||id<=0||!key)return null;
  const url='https://api.curseforge.com/v1/mods/'+id,headers={'x-api-key':key,Accept:'application/json'};
  const mod=JSON.parse(await body(url,request,headers)).data;
  if(mod?.id!==id)return null;
  let description='';
  if(full)try{description=JSON.parse(await body(url+'/description',request,headers)).data;}catch{}
  return normalizeCurseForge(mod,description);
}
export async function githubSourceDetails(repo,request=fetch,full=true){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo||'')||repo.split('/').some(x=>x==='.'||x==='..'))return null;
  if(full)try{
    const d=await addonDetails('https://github.com/'+repo,request);
    if(d.readme)return {...d,documentation:d.readme,images:images(d.images||[]),mediaSource:'GitHub'};
  }catch{}
  // The raw public README is independent of GitHub's REST rate quota.
  for(const name of ['README.md','readme.md','README','README.markdown']){
    try{
      const doc=await body('https://raw.githubusercontent.com/'+repo+'/HEAD/'+name,request,{},350*1024);
      const [owner,project]=repo.split('/');
      return {author:owner,documentation:doc.slice(0,24000),images:images(githubReadmeImages(doc,{owner,repo:project},'HEAD')),mediaSource:'GitHub'};
    }catch{}
  }
  return null;
}
export async function sourceDetails(args,{request=fetch,key=process.env.CREW_CURSEFORGE_API_KEY||process.env.CURSEFORGE_API_KEY||''}={}){
  const id=String(args.id||''),full=args.full===true,repo=String(args.repo||''),
    wago=wagoPath(args.wagoUrl),cfId=Number(args.curseforgeId);
  const cacheKey=JSON.stringify([id,full,repo,wago,cfId]);
  const old=cache.get(cacheKey);if(old&&Date.now()-old.at<30*60000)return old.value;
  const fallback=Object.hasOwn(staticMedia,id)?staticMedia[id]:{};
  const tasks=[];
  if(key&&Number.isSafeInteger(cfId)&&cfId>0)tasks.push(cfDetails(cfId,request,full,key));
  if(wago)tasks.push(wagoDetails('https://addons.wago.io'+wago,request,full));
  if(repo&&(full||!fallback.images?.length))tasks.push(githubSourceDetails(repo,request,full));
  const results=(await Promise.allSettled(tasks)).filter(x=>x.status==='fulfilled'&&x.value).map(x=>x.value);
  const preferred=results.find(x=>x.mediaSource==='CurseForge')||results.find(x=>x.mediaSource==='Wago');
  const gh=results.find(x=>x.mediaSource==='GitHub');
  const value={author:preferred?.author||fallback.author||gh?.author||'',description:preferred?.description||fallback.description||gh?.description||'',
    documentation:preferred?.documentation||fallback.documentation||gh?.documentation||'',
    icon:preferred?.icon||fallback.icon||null,image:fallback.image||null,
    images:images([...(fallback.images||[]),...results.flatMap(x=>x.images||[])]),
    mediaSource:preferred?.mediaSource||(fallback.images?.length?'CurseForge':gh?.mediaSource||'')};
  if(cache.size>=250)cache.delete(cache.keys().next().value);
  cache.set(cacheKey,{at:Date.now(),value});return value;
}
