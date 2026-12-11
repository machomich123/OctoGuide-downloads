import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedImageUrl,imageData} from '../src/addon-details.mjs';
import {sourceMedia,sourceDetails,normalizeCurseForge,normalizeWago,githubSourceDetails} from '../src/forever-source-details.mjs';
const preview='https://media.forgecdn.net/attachments/12/34/screen.png';
const icon='https://cdn.wago.io/thumbnails/icon.png';
test('all curated CurseForge records have meaningful descriptions and real source media references',()=>{
  const rows=Object.values(sourceMedia());
  assert.equal(rows.length,13);
  for(const a of rows){
    assert(a.description.length>30);assert(a.documentation.length>50);assert(a.curseforgeId>0);
    assert(allowedImageUrl(a.images?.[0]||a.icon));
  }
});
test('CurseForge and Wago normalization only accepts approved image sources',()=>{
  const cf=normalizeCurseForge({summary:'Example',authors:[{name:'Author'}],logo:{url:preview},screenshots:[{url:preview},{url:'https://evil.example/x.png'}]},'<h2>Features</h2><p>Example <script>alert(1)</script></p>');
  assert.deepEqual(cf.images,[preview]);assert.match(cf.documentation,/## Features/);assert.doesNotMatch(cf.documentation,/alert/);
  const w=normalizeWago({addon:{summary:'Example',thumbnail_image:icon},description:'## Features',metadata:{owner:'Author'}});
  assert.equal(w.icon,icon);assert.equal(w.documentation,'## Features');
  assert.equal(normalizeWago({addon:{is_hidden_from_external:true}}),null);
  assert.equal(allowedImageUrl('https://media.forgecdn.net.evil.example/x.png'),null);
});
test('missing CurseForge key preserves static media without trying private endpoints',async()=>{
  const d=await sourceDetails({id:'auctionator',curseforgeId:6124,full:true},{key:'',request:async()=>{throw Error('Unexpected network');}});
  assert.equal(d.mediaSource,'CurseForge');assert.equal(d.images.length,2);assert.match(d.documentation,/Auction tools/);
});
test('GitHub REST rate limit falls back to public raw README and screenshots',async()=>{
  const calls=[];
  const d=await githubSourceDetails('Author/Addon',async url=>{
    calls.push(url);
    return url.includes('api.github.com')?new Response('',{status:403}):new Response('# Example\n![Preview](screenshots/demo.png)');
  });
  assert.equal(d.mediaSource,'GitHub');assert.match(d.documentation,/Example/);
  assert.equal(d.images[0],'https://raw.githubusercontent.com/Author/Addon/HEAD/screenshots/demo.png');
  assert(calls.some(x=>x.includes('/HEAD/README.md')));
});
test('authorized CurseForge API only sends key to official endpoints',async()=>{
  const calls=[];
  const d=await sourceDetails({id:'test-cf',curseforgeId:42,full:true},{key:'fixture',request:async(url,options)=>{
    calls.push(url);assert.equal(options.headers['x-api-key'],'fixture');assert.equal(options.redirect,'error');
    return new Response(JSON.stringify({data:url.endsWith('/description')?'<p>Full text</p>':{id:42,summary:'Summary',screenshots:[{url:preview}]}}));
  }});
  assert.deepEqual(calls,['https://api.curseforge.com/v1/mods/42','https://api.curseforge.com/v1/mods/42/description']);
  assert.equal(d.documentation,'Full text');assert.deepEqual(d.images,[preview]);
});
