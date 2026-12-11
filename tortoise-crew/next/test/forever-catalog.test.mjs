import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHub,normalizeHubList} from '../src/forever-hub.mjs';
import {normalizeOpenCatalog,openSnapshot} from '../src/forever-open-catalog.mjs';
import {selectIndexAsset} from '../src/forever-addons.mjs';
const release={tag_name:'v1',published_at:'2026-12-10T12:00:00Z',prerelease:false,
  game_versions:[{game_type:'forever',interface:'16001',title:'Example'}],
  download_url:'https://github.com/Author/Example/releases/download/v1/Example.zip',
  previews:[{preview_type:'image',url:'https://raw.githubusercontent.com/Author/Example/main/preview.png'}]};
test('Hub rejects non-Forever metadata and non-author downloads; filters badge images',()=>{
  const record={id:42,repository:'https://github.com/Author/Example',repository_name:'Example',description:'<p>Example addon</p><img src="https://img.shields.io/badge/test.svg">',releases:[release]};
  const item=normalizeHub(record);assert.equal(item.mode,'hub');assert.equal(item.images.length,1);
  assert.equal(normalizeHub({...record,releases:[{...release,game_versions:[{game_type:'retail',interface:'120100'}]}]}),null);
  assert.equal(normalizeHub({...record,releases:[{...release,download_url:'https://evil.example/Example.zip'}]}).mode,'manual');
  assert.equal(normalizeHubList({addons:[record],recent:[record]}).length,1);
});
test('open catalog is filtered by actual Forever edition; links and icon paths are constrained',()=>{
  const record={id:'example',name:'Example',summary:'Test',sources:[{type:'github',repo:'Author/Example'}],folders:['Example'],editions:{forever:{interface:'16001',upToDate:true}},icon:'https://evil.example/icon.png'};
  const data=normalizeOpenCatalog({tagList:[],addons:[record,{...record,id:'wrong',editions:{forever:{interface:'11200',upToDate:true}}}]});
  assert.equal(data.length,1);assert.equal(data[0].mode,'index');assert.equal(data[0].icon,null);
  assert.equal(data[0].url,'https://github.com/Author/Example');
  assert(openSnapshot().length>=1000);
});
test('indexed package selection rejects ambiguous, old and non-author assets',()=>{
  const item={repo:'Author/Example',updated:'2026-12-10'};
  const asset=(name)=>({name,size:100,browser_download_url:'https://github.com/Author/Example/releases/download/v1/'+name});
  const r={tag_name:'v1',published_at:'2026-12-10T12:00:00Z',assets:[asset('Example-retail.zip'),asset('Example-forever.zip')]};
  assert.match(selectIndexAsset([r],item).url,/forever\.zip$/);
  assert.throws(()=>selectIndexAsset([{...r,assets:[asset('one.zip'),asset('two.zip')]}],item),/No unambiguous/);
  assert.throws(()=>selectIndexAsset([{...r,published_at:'2026-11-10T12:00:00Z'}],item),/No unambiguous/);
  assert.throws(()=>selectIndexAsset([{...r,assets:[{...asset('Example-forever.zip'),browser_download_url:'https://example.com/example.zip'}]}],item),/No unambiguous/);
});
