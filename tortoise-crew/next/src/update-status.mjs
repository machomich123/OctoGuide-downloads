import crypto from 'node:crypto';

const BASE = 'https://raw.githubusercontent.com/machomich123/OctoGuide-downloads/main/tortoise-crew/next/';
const VERSION = /^\d+\.\d+\.\d+$/;

export async function launcherUpdateStatus(current, { request = fetch } = {}) {
  // GitHub's CDN can serve an older manifest for five minutes, even when the
  // local fetch cache is disabled. Match the startup updater's fresh URL.
  const url = BASE + 'update.json?nonce=' + crypto.randomBytes(8).toString('hex');
  const response = await request(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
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
