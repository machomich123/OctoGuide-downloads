import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, readJson, writeJsonAtomic, validateGameExe } from './config.mjs';

export function findTurtleClient({ root, legacy, home = process.env.USERPROFILE || '',
  drives = ['C:', 'D:', 'E:', 'F:', 'G:', 'H:'].map(d => d + path.sep),
  verify = validateGameExe } = {}) {
  const settings = loadSettings(root, legacy);
  const previous = readJson(path.join(legacy, 'settings.json'), {});
  const seen = new Set();
  function valid(candidate) {
    if (!candidate || typeof candidate !== 'string' || !path.isAbsolute(candidate)) return '';
    const key = candidate.toLowerCase();
    if (seen.has(key)) return '';
    seen.add(key);
    try { verify(candidate); return candidate; } catch { return ''; }
  }
  for (const saved of [settings.wowPath, previous.WowPath, previous.wowPath]) {
    const result = valid(saved);
    if (result) return result;
  }
  const names = ['Turtle WoW', 'TurtleWoW', 'Tortoise WoW', 'TortoiseWoW',
    'client-turtle', 'client-octo', 'OctoWoW', 'WoW', 'World of Warcraft', 'Games'];
  const bases = [home, path.join(home, 'Desktop'), path.join(home, 'Downloads'),
    path.join(home, 'Documents'), process.env.OneDrive, ...drives].filter(Boolean);
  for (const base of bases) for (const name of names) {
    const result = valid(path.join(base, name, 'WoW.exe'));
    if (result) return result;
  }
  // Search only common game/download roots and game-like folders on drives.
  // Do not traverse junctions, system directories or entire disks.
  const queue = bases.filter(base => !drives.includes(base)).map(dir => [dir, 0]);
  for (const drive of drives) for (const name of names) queue.push([path.join(drive, name), 0]);
  let count = 0;
  while (queue.length && count++ < 1800) {
    const [dir, depth] = queue.shift();
    try {
      if (fs.lstatSync(dir).isSymbolicLink()) continue;
      const result = valid(path.join(dir, 'WoW.exe'));
      if (result) return result;
      if (depth < 3) for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.isSymbolicLink() &&
            !/^(appdata|windows|program files.*|node_modules|\.git|\$recycle.bin|system volume information)$/i.test(entry.name))
          queue.push([path.join(dir, entry.name), depth + 1]);
      }
    } catch { /* Missing or inaccessible folder. */ }
  }
  return '';
}

export function discoverAndSaveClient(root, legacy, options = {}) {
  const found = findTurtleClient({ root, legacy, ...options });
  if (!found) return '';
  const file = path.join(root, 'settings.json');
  const current = readJson(file, {});
  if (current.wowPath !== found)
    writeJsonAtomic(file, { ...current, wowPath: found });
  return found;
}
