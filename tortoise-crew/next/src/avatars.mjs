import path from 'node:path';
import { ACCOUNTS, readJson, writeJsonAtomic } from './config.mjs';

const defaults = { MICHAEL: 10, JAYKE: 0, BERNARD: 3, AUGUST: 4 };
const filename = root => path.join(root, 'avatar-preferences.json');
const valid = value => Number.isInteger(value) && value >= 0 && value < 16;

export function avatars(root) {
  const stored = readJson(filename(root), {});
  return Object.fromEntries(ACCOUNTS.map(account =>
    [account, valid(stored?.[account]) ? stored[account] : defaults[account] ?? 0]));
}

export function setAvatar(root, account, index) {
  if (!ACCOUNTS.includes(account) || !valid(index)) throw new Error('Invalid avatar selection.');
  const values = avatars(root);
  values[account] = index;
  writeJsonAtomic(filename(root), values);
  return values;
}

export function cacheSharedAvatars(root, remote) {
  if (!remote || !ACCOUNTS.every(account => valid(remote[account])))
    throw new Error('Invalid shared avatar data.');
  const values = Object.fromEntries(ACCOUNTS.map(account => [account, remote[account]]));
  try { writeJsonAtomic(filename(root), values); } catch {}
  return values;
}
