// Separate, version-pinned client; never modifies the Tortoise installation.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import { publicCA, writePublicCA, ensureWindowsTrust } from './forever-trust.mjs';
import { ensureEngine } from './forever-engine.mjs';
import { parseForeverProgress } from './forever-progress.mjs';
import { foreverDiagnostic, safeDiagnostic } from './forever-diagnostics.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BUILD = '1.60.1.71309';
const OLD_ENGINE = path.join(HERE, '..', 'forever-engine', 'forever-downloader-71309.exe');
const CLIENT = fs.existsSync('D:\\WoWForever') ? 'D:\\WoWForever' :
  path.join(process.env.LOCALAPPDATA || process.cwd(), 'WoWForever');
const ACTIONS = new Set(['install', 'verify']);
const HOST = 'pl3.plugged.host';
let playing;
let playStatus = '';

function signIn(account, password) {
  const body = JSON.stringify({username: account, password});
  return new Promise((resolve, reject) => {
    const request = https.request({
      hostname: HOST, port: 35354, path: '/v1/forever/session', method: 'POST',
      ca: publicCA(), signal: AbortSignal.timeout(16000),
      headers: {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)}
    }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('error', reject);
      response.on('data', chunk => {
        text += chunk;
        if (text.length > 2048) response.destroy(new Error('Unexpected response from Forever realm.'));
      });
      response.on('end', () => {
        if (response.statusCode === 401) return reject(new Error('Crew login was refused.'));
        if (response.statusCode !== 200) return reject(new Error('Forever login is unavailable.'));
        try {
          const session = JSON.parse(text);
          if (session.ok !== true || session.email !== account.toLowerCase() + '@local' ||
              !/^[a-f0-9]{32}$/.test(session.password)) throw new Error();
          resolve(session);
        } catch { reject(new Error('Unexpected response from Forever realm.')); }
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}

export async function playForever(root, account, password) {
  if (!account || !password) throw new Error('Select your Crew account and enter its current password.');
  if (playing) throw new Error('Forever is already starting or running.');
  const status = foreverStatus(root);
  if (!status.executablePresent || status.installedBuild !== BUILD || status.running)
    throw new Error('Install or repair the pinned Forever client first.');
  playing = true;
  playStatus = 'Checking Crew sign-in…';
  try {
    const session = await signIn(account, password);
    const engine = await ensureEngine(root, {oldEngine: OLD_ENGINE, note: text => {playStatus = text;}});
    const dir = path.dirname(engine);
    const {ca} = writePublicCA(dir);
    playStatus = 'First Play only: approve the Windows certificate warning if shown.';
    await ensureWindowsTrust(dir);
    playStatus = 'Starting Forever...';
    const settings = path.join(CLIENT, '.everlake', 'realm.json');
    fs.mkdirSync(path.dirname(settings), {recursive:true});
    const temp = settings + '.tmp';
    fs.writeFileSync(temp, JSON.stringify({
      login_host: HOST, bnet_port: 35351, rest_port: 35352,
      email: session.email, ca_file: ca,
    }));
    fs.renameSync(temp, settings);
    const child = spawn(engine, ['play', '--dir', CLIENT], {
      env: {...process.env, EVERLAKE_PASSWORD: session.password},
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
    });
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', output => {
        if (/signed in, game account/i.test(output)) playStatus = 'Forever game account accepted.';
        if (/game started|patches in place/i.test(output)) playStatus = 'Forever client started.';
      });
    }
    child.once('exit', code => {
      playing = false;
      playStatus = code === 0 ? 'Forever client closed.' : 'Forever client did not start or exited with an error.';
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    return {started: true};
  } catch (error) {
    playing = false;
    playStatus = error.message;
    throw error;
  }
}
function paths(root) {
  const dir = path.join(root, 'forever');
  return {dir, log: path.join(dir, 'client-job.log'), state: path.join(dir, 'client-job.json'), lock: path.join(dir, 'client-job.lock')};
}
function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
function write(file, value) {
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value));
  fs.renameSync(temp, file);
}
function tail(file) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const bytes = Buffer.alloc(Math.min(size, 16000));
      fs.readSync(fd, bytes, 0, bytes.length, size - bytes.length);
      return bytes.toString('utf8').split(/\r?\n/).slice(-20).join('\n');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}
function progress(file) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const headSize = Math.min(size, 16384);
      const head = Buffer.alloc(headSize);
      fs.readSync(fd, head, 0, headSize, 0);
      if (size <= headSize) return parseForeverProgress(head.toString('utf8'));
      const start = Math.max(headSize, size - 262144);
      const rest = Buffer.alloc(size - start);
      fs.readSync(fd, rest, 0, rest.length, start);
      return parseForeverProgress(head.toString('utf8') + '\n' + rest.toString('utf8'));
    } finally { fs.closeSync(fd); }
  } catch { return parseForeverProgress(''); }
}
export function foreverStatus(root) {
  const p = paths(root);
  let job = read(p.state);
  const lock = read(p.lock);
  const running = alive(lock.pid);
  if (job.status === 'running' && !running) job = {...job, status: 'interrupted'};
  let installedBuild = null;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(CLIENT,'.everlake','install.json'),'utf8'));
    installedBuild = s.pin?.version ?? s.Pin?.version ?? null;
  } catch {}
  const log = tail(p.log);
  return {build: BUILD, directory: CLIENT, engineAvailable: true, installedBuild,
    executablePresent: fs.existsSync(path.join(CLIENT,'_forever_','Wow.exe')),
    running, job, progress: running ? progress(p.log) : null,
    log: safeDiagnostic(log), diagnostic: foreverDiagnostic(job, log, {build:BUILD,directory:CLIENT}),
    realmReady: true, playing: !!playing, playStatus};
}
export async function beginForeverJob(root, action) {
  if (!ACTIONS.has(action)) throw new Error('Unknown Forever client operation.');
  if (playing) throw new Error('Close Forever before downloading or repairing.');
  if (foreverStatus(root).running) return foreverStatus(root);
  const p = paths(root);
  fs.mkdirSync(p.dir,{recursive:true});
  // The worker owns the lock; Everlake also locks the client directory.
  const child = spawn(process.execPath,[fileURLToPath(import.meta.url),'worker',root,action],
    {detached:true,windowsHide:true,stdio:'ignore'});
  await new Promise((resolve,reject)=>{
    child.once('spawn',resolve);
    child.once('error',error=>{
      try {write(p.state,{action,status:'failed',error:'Could not start download worker: '+error.message,finished:new Date().toISOString()});} catch {}
      reject(error);
    });
  });
  child.unref();
  return {started:true,pid:child.pid,build:BUILD,directory:CLIENT};
}
async function worker(root, action) {
  if (!ACTIONS.has(action)) throw new Error('Invalid Forever operation.');
  const p=paths(root);
  fs.mkdirSync(p.dir,{recursive:true});
  let fd;
  try { fd=fs.openSync(p.lock,'wx'); }
  catch (e) {
    if (e.code!=='EEXIST') throw e;
    const old=read(p.lock);
    if (!old.pid || alive(old.pid)) return;
    fs.unlinkSync(p.lock);
    fd=fs.openSync(p.lock,'wx');
  }
  fs.writeFileSync(fd,JSON.stringify({pid:process.pid}));
  fs.closeSync(fd);
  const started=new Date().toISOString();
  const update=(status,extra={})=>write(p.state,{action,status,started,pid:process.pid,...extra});
  const out=fs.createWriteStream(p.log,{flags:'w'});
  try {
    update('running');
    fs.mkdirSync(CLIENT,{recursive:true});
    const engine=await ensureEngine(root,{oldEngine: OLD_ENGINE,note: text=>out.write(text+'\n')});
    const child=spawn(engine,[action,'--dir',CLIENT,'--jobs','8'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    child.stdout.pipe(out,{end:false});
    child.stderr.pipe(out,{end:false});
    const code=await new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.once('close',resolve);
    });
    update(code===0?'complete':'failed',{exitCode:code,finished:new Date().toISOString()});
  } catch(e) {
    out.write(String(e.message)+'\n');
    update('failed',{error:String(e.message),finished:new Date().toISOString()});
  } finally {
    await new Promise(resolve=>out.end(resolve));
    try { fs.unlinkSync(p.lock); } catch {}
  }
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url) && process.argv[2]==='worker')
  worker(process.argv[3],process.argv[4]).catch(()=>{process.exitCode=1;});
