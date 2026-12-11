import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

// Chromium's app mode creates a dedicated window without tabs or an address bar.
// This is not a native Win32 UI; it uses the installed, Windows-managed browser.
// Prefer a dedicated app window; a local browser tab is the recovery fallback.
export function browserCandidates(env = process.env) {
  const pf86 = env['ProgramFiles(x86)'] || '';
  const pf = env.ProgramFiles || '';
  const local = env.LOCALAPPDATA || '';
  return [
    ['Microsoft Edge', path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe')],
    ['Microsoft Edge', path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')],
    ['Microsoft Edge', path.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe')],
    ['Google Chrome', path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe')],
    ['Google Chrome', path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe')],
    ['Google Chrome', path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe')],
    ['Brave', path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')],
    ['Brave', path.join(pf86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')],
    ['Brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')],
    ['Vivaldi', path.join(pf, 'Vivaldi', 'Application', 'vivaldi.exe')],
    ['Vivaldi', path.join(local, 'Vivaldi', 'Application', 'vivaldi.exe')],
  ].filter(([, exe]) => path.isAbsolute(exe));
}

function registeredBrowsers(env) {
  const reg = path.join(env.SystemRoot || 'C:\\Windows','System32','reg.exe');
  const results = [];
  for (const [name, exe] of [['Microsoft Edge','msedge.exe'],['Google Chrome','chrome.exe'],
    ['Brave','brave.exe'],['Vivaldi','vivaldi.exe']]) {
    for (const hive of ['HKCU','HKLM']) {
      try {
        const raw = execFileSync(reg,['query',hive+'\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\'+exe,'/ve'],
          {encoding:'utf8',windowsHide:true,timeout:1200,stdio:['ignore','pipe','ignore']});
        const value = raw.match(/REG_(?:EXPAND_)?SZ\s+([^\r\n]+)/)?.[1]?.trim().replace(/^"|"$/g,'');
        if (value && path.isAbsolute(value) && path.basename(value).toLowerCase() === exe && fs.existsSync(value))
          results.push({name,exe:value});
      } catch {}
    }
  }
  return results;
}

export function selectAppBrowser(env = process.env, exists = fs.existsSync) {
  for (const [name, exe] of browserCandidates(env)) {
    if (exists(exe)) return { name, exe };
  }
  throw new Error(
    'Tortoise Crew needs Microsoft Edge or Google Chrome to open its dedicated app window. ' +
    'Install Edge and try the desktop shortcut again.'
  );
}

export function desktopAppArguments(url, dataRoot) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' ||
      !/^\d+$/.test(parsed.port) || parsed.pathname !== '/' ||
      !/^[a-f0-9]{64}$/.test(parsed.searchParams.get('key') || '') ||
      !path.isAbsolute(dataRoot)) {
    throw new Error('Refusing to open an unexpected desktop app URL.');
  }
  // An isolated profile keeps the app independent of the default browser and
  // avoids modifying the user's normal Edge/Chrome profile or open tabs.
  return [
    '--app=' + url,
    '--user-data-dir=' + path.join(dataRoot, 'desktop-window-profile'),
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1100,760',
  ];
}

async function launch(exe,args,spawnProcess) {
  const child = spawnProcess(exe,args,{detached:true,stdio:'ignore',windowsHide:false});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
  child.unref();
}

export async function openDesktopApp(url, dataRoot, env = process.env, {
  findRegistered = registeredBrowsers, exists = fs.existsSync, spawnProcess = spawn,
} = {}) {
  const args = desktopAppArguments(url, dataRoot);
  // A fixed profile is reused across launches. No web download or installation
  // of another executable is necessary, and no Windows security setting changes.
  fs.mkdirSync(path.join(dataRoot, 'desktop-window-profile'), { recursive: true });
  let choices = browserCandidates(env).filter(([,exe])=>exists(exe)).map(([name,exe])=>({name,exe}));
  if (!choices.length) choices = findRegistered(env);
  for (const browser of choices) {
    try { await launch(browser.exe,args,spawnProcess); return browser.name; } catch {}
  }
  // Do not install another browser or alter Windows defaults. The validated
  // loopback URL is passed as one argument, never through a command shell.
  const explorer = path.join(env.WINDIR || env.SystemRoot || 'C:\\Windows','explorer.exe');
  try {await launch(explorer,[url],spawnProcess);return 'default browser (recovery tab)';}
  catch {throw new Error('No supported desktop browser could be started, including the Windows default browser. Check that a browser is installed and set as default.');}
}
