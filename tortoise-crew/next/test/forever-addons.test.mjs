import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { foreverToc, foreverLibrary, installForeverZip, removeForeverPackage, rollbackForever, importForeverRelease,
  applyForeverGraphics, restoreForeverGraphics } from '../src/forever-addons.mjs';

// Minimal uncompressed ZIP fixture; the production extractor validates paths,
// declared size and supported compression. No external ZIP tool is required.
function zip(files){
  const local=[],central=[];let offset=0;
  for(const [name,value] of Object.entries(files)){
    const n=Buffer.from(name),b=Buffer.from(value),l=Buffer.alloc(30),c=Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(20,4);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);
    c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
    local.push(l,n,b);central.push(c,n);offset+=l.length+n.length+b.length;
  }
  const end=Buffer.alloc(22),dir=Buffer.concat(central);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,dir,end]);
}
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'forever-addons-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const g=path.join(root,'_forever_');fs.mkdirSync(path.join(g,'WTF'),{recursive:true});
  fs.writeFileSync(path.join(g,'Wow.exe'),'fixture');
  fs.writeFileSync(path.join(g,'WTF','SavedVariables.lua'),'keep');
  return g;
}
const make=(version,iface='16001')=>zip({'Sample/Sample.toc':'## Interface: '+iface+'\n## Version: '+version+'\nCode.lua','Sample/Code.lua':'-- '+version,'Sample/evil.exe':'ignored'});
test('Forever TOC supports multiple numbers, suffixes and empty dependency lines',()=>{
  const m=foreverToc('## Interface: 120100, 16001\r\n## Dependencies:\r\n## OptionalDeps: LibStub\r\n## Version: 1.2\r\n');
  assert.equal(m.compatible,true);assert.deepEqual(m.required,[]);assert.equal(m.version,'1.2');
  assert.equal(foreverToc('## Interface: 11200').compatible,false);
});
test('install, update, rollback and remove affect only managed Forever folders',t=>{
  const g=fixture(t),file=path.join(g,'Interface','AddOns','Sample','Code.lua');
  installForeverZip(g,make('1'),{id:'sample',version:'1'});
  assert.equal(fs.readFileSync(file,'utf8'),'-- 1');
  assert.equal(fs.existsSync(path.join(path.dirname(file),'evil.exe')),false);
  installForeverZip(g,make('2'),{id:'sample',version:'2'});
  assert.equal(fs.readFileSync(file,'utf8'),'-- 2');
  rollbackForever(g);assert.equal(fs.readFileSync(file,'utf8'),'-- 1');
  removeForeverPackage(g,'sample');assert.equal(fs.existsSync(file),false);
  rollbackForever(g);assert.equal(fs.readFileSync(file,'utf8'),'-- 1');
  assert.equal(fs.readFileSync(path.join(g,'WTF','SavedVariables.lua'),'utf8'),'keep');
});
test('unmanaged or modified files and wrong interface are never overwritten',t=>{
  const g=fixture(t);
  assert.throws(()=>installForeverZip(g,make('1','11200')),/Incompatible/);
  assert.throws(()=>installForeverZip(g,make('1'),{guard:()=>true}),/Close WoW/);
  const addon=path.join(g,'Interface','AddOns','Sample');fs.mkdirSync(addon,{recursive:true});
  fs.writeFileSync(path.join(addon,'Sample.toc'),'## Interface: 16001');
  assert.throws(()=>installForeverZip(g,make('1'),{id:'sample'}),/unmanaged/);
  fs.rmSync(addon,{recursive:true});
  installForeverZip(g,make('1'),{id:'sample'});
  fs.appendFileSync(path.join(addon,'Code.lua'),' custom');
  assert.throws(()=>removeForeverPackage(g,'sample'),/modified/);
  assert.equal(foreverLibrary(g).installed.length,1);
});
test('flavor TOC takes precedence and bundled dependencies are discovered',t=>{
  const g=fixture(t);
  const archive=zip({'One/One.toc':'## Interface: 120100','One/One_Forever.toc':'## Interface: 16001\n## RequiredDeps: Two','Two/Two.toc':'## Interface: 16001'});
  const r=installForeverZip(g,archive,{id:'bundle'});
  assert.equal(r.installed.find(x=>x.name==='One').toc,'One_Forever.toc');assert.deepEqual(r.missing,[]);
});
test('unsafe Windows ZIP names are rejected before touching installed files',t=>{
  const g=fixture(t);
  assert.throws(()=>installForeverZip(g,zip({'Sample/Sample.toc':'## Interface: 16001','Sample/NUL.lua':'bad'})),/Unsafe ZIP/);
  assert.equal(foreverLibrary(g).installed.length,0);
});
test('custom GitHub ZIP import uses original stable release metadata and checks bytes',async t=>{
  const g=fixture(t),bytes=make('1');
  const url='https://github.com/author/repo/releases/download/v1/Sample.zip';
  const request=async u=>u.startsWith('https://api.github.com/')?
    new Response(JSON.stringify([{tag_name:'v1',draft:false,prerelease:false,assets:[{browser_download_url:url,size:bytes.length}]}])):
    new Response(bytes);
  await importForeverRelease(g,url,()=>false,{request});
  assert.equal(foreverLibrary(g).installed[0].name,'Sample');
  await assert.rejects(importForeverRelease(g,'https://example.com/addon.zip',()=>false,{request}),/Only original/);
});
test('graphics presets restore owned values without deleting unrelated config changes',t=>{
  const g=fixture(t),file=path.join(g,'WTF','Config.wtf');
  fs.writeFileSync(file,'SET graphicsQuality "7"\r\nSET soundVolume "0.6"\r\n');
  applyForeverGraphics(g,'quiet');
  assert.match(fs.readFileSync(file,'utf8'),/SET graphicsQuality "3"/);
  fs.appendFileSync(file,'SET Sound_EnableMusic "0"\r\n');
  restoreForeverGraphics(g);
  const result=fs.readFileSync(file,'utf8');
  assert.match(result,/graphicsQuality "7"/);assert.match(result,/soundVolume "0.6"/);assert.match(result,/Sound_EnableMusic "0"/);
  assert.doesNotMatch(result,/maxFPS/);
});
