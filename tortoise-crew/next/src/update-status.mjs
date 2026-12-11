import crypto from 'node:crypto';

const BASE = 'https://raw.githubusercontent.com/machomich123/OctoGuide-downloads/main/tortoise-crew/next/';
const METADATA = 'https://api.github.com/repos/machomich123/OctoGuide-downloads/contents/tortoise-crew/next/update.json';
const VERSION = /^\d+\.\d+\.\d+$/;

export async function launcherUpdateStatus(current, { request = fetch } = {}) {
  // The raw CDN can serve an old manifest even with a unique query. The
  // repository contents API returns the current file from the default branch.
  const nonce=crypto.randomBytes(8).toString('hex');
  let url = METADATA + '?ref=main&nonce=' + nonce;
  let response = await request(url, { cache: 'no-store',
    headers: { Accept: 'application/vnd.github.raw+json', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(10000) });
  if([403,429,503].includes(response.status)){
    url=BASE.replace('/main/tortoise-crew/','/refs/heads/main/tortoise-crew/')+'update.json?nonce='+nonce;
    response=await request(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});
  }
  if (!response.ok || response.url !== url)
    throw new Error('GitHub launcher update metadata unavailable.');
  if (Number(response.headers.get('content-length') || 0) > 8192)
    throw new Error('Unexpected update metadata size.');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8192) throw new Error('Unexpected update metadata size.');
    chunks.push(Buffer.from(chunk));
  }
  const release = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!VERSION.test(current) || !release || !VERSION.test(release.version || '') ||
      release.bundleUrl !== BASE + 'crew-next-' + release.version + '.zip' ||
      !/^[a-f0-9]{64}$/i.test(release.sha256 || ''))
    throw new Error('Invalid launcher update metadata.');
  const local = current.split('.').map(Number);
  const remote = release.version.split('.').map(Number);
  const difference = remote.findIndex((part, index) => part !== local[index]);
  const order = difference < 0 ? 0 : remote[difference] - local[difference];
  return { current, latest: release.version, available: order > 0, ahead: order < 0 };
}
