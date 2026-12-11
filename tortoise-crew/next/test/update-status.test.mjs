import test from 'node:test';
import assert from 'node:assert/strict';
import { launcherUpdateStatus } from '../src/update-status.mjs';

const base = 'https://raw.githubusercontent.com/machomich123/OctoGuide-downloads/main/tortoise-crew/next/';
const manifest = version => ({ version, bundleUrl: base + 'crew-next-' + version + '.zip',
  sha256: 'a'.repeat(64) });
function reply(url, payload, status = 200) {
  const response = new Response(JSON.stringify(payload), { status });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}
test('each manual update check fetches a fresh manifest and compares numeric versions', async () => {
  const urls = [];
  const request = async (url, options) => {
    urls.push(url);
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Accept, 'application/vnd.github.raw+json');
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/machomich123\/OctoGuide-downloads\/contents\/tortoise-crew\/next\/update\.json\?ref=main&nonce=[a-f0-9]{16}$/);
    return reply(url, manifest('0.5.10'));
  };
  assert.deepEqual(await launcherUpdateStatus('0.5.4', { request }),
    { current: '0.5.4', latest: '0.5.10', available: true, ahead: false });
  assert.deepEqual(await launcherUpdateStatus('0.5.10', { request }),
    { current: '0.5.10', latest: '0.5.10', available: false, ahead: false });
  assert.deepEqual(await launcherUpdateStatus('0.6.0', { request }),
    { current: '0.6.0', latest: '0.5.10', available: false, ahead: true });
  assert.equal(new Set(urls).size, 3);
});
test('invalid, unavailable or redirected metadata never reports up to date', async () => {
  for (const request of [
    async url => reply(url, {}, 503),
    async url => reply(url, { ...manifest('0.5.4'), sha256: 'wrong' }),
    async () => reply('https://example.test/update.json', manifest('0.5.4')),
  ]) await assert.rejects(launcherUpdateStatus('0.5.4', { request }));
});
test('rate limited API uses explicit raw branch manifest and validates release',async()=>{
  const urls=[];
  const request=async url=>{
    urls.push(url);
    return url.includes('api.github.com')?reply(url,{},403):reply(url,manifest('0.6.2'));
  };
  assert.equal((await launcherUpdateStatus('0.6.0',{request})).latest,'0.6.2');
  assert.match(urls[1],/refs\/heads\/main\/tortoise-crew\/next\/update\.json/);
});
