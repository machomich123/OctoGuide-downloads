// One-time migration for crew members who already installed the v1.0.13
// browser-based Node launcher. Thereafter bootstrap.mjs updates automatically.
// Download this source only from the canonical owner-controlled GitHub repo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const BASE = 'https://raw.githubusercontent.com/machomich123/OctoGuide-downloads/main/tortoise-crew/next/';
const DEFAULT_ROOT = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(),
  'AppData', 'Local'), 'TortoiseCrewNext');
let setupPhase = 'Initialization';
function phase(name) {
  setupPhase = name;
  console.log('Setup: ' + name);
}

async function getBytes(url, max) {
  const nonceTargets = ['update.json', 'bootstrap.mjs', 'src/safe-zip.mjs'];
  const freshSource = nonceTargets.some(item => {
    const prefix = BASE + item + '?nonce=';
    return url.startsWith(prefix) && /^[a-f0-9]{16}$/.test(url.slice(prefix.length));
  });
  if (!url.startsWith(BASE) || url.includes('#') || (url.includes('?') && !freshSource))
    throw new Error('Unexpected GitHub launcher URL.');
  const isManifest = url.startsWith(BASE + 'update.json?nonce=');
  let freshUrl = isManifest ?
    'https://api.github.com/repos/machomich123/OctoGuide-downloads/contents/tortoise-crew/next/update.json?ref=main&nonce=' + url.split('nonce=')[1] :
    url.replace('/main/tortoise-crew/', '/refs/heads/main/tortoise-crew/');
  let response = await fetch(freshUrl, { cache: 'no-store',
    headers: isManifest ? { Accept: 'application/vnd.github.raw+json', 'Cache-Control': 'no-cache' } : {},
    signal: AbortSignal.timeout(25000) });
  if(isManifest && [403,429,503].includes(response.status)){
    freshUrl=url.replace('/main/tortoise-crew/','/refs/heads/main/tortoise-crew/');
    response=await fetch(freshUrl,{cache:'no-store',signal:AbortSignal.timeout(25000)});
  }
  if (!response.ok || response.url !== freshUrl) throw new Error('Official GitHub resource unavailable.');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > max) throw new Error('Unexpectedly large launcher resource.');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function requireDigest(data, sha256) {
  if (!/^[a-f0-9]{64}$/i.test(sha256 || '') ||
      crypto.createHash('sha256').update(data).digest('hex').toLowerCase() !== sha256.toLowerCase())
    throw new Error('The downloaded launcher file failed SHA-256 verification.');
}

function assertManifest(update) {
  if (!update || !/^\d+\.\d+\.\d+$/.test(update.version || '') ||
      update.bundleUrl !== BASE + 'crew-next-' + update.version + '.zip' ||
      !/^[0-9a-f]{64}$/i.test(update.sha256 || '') ||
      !/^[0-9a-f]{64}$/i.test(update.bootstrapSha256 || '') ||
      !/^[0-9a-f]{64}$/i.test(update.extractorSha256 || ''))
    throw new Error('Official update metadata is incomplete.');
}

function locateShortcuts(root) {
  const command = '[Environment]::GetFolderPath("DesktopDirectory")';
  const desktop = execFileSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, encoding: 'utf8', timeout: 7000 }).trim();
  const start = path.join(process.env.APPDATA || path.join(os.homedir(),
    'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  return {
    desktop: path.join(desktop, 'Tortoise Crew Launcher.lnk'),
    start: path.join(start, 'Tortoise Crew Launcher.lnk'),
  };
}

async function closeOldNode(root) {
  const game = execFileSync('tasklist.exe',
    ['/FI', 'IMAGENAME eq WoW.exe', '/FO', 'CSV', '/NH'],
    { windowsHide: true, encoding: 'utf8', timeout: 5000 });
  if (/"WoW\.exe"/i.test(game)) throw new Error('Close WoW before upgrading the launcher.');
  const script = "$p=Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\";" +
    '$base=$env:CREW_NEXT_APP; ' +
    '$p|Where-Object { $_.CommandLine -and $_.CommandLine.Contains($base) -and ' +
    '$_.CommandLine.Contains("main.mjs") }|Select-Object -ExpandProperty ProcessId';
  const listed = execFileSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, encoding: 'utf8', timeout: 7000,
      env: { ...process.env, CREW_NEXT_APP: path.join(root, 'app', 'src') } });
  for (const raw of listed.trim().split(/\s+/)) {
    const pid = Number(raw);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
    try { process.kill(pid, 'SIGTERM'); } catch { }
  }
  await new Promise(resolve => setTimeout(resolve, 750));
}

export async function installOnce({
  root = DEFAULT_ROOT, download = getBytes, start = true, shortcuts,
} = {}) {
  if (process.platform !== 'win32') throw new Error('Tortoise Crew requires Windows.');
  const oldApp = path.join(root, 'app');
  const hadApp = fs.existsSync(oldApp);
  if (hadApp && !fs.existsSync(path.join(oldApp, 'src', 'main.mjs')))
    throw new Error('The existing launcher folder is incomplete. Nothing changed.');
  fs.mkdirSync(root, { recursive: true });
  phase('Downloading release metadata');
  const manifest = JSON.parse((await download(BASE + 'update.json?nonce=' +
    crypto.randomBytes(8).toString('hex'), 8192)).toString('utf8'));
  assertManifest(manifest);
  phase('Downloading launcher ' + manifest.version);
  const [zip, bootstrap, extractor] = await Promise.all([
    download(manifest.bundleUrl, 12 * 1024 * 1024),
    download(BASE + 'bootstrap.mjs?nonce=' + crypto.randomBytes(8).toString('hex'), 150 * 1024),
    download(BASE + 'src/safe-zip.mjs?nonce=' + crypto.randomBytes(8).toString('hex'), 100 * 1024),
  ]);
  phase('Verifying release checksums');
  requireDigest(zip, manifest.sha256);
  requireDigest(bootstrap, manifest.bootstrapSha256);
  requireDigest(extractor, manifest.extractorSha256);
  const stage = path.join(root, 'first-install-' + crypto.randomUUID());
  const loader = path.join(root, '.trusted-zip-' + crypto.randomUUID() + '.mjs');
  fs.mkdirSync(stage);
  fs.writeFileSync(loader, extractor, { mode: 0o600 });
  let previous = null, priorBootstrap = null, installedApp = false, changedBootstrap = false;
  let startedChild = null, browserReady = false, startupWarning = '';
  const shortcutBackups = [];
  const iconMarker = path.join(root, 'launcher-icon.json');
  const priorIconMarker = fs.existsSync(iconMarker) ? fs.readFileSync(iconMarker) : null;
  const bootstrapPath = path.join(root, 'bootstrap.mjs');
  const links = shortcuts || locateShortcuts(root);
  try {
    phase('Extracting and testing launcher');
    const { unpackZip } = await import(pathToFileURL(loader).href);
    unpackZip(zip, stage, { maxFiles: 90, maxBytes: 7 * 1024 * 1024,
      extensions: new Set(['.mjs', '.js', '.json', '.html', '.css']) });
    const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8'));
    if (pkg.version !== manifest.version || !fs.existsSync(path.join(stage, 'src', 'hidden-start.mjs')))
      throw new Error('The new launcher bundle is incomplete.');
    const env = { ...process.env,
      CREW_NEXT_DATA_DIR: path.join(stage, '.probe-data'),
      CREW_LEGACY_DATA_DIR: path.join(stage, '.probe-legacy') };
    const test = execFileSync(process.execPath, [path.join(stage, 'src', 'main.mjs'), '--health-probe'],
      { env, windowsHide: true, encoding: 'utf8', timeout: 18000 });
    if (!test.includes('CREW_NEXT_PROBE_OK')) throw new Error('Updated app failed its probe.');
    fs.rmSync(env.CREW_NEXT_DATA_DIR, { recursive: true, force: true });
    const ico = path.join(oldApp, 'crew.ico');
    if (fs.existsSync(ico)) fs.copyFileSync(ico, path.join(stage, 'crew.ico'));
    phase('Closing old launcher and preparing backup');
    if (start) await closeOldNode(root);
    const backups = path.join(root, 'backups');
    fs.mkdirSync(backups, { recursive: true });
    if (hadApp) {
      const backup = path.join(backups, 'app-before-onboarding-' + Date.now());
      fs.renameSync(oldApp, backup);
      previous = backup;
    }
    fs.renameSync(stage, oldApp);
    installedApp = true;
    if (fs.existsSync(bootstrapPath)) {
      priorBootstrap = bootstrapPath + '.previous-' + Date.now();
      fs.copyFileSync(bootstrapPath, priorBootstrap);
    }
    fs.writeFileSync(bootstrapPath, bootstrap);
    changedBootstrap = true;
    const { installHiddenShortcuts } = await import(
      pathToFileURL(path.join(oldApp, 'src', 'hidden-start.mjs')).href);
    // Use the selected icon immediately on the actual Windows Known Folder
    // desktop (including OneDrive). Startup must not recreate a second link
    // under a guessed C:\Users\name\Desktop path.
    let icon = path.join(oldApp, 'crew.ico'), iconHash = null;
    const artwork = path.join(oldApp, 'src', 'launcher-icon.mjs');
    if (fs.existsSync(artwork)) {
      const { materializeLauncherIcon, ICON_SHA256 } = await import(pathToFileURL(artwork).href);
      icon = materializeLauncherIcon(oldApp);iconHash = ICON_SHA256;
    }
    for (const [name, target] of [['desktop', links.desktop], ['start', links.start]]) {
      const backup = path.join(backups, 'shortcut-before-onboarding-' + crypto.randomUUID() + '-' + name + '.lnk');
      if (fs.existsSync(target)) { fs.copyFileSync(target, backup);shortcutBackups.push({ target, backup }); }
      else shortcutBackups.push({ target, backup: null });
    }
    phase('Installing desktop and Start Menu shortcuts');
    const result = installHiddenShortcuts({
      root, app: oldApp, node: process.execPath, shortcuts: links, icon,
    });
    if (iconHash) fs.writeFileSync(iconMarker,
      JSON.stringify({ sha256: iconHash, installedUtc: new Date().toISOString() }), { mode: 0o600 });
    if (start) {
      phase('Finding existing Turtle WoW client');
      const legacy = path.join(path.dirname(root), 'TortoiseCrewLauncher');
      try {
        const { discoverAndSaveClient } = await import(
          pathToFileURL(path.join(oldApp, 'src', 'client-discovery.mjs')).href);
        console.log(discoverAndSaveClient(root, legacy) ? 'Existing Turtle client located.' :
          'No verified client found; select WoW.exe in Settings.');
      }
      catch { console.log('Client detection unavailable; select WoW.exe in Settings.'); }
      const proof = path.join(root, 'startup-proof.json');
      if (fs.existsSync(proof)) fs.unlinkSync(proof);
      // The old setup launched through WScript, then assumed that a browser
      // acknowledgement was proof of installation. Start the verified backend
      // directly so WScript, CDN delays and first-run browser UI cannot hide it.
      const startupLog = path.join(root, 'setup-startup.log');
      phase('Starting and checking local launcher backend');
      const fd = fs.openSync(startupLog, 'w');
      try {
        startedChild = spawn(process.execPath, [path.join(oldApp, 'src', 'main.mjs'), '--no-browser'],
          { cwd: root, detached: true, stdio: ['ignore', fd, fd], windowsHide: true,
            env: {...process.env, CREW_NEXT_DATA_DIR:root, CREW_LEGACY_DATA_DIR:legacy} });
        await new Promise((resolve, reject) => {
          startedChild.once('spawn', resolve);
          startedChild.once('error', reject);
        });
        startedChild.unref();
      } finally { fs.closeSync(fd); }
      const sessionFile = path.join(root, 'session.json');
      let session;
      for (let i = 0; i < 100; i++) {
        try {
          const candidate = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
          if (candidate.pid === startedChild.pid && /^http:\/\/127\.0\.0\.1:\d+\/\?key=[a-f0-9]{64}$/.test(candidate.url)) {
            const response = await fetch(candidate.url, {signal:AbortSignal.timeout(1500)});
            if (response.ok && (await response.text()).includes('Tortoise Crew')) {session=candidate;break;}
          }
        } catch { /* The backend may still be starting. */ }
        if (startedChild.exitCode !== null) break;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      if (!session) {
        const detail = fs.readFileSync(startupLog,'utf8').trim().slice(-800);
        throw new Error('Launcher backend failed to start. ' + (detail || 'See setup-startup.log in TortoiseCrewNext.'));
      }
      // Opening the desktop window is separate from installing the backend.
      const { openDesktopApp } = await import(pathToFileURL(path.join(oldApp,'src','desktop-window.mjs')).href);
      phase('Opening desktop browser window');
      try {
        await openDesktopApp(session.url, root);
        for (let i = 0; i < 150; i++) {
          try {
            const p = JSON.parse(fs.readFileSync(proof,'utf8'));
            if (p.pid === startedChild.pid && p.browserLoadedUtc) {browserReady=true;break;}
          } catch { /* Wait for the browser to load. */ }
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      } catch (error) { startupWarning = error.message; }
      if (!browserReady) {
        startupWarning = 'Launcher installed and backend verified, but the browser window did not acknowledge startup. ' +
          (startupWarning || 'Open the new desktop shortcut again. If necessary use the recovery shortcut.');
        const { nativeShortcut } = await import(pathToFileURL(path.join(oldApp,'src','migrate.mjs')).href);
        try {nativeShortcut(path.join(path.dirname(links.desktop),'Tortoise Crew Recovery.lnk'),
          process.execPath, bootstrapPath, root, icon);} catch {}
      }
    }
    return { installed: manifest.version, shortcuts: links, backup: previous, browserReady, startupWarning };
  } catch (error) {
    if (startedChild && startedChild.exitCode === null) {
      try { startedChild.kill(); } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (installedApp || previous) {
      if (installedApp && fs.existsSync(oldApp)) {
        const failed = path.join(root, 'backups', 'failed-first-install-' + Date.now());
        fs.renameSync(oldApp, failed);
      }
      if (previous && fs.existsSync(previous)) fs.renameSync(previous, oldApp);
      if (priorBootstrap && fs.existsSync(priorBootstrap))
        fs.copyFileSync(priorBootstrap, bootstrapPath);
      else if (changedBootstrap && fs.existsSync(bootstrapPath)) fs.unlinkSync(bootstrapPath);
      for (const { target, backup } of shortcutBackups) {
        if (backup) fs.copyFileSync(backup, target);
        else if (fs.existsSync(target)) fs.unlinkSync(target);
      }
      if (priorIconMarker) fs.writeFileSync(iconMarker, priorIconMarker);
      else if (fs.existsSync(iconMarker)) fs.unlinkSync(iconMarker);
    }
    throw error;
  } finally {
    try { fs.unlinkSync(loader); } catch { }
    if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  installOnce().then(result => console.log('Tortoise Crew updated:', result.installed,
    result.startupWarning || 'Desktop app ready.')).catch(error => { console.error('Crew install failed at: ' + setupPhase +
      '\n' + (error.stack || error.message) + (error.cause ? '\nCause: ' + error.cause : ''));
    process.exitCode = 1; });
}
