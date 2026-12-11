import path from 'node:path';
import { ACCOUNTS, readJson, writeJsonAtomic } from './config.mjs';

const file = root => path.join(root, 'presence-cache.json');
export function normalizePresence(raw) {
  return Object.fromEntries(ACCOUNTS.map(account => {
    const value = raw?.[account];
    return [account, value === true || value?.online === true];
  }));
}
export function readPresenceCache(root) {
  try {
    const value = readJson(file(root), null);
    if (!value || !Number.isFinite(value.checkedAt) || !value.online ||
        !ACCOUNTS.every(account => typeof value.online[account] === 'boolean')) return null;
    return { checkedAt: value.checkedAt, online: normalizePresence(value.online) };
  } catch { return null; }
}
export function cachePresence(root, raw) {
  const value = { checkedAt: Date.now(), online: normalizePresence(raw) };
  try { writeJsonAtomic(file(root), value); } catch { /* A cache write must not block live presence. */ }
  return value;
}
