// The existing small-bundle updater cannot contain an EXE. Fetch a fixed,
// SHA-256-pinned GPL engine only on explicit Install / Play, never on startup.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const ENGINE_SHA256 = '66752a02cb6271afde97500da4ba4488af921cd8ac6b178d012d4508a0ccddfa';
export const ENGINE_URL = 'https://raw.githubusercontent.com/machomich123/OctoGuide-downloads/main/tortoise-crew/next/forever-engine/forever-downloader-71309.exe';
export const ENGINE_BYTES = 13950464;
export function enginePath(root) { return path.join(root, 'forever', 'engine', 'forever-downloader-71309.exe'); }
export function verifyEngine(file) {
  try { return fs.statSync(file).size === ENGINE_BYTES && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === ENGINE_SHA256; }
  catch { return false; }
}
export async function ensureEngine(root, {fetcher = fetch, oldEngine, note = () => {}} = {}) {
  const dest = enginePath(root);
  if (verifyEngine(dest)) return dest;
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  const temp = dest + '.' + crypto.randomUUID() + '.tmp';
  try {
    if (oldEngine && verifyEngine(oldEngine)) fs.copyFileSync(oldEngine, temp);
    else {
      note('Downloading pinned Forever launcher engine...');
      const response = await fetcher(ENGINE_URL, {redirect:'error', signal:AbortSignal.timeout(120000)});
      if (!response.ok || !response.body || Number(response.headers.get('content-length') || 0) > ENGINE_BYTES) throw new Error('Forever engine download failed.');
      const fd = fs.openSync(temp, 'wx');
      try {
        let bytes = 0;
        for await (const chunk of response.body) {
          bytes += chunk.length;
          if (bytes > ENGINE_BYTES) throw new Error('Unexpected Forever engine size.');
          fs.writeFileSync(fd, chunk);
        }
      } finally { fs.closeSync(fd); }
    }
    if (!verifyEngine(temp)) throw new Error('Forever engine integrity check failed; nothing was executed.');
    fs.renameSync(temp, dest);
    return dest;
  } finally { try { fs.unlinkSync(temp); } catch {} }
}
