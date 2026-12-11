'use strict';
const key = new URL(location.href).searchParams.get('key');
const $ = id => document.getElementById(id);
const message = (text, error = false) => {
  $('message').textContent = text;
  $('message').style.color = error ? '#ffb9ad' : '';
};
async function api(action, args = {}) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Crew-Token': key },
    body: JSON.stringify({ action, args }),
  });
  const parsed = await response.json();
  if (!response.ok || !parsed.ok) throw new Error(parsed.error || 'Launcher request failed');
  return parsed.result;
}
async function run(action, args = {}, label = action) {
  try {
    message('Working: ' + label + '…');
    const result = await api(action, args);
    message(label + ' completed.');
    return result;
  } catch (error) {
    message(error.message, true);
    throw error;
  }
}
async function runShow(action, args = {}) {
  try {
    const result = await run(action, args, action);
    $('addonResult').textContent = JSON.stringify(result, null, 2);
  } catch (error) {
    $('addonResult').textContent = error.message;
  }
}
function protect(button, task) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await task(); }
    catch { /* The status line already reports errors. */ }
    finally { button.disabled = false; }
  });
}
function selectedGame() { return document.body.dataset.game || 'realm'; }
for (const button of document.querySelectorAll('.nav')) {
  button.addEventListener('click', () => {
    for (const nav of document.querySelectorAll('.nav')) nav.classList.toggle('active', nav === button);
    const target = button.dataset.tab === 'addons' && selectedGame() === 'forever' ? 'foreverAddons' : button.dataset.tab;
    for (const panel of document.querySelectorAll('.panel'))
      panel.classList.toggle('active', panel.id === target);
    if (['realm', 'forever'].includes(button.dataset.tab))
      document.body.dataset.game = button.dataset.tab;
  });
}
let portraits = { MICHAEL: 10, JAYKE: 0, BERNARD: 3, AUGUST: 4 };
function positionPortrait(element, index) {
  element.style.backgroundPosition = ((index % 4) * 100 / 3) + '% ' +
    (Math.floor(index / 4) * 100 / 3) + '%';
}
function portraitStyle(element, user) {
  positionPortrait(element, portraits[user] ?? 10);
}
function refreshProfile() {
  $('profileName').textContent = account() || 'Select account';
  portraitStyle(document.querySelector('.profile-portrait'), account());
}
$('profileButton').addEventListener('click', () => {
  if (!account()) return openSettings('account');
  $('avatarGrid').replaceChildren();
  $('avatarFeedback').textContent = '';
  $('avatarPassword').value = '';
  for (let index = 0; index < 16; index++) {
    const button = document.createElement('button'), face = document.createElement('span');
    button.className = 'avatar-option';
    button.setAttribute('aria-label', 'Portrait ' + (index + 1));
    button.setAttribute('aria-pressed', String(index === portraits[account()]));
    face.className = 'portrait';
    positionPortrait(face, index);
    button.append(face);
    button.addEventListener('click', async () => {
      for (const item of $('avatarGrid').children) item.disabled = true;
      try {
        const result = await api('setAvatar', { index, password:$('avatarPassword').value });
        $('avatarPassword').value = '';
        portraits = result.avatars;
        refreshProfile(); renderPresence();
        if (result.synced === false) {
          $('avatarFeedback').textContent = 'Saved on this PC. The server does not support portrait sync yet.';
        } else $('avatarDialog').close();
      } catch (error) { $('avatarFeedback').textContent = error.message; }
      finally { for (const item of $('avatarGrid').children) item.disabled = false; }
    });
    $('avatarGrid').append(button);
  }
  $('avatarDialog').showModal();
});
$('closeAvatar').addEventListener('click', () => $('avatarDialog').close());
function openSettings(id) {
  document.querySelector('[data-tab="settings"]').click();
  $(id).scrollIntoView({ block: 'center' });
  $(id).focus();
}
$('modsButton').addEventListener('click', () => {
  document.querySelector('[data-tab="addons"]').click();
  if (selectedGame() === 'forever') {
    selectForeverTab('mods');
  } else selectAddonTab('packs');
});
let presenceCache = null;
let presenceMode = 'checking';
let presencePending = false;
function renderPresence() {
  const online = presenceCache || {};
  const users = Object.keys(portraits);
  const query = $('friendSearch').value.trim().toLowerCase();
  $('onlineCount').textContent = presenceCache ? users.filter(user => online[user]).length + ' Online' : 'Checking…';
  $('onlineCount').title = presenceMode === 'live' ? 'Live realm status' : presenceMode === 'cached' ? 'Last known status · refreshing' : 'Live status unavailable';
  if (presenceMode === 'cached') $('onlineCount').textContent += ' · cached';
  if (presenceMode === 'unavailable') $('onlineCount').textContent = 'Status unknown';
  $('players').replaceChildren();
  for (const active of (presenceCache ? [true, false] : [null])) {
    const group = active === null ? users : users.filter(user => Boolean(online[user]) === active);
    const visible = group.filter(user => user.toLowerCase().includes(query));
    if (!visible.length) continue;
    const heading = document.createElement('div');
    heading.className = 'presence-heading';
    heading.textContent = (active === null ? 'CREW' : active ? 'ONLINE' : 'OFFLINE') + ' (' + group.length + ')';
    $('players').append(heading);
    for (const user of visible) {
      const div = document.createElement('div');
      div.className = 'player' + (active === null ? ' is-unknown' : active ? ' is-online' : ' is-offline');
      const portrait = document.createElement('span');
      portrait.className = 'portrait';
      portraitStyle(portrait, user);
      const info = document.createElement('span');
      info.className = 'player-info';
      const name = document.createElement('span'), status = document.createElement('small');
      name.textContent = user;
      status.textContent = active === null ? (presenceMode === 'unavailable' ? 'Status unknown' : 'Checking…') : active ? 'Online · Tortoise WoW' : 'Offline';
      info.append(name, status);
      div.append(portrait, info);
      $('players').append(div);
    }
  }
}
$('friendSearch').addEventListener('input', renderPresence);
async function updatePresence() {
  if (presencePending) return;
  presencePending = true;
  try {
    const { online, avatars: sharedAvatars } = await api('presence');
    if (sharedAvatars) { portraits = sharedAvatars; refreshProfile(); }
    presenceCache = online;
    presenceMode = 'live';
    renderPresence();
  } catch { presenceMode = presenceCache ? 'cached' : 'unavailable'; renderPresence(); }
  finally { presencePending = false; }
}
async function startPresence() {
  renderPresence();
  try {
    const snapshot = await api('presenceSnapshot');
    if (snapshot.avatars) portraits = snapshot.avatars;
    if (snapshot.cached?.online) {
      presenceCache = snapshot.cached.online;
      presenceMode = 'cached';
    }
    renderPresence();
  } catch { /* Live query still runs if the local cache is unavailable. */ }
  void updatePresence();
  setInterval(updatePresence, 10000);
}
function account() { return $('account').value; }
let savedAccountSet = new Set();
let accountPreferenceMap = {};
function applyAccountPreferences() {
  const prefs = accountPreferenceMap[account()] || {};
  const saved = savedAccountSet.has(account());
  $('remember').checked = prefs.remember ?? saved;
  $('useSaved').checked = saved && (prefs.useSaved ?? true);
  $('useSaved').disabled = !saved;
  $('autoLogin').checked = prefs.autoLogin !== false;
  $('closeOnPlay').checked = prefs.closeOnPlay !== false;
}
async function saveAccountPreferences() {
  const values = { remember: $('remember').checked,
    useSaved: $('useSaved').checked, autoLogin: $('autoLogin').checked,
    closeOnPlay: $('closeOnPlay').checked };
  const result = await api('setPreferences', { account: account(), values });
  accountPreferenceMap[account()] = result.preferences;
}
for (const field of ['remember', 'useSaved', 'autoLogin', 'closeOnPlay'])
  $(field).addEventListener('change', () =>
    saveAccountPreferences().catch(error => message(error.message, true)));
protect($('refreshPresence'), updatePresence);
protect($('play'), async () => {
  if (!account()) return openSettings('account');
  if (!$('useSaved').checked && !$('password').value) return openSettings('password');
  const result = await run('play', { username: account(), password: $('password').value,
    remember: $('remember').checked, useSaved: $('useSaved').checked,
    autoLogin: $('autoLogin').checked,
    closeOnPlay: $('closeOnPlay').checked }, 'Game launch');
  $('password').value = '';
  if ($('remember').checked) {
    savedAccountSet.add(account());
    $('useSaved').disabled = false;
    $('useSaved').checked = true;
  }
  if (result.manualAuthRequired) {
    message('WoW opened. Complete the server authentication in the game.');
    if ($('closeOnPlay').checked) window.close();
  } else if (result.nativeInstant) {
    message('WoW is starting hidden. Character Selection will appear when ready.');
  } else if ($('closeOnPlay').checked) window.close();
});
protect($('saveClient'), async () => {
  const saved = await run('setClient', { wowPath: $('wowPath').value }, 'Client verification');
  $('wowLocation').textContent = saved.settings.wowPath;
  refreshClientIndicator();
  void refreshAddonUpdateCount();
});
function showNativeStatus(native) {
  const line = native?.installed ?
    'Fast login enabled. Your game session is prepared before Play.' :
    native?.error ? 'Native login needs attention: ' + native.error :
    'Fast login will be prepared automatically for this client.';
  $('nativeLoginStatus').textContent = line;
  $('instantLoginStatus').textContent = line;
}
async function updatePreAuthStatus() {
  const state = await api('loginStatus');
  const labels = {
    idle: 'Login preparation: enter or select a saved password.',
    verifying: 'Preparing your game session…',
    ready: 'Account verified. Ready for Play; WoW is not running.',
    'manual-auth': 'Crew account verified. Press Play and complete the server authentication in WoW.',
    unavailable: 'Pre-verification unavailable. Play will retry securely.',
  };
  $('preAuthStatus').textContent = state.gameSessionPrepared ?
    (state.charactersPrefetched ? 'Account and character list ready. Press Play to start WoW.' :
      'Account ready. First launch will prepare this client’s addon information.') :
    labels[state.status] || labels.idle;
  if (state.nativeError) message(state.nativeError, true);
}
protect($('installNativeLogin'), async () => {
  if (!confirm('Enable fast login for this client? Verified ClassicAPI and VanillaFixes will be downloaded if needed. Close WoW first.')) return;
  await run('installNativeInstant', {}, 'Install native instant login');
  showNativeStatus({ installed: true });
});
protect($('removeNativeLogin'), async () => {
  if (!confirm('Remove only Tortoise Crew native login files and restore the old WoW login? Close WoW first.')) return;
  await run('uninstallNativeInstant', {}, 'Restore original login');
  showNativeStatus({ installed: false });
});
protect($('changePassword'), async () => {
  if (!confirm('Change the game password for ' + account() + '?')) return;
  await run('changePassword', { current: $('currentPassword').value,
    desired: $('newPassword').value }, 'Change account password');
  $('currentPassword').value = '';
  $('newPassword').value = '';
});
protect($('loadInstalled'), () => runShow('installed'));
protect($('missing'), () => runShow('missing'));
protect($('previewImport'), () => runShow('previewImport', { source: $('source').value }));
protect($('import'), async () => {
  if (confirm('Import compatible addons with backup? Close WoW first.')) {
    await runShow('import', { source: $('source').value });
  }
});
protect($('repair'), async () => {
  if (confirm('Back up Config.wtf, repair addon folder names and check dependencies?')) await runShow('repair');
});
// Catalog and installed-addon state live in the app. Only the addon collection
// scrolls; the realm and settings panes use the available window space.
const catalogView = {
  tab: 'discover', items: [], githubItems: [], installed: [],
  page: 0, loaded: false, busy: false, selected: null, managedStatus: null,
  installedLoaded: false, installedBusy: false,
};
const PARTY_INVENTORY_FOLDER = 'TortoiseBotsPartyInventory';
const updateAllButtons = [$('homeUpdateAll'), $('updateAllAddons')];
let bulkUpdateBusy = false;
let addonUpdateCount;

function showAddonUpdateCount() {
  $('homeUpdateAll').textContent = 'Update all addons (' + (addonUpdateCount ?? '…') + ')';
  for (const button of updateAllButtons)
    button.disabled = bulkUpdateBusy || addonUpdateCount === undefined || addonUpdateCount === 0;
}
async function refreshAddonUpdateCount() {
  try {
    addonUpdateCount = (await api('availableAddonUpdates')).count;
  } catch {
    addonUpdateCount = undefined;
  }
  showAddonUpdateCount();
}
for (const button of updateAllButtons) button.addEventListener('click', async () => {
  if (bulkUpdateBusy || !addonUpdateCount) return;
  bulkUpdateBusy = true;
  showAddonUpdateCount();
  try {
    const result = await run('updateAllAddons', {}, 'Update all addons');
    const failures = result.failed.map(({name, error}) => name + ' — ' + error);
    message('Updated ' + result.updated.length + ' addon(s).' +
      (failures.length ? ' ' + failures.join(' · ') : ''), failures.length > 0);
    await Promise.all([refreshInstalledAddons(), refreshManagedStatus(), refreshAddonUpdateCount()]);
  } catch { /* run reports failure in the launcher status. */ }
  finally { bulkUpdateBusy = false; showAddonUpdateCount(); }
});
const repositoryVersions = new Map();
let versionObserver;
const PACKS = [
  { name: 'Comfy Atmosphere', description: 'Review local atmosphere and MPQ files. Client patches are not activated.', source: 'Local game patch' },
  { name: 'HD Switch / HD Pack', description: 'OctoWoW HD packs may be realm-specific; import only compatible addon files.', source: 'OctoWoW client patch' },
  { name: 'Nampower and client DLLs', description: 'Inventory local DLLs for review. Binary extensions are never automatically installed.', source: 'Native client extensions' },
  { name: 'VanillaFixes', description: 'Review local client fixes without copying or launching executable helpers.', source: 'Native client extensions' },
];
const addonNode = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = String(content);
  return node;
};
function currentAddonItems() {
  if (catalogView.tab === 'installed') return catalogView.installed;
  if (catalogView.tab === 'packs') return PACKS;
  return $('addonProvider').value === 'github' ? catalogView.githubItems : catalogView.items;
}
function addonKey(name) {
  return String(name || '').toLowerCase().replace(/^!+/, '').replace(/[^a-z0-9]/g, '');
}
function uniqueMatch(items, name) {
  const key = addonKey(name);
  if (!key) return null;
  const matches = items.filter(item => !item.skipped && addonKey(item.name) === key);
  return matches.length === 1 ? matches[0] : null;
}
function displayAddonVersion(version) {
  return version ? (/^[vr]/i.test(version) ? version : 'v' + version) : 'Unknown';
}
function addonVersions(item) {
  const managed = item.managedId === 'party-inventory' || item.name === PARTY_INVENTORY_FOLDER;
  const local = catalogView.tab === 'installed' ? item :
    (managed ? catalogView.installed.find(entry => entry.name === PARTY_INVENTORY_FOLDER) :
      uniqueMatch(catalogView.installed, item.name) ||
      uniqueMatch(catalogView.installed, item.url?.split('/').filter(Boolean).pop()?.replace(/\.git$/, '')));
  const current = managed && catalogView.managedStatus?.installed ?
    (catalogView.managedStatus.current || local?.version) : local?.version;
  const catalogEntry = catalogView.tab === 'installed' ?
    uniqueMatch(catalogView.items, managed ? 'TBM Party Inventory' : item.name) : item;
  const published = managed ? catalogView.managedStatus?.latest : catalogEntry?.latestVersion;
  return {
    installed: !catalogView.installedLoaded ? 'Not checked' :
      (!local && catalogView.tab !== 'installed') ? 'Not detected' :
        local?.development && !current ? 'Development (Git)' : displayAddonVersion(current),
    published, current, local: Boolean(local),
    repository: !managed && !published && catalogEntry?.installable ? catalogEntry : null,
    interfaceVersion: local?.interfaceVersion || '',
  };
}
function observeRepositoryVersion(card, repo, apply) {
  const load = () => {
    const id = repo.url.toLowerCase().replace(/\/$/, '');
    if (!repositoryVersions.has(id)) {
      repositoryVersions.set(id, api('addonRepositoryVersion', { url: repo.url, name: repo.name })
        .catch(() => null));
    }
    void repositoryVersions.get(id).then(result => {
      if (card.isConnected) apply(result);
    });
  };
  card.loadRepositoryVersion = load;
  versionObserver.observe(card);
}

function renderAddons() {
  const importVisible = catalogView.tab === 'import';
  $('addonToolbar').classList.toggle('hidden', importVisible || catalogView.tab === 'installed' || catalogView.tab === 'packs');
  $('addonList').classList.toggle('hidden', importVisible);
  $('addonBottom').classList.toggle('hidden', importVisible);
  $('addonImport').classList.toggle('active', importVisible);
  const query = $('addonSearch').value.toLowerCase().trim();
  let filtered = currentAddonItems().filter(entry => catalogView.tab !== 'discover' ||
    (entry.name + ' ' + entry.description + ' ' + entry.author).toLowerCase().includes(query));
  if (catalogView.tab === 'discover') {
    const sort = $('addonSort').value;
    filtered = [...filtered].sort((a, b) => {
      if (Boolean(a.managedId) !== Boolean(b.managedId)) return a.managedId ? -1 : 1;
      if (sort === 'downloads')
        return (b.downloads ?? -1) - (a.downloads ?? -1) || b.stars - a.stars;
      if (sort === 'recent')
        return (b.updated || '').localeCompare(a.updated || '') || b.stars - a.stars;
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'reverse') return b.name.localeCompare(a.name);
      return b.stars - a.stars || a.name.localeCompare(b.name);
    });
  }
  const pageSize = catalogView.tab === 'discover' ? Number($('addonPageSize').value) : 100;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  catalogView.page = Math.min(catalogView.page, pages - 1);
  $('addonCount').textContent = filtered.length ?
    (catalogView.page * pageSize + 1) + '–' +
    Math.min((catalogView.page + 1) * pageSize, filtered.length) +
    ' of ' + filtered.length + ' addons' : 'No addons found';
  $('addonPrev').disabled = catalogView.page <= 0;
  $('addonNext').disabled = catalogView.page >= pages - 1;
  versionObserver?.disconnect();
  versionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      versionObserver.unobserve(entry.target);
      entry.target.loadRepositoryVersion();
    }
  }, { root: $('addonList') });
  $('addonList').replaceChildren();
  for (const item of filtered.slice(catalogView.page * pageSize, (catalogView.page + 1) * pageSize)) {
    const card = addonNode('article', 'addon-card');
    const image = addonNode('img', 'addon-art');
    image.alt = '';
    image.loading = 'lazy';
    image.onerror = () => {
      image.replaceWith(addonNode('div', 'addon-art-fallback',
        (item.name || '?').slice(0, 1).toUpperCase()));
    };
    if (item.icon) image.src = imageProxy(item.icon);
    const info = addonNode('div', 'addon-info');
    info.append(addonNode('h3', 'addon-name', item.name),
      addonNode('p', 'addon-desc', item.description || item.skipped || 'Installed addon'));
    const versions = catalogView.tab === 'packs' ? null : addonVersions(item);
    let versionRow, repositoryInstall;
    if (versions) {
      versionRow = addonNode('div', 'addon-meta addon-versions',
        'Installed: ' + versions.installed + '  ·  ' +
        (versions.repository ? 'Repository: Checking…' : 'Latest: ' + displayAddonVersion(versions.published)));
      if (versions.repository) {
        observeRepositoryVersion(card, versions.repository, remote => {
          versionRow.textContent = 'Installed: ' + versions.installed + '  ·  Repository: ' +
            (remote?.unavailable ? 'Unavailable' : remote?.development ?
              'Development (Git)' : displayAddonVersion(remote?.version));
          if (remote?.unavailable && repositoryInstall) {
            repositoryInstall.textContent = 'Source unavailable';
            repositoryInstall.disabled = true;
          }
        });
      }
      info.append(versionRow);
      if (catalogView.tab === 'installed') {
        info.append(addonNode('div', 'addon-aux', item.skipped ||
          (versions.interfaceVersion ? 'WoW interface: ' + versions.interfaceVersion : '')));
      } else {
        info.append(addonNode('div', 'addon-aux', item.stars !== undefined ?
          '★ ' + (item.stars || 0) +
          (item.downloads != null ? ' · ↓ ' + item.downloads.toLocaleString() : '') :
          (item.source || '')));
      }
    } else info.append(addonNode('div', 'addon-aux', item.source || ''));
    const controls = addonNode('div', 'addon-buttons');
    if (catalogView.tab === 'discover') {
      const details = addonNode('button', '', 'Details');
      details.addEventListener('click', () => showAddonDetails(item));
      controls.append(details);
      if (item.installable) {
        const managed = item.managedId ? catalogView.managedStatus : null;
        const upToDate = Boolean(managed?.installed && !managed.updateAvailable);
        const label = upToDate ? 'Up to date' : managed?.installed ? 'Update' :
          versions?.local ? 'Install from repo' : 'Install';
        const install = addonNode('button', 'primary', label);
        if (!item.managedId) repositoryInstall = install;
        install.disabled = upToDate;
        install.addEventListener('click', () => installAddon(item));
        controls.append(install);
      }
    } else if (catalogView.tab === 'installed' && item.name === PARTY_INVENTORY_FOLDER) {
      const update = addonNode('button', 'primary', 'Check / update from GitHub');
      update.addEventListener('click', () => installAddon({
        name: 'TBM Party Inventory', installable: true,
        managedId: 'party-inventory',
        url: 'https://github.com/machomich123/OctoGuide-downloads/tree/main/tortoise-crew/addons/TortoiseBotsPartyInventory',
      }));
      controls.append(update);
    } else if (catalogView.tab === 'packs') {
      const importButton = addonNode('button', '', 'Import local');
      importButton.addEventListener('click', () => selectAddonTab('import'));
      controls.append(importButton);
    }
    card.append(item.icon ? image : addonNode('div', 'addon-art-fallback',
      (item.name || '?').slice(0, 1).toUpperCase()), info, controls);
    $('addonList').append(card);
  }
}
function selectAddonTab(tab) {
  catalogView.tab = tab;
  catalogView.page = 0;
  for (const el of document.querySelectorAll('[data-addon-tab]'))
    el.classList.toggle('active', el.dataset.addonTab === tab);
  renderAddons();
  if (tab === 'installed') {
    void refreshInstalledAddons();
    void refreshManagedStatus();
  } else if (tab === 'discover' && !catalogView.loaded) {
    void refreshCatalog(false);
  }
  if (tab === 'installed' && !catalogView.loaded) void refreshCatalog(false);
}
async function refreshInstalledAddons() {
  if (catalogView.installedBusy) return;
  catalogView.installedBusy = true;
  try {
    const result = await api('installed');
    catalogView.installed = result.installed;
    catalogView.installedLoaded = true;
  } catch {
    catalogView.installedLoaded = false; // Client path may not be set yet.
  } finally {
    catalogView.installedBusy = false;
    renderAddons();
  }
}
async function refreshManagedStatus() {
  try {
    catalogView.managedStatus = await api('partyInventoryStatus');
  } catch {
    catalogView.managedStatus = null; // Offline or no verified client yet.
  }
  renderAddons();
}
async function refreshCatalog(force) {
  if (catalogView.busy) return;
  catalogView.busy = true;
  if (force) repositoryVersions.clear();
  $('refreshCatalog').disabled = true;
  $('addonStatus').textContent = 'Loading the Turtle WoW community registry…';
  try {
    const data = await api('catalog', { force });
    catalogView.items = data.items;
    catalogView.loaded = true;
    $('addonStatus').textContent = data.items.length + ' addons from Turtle WoW / GitHub' +
      (data.warning ? ' · ' + data.warning : '');
    if ($('addonProvider').value !== 'github') renderAddons();
    void refreshManagedStatus();
  } catch (error) {
    $('addonStatus').textContent = error.message;
  } finally {
    $('refreshCatalog').disabled = false;
    catalogView.busy = false;
  }
}
function imageProxy(url) {
  return '/addon-image?key=' + encodeURIComponent(key) +
    '&url=' + encodeURIComponent(url);
}
function addReadmeInline(container, source) {
  const tokens = String(source || '').split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  for (const token of tokens) {
    const emphasis = token.match(/^\*\*([^*]+)\*\*$/);
    const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (emphasis) container.append(addonNode('strong', '', emphasis[1]));
    else if (link) {
      const anchor = addonNode('a', '', link[1]);
      try {
        const url = new URL(link[2]);
        if (url.protocol === 'https:') {
          anchor.href = url.href;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
        }
      } catch { /* Invalid README hyperlinks display as ordinary text. */ }
      container.append(anchor);
    } else container.append(document.createTextNode(token));
  }
}
function renderReadme(markdown, host = $('detailReadme')) {
  host.replaceChildren();
  const lines = String(markdown || '').split(/\r?\n/);
  let list = null, code = null;
  for (const line of lines.slice(0, 3000)) {
    if (line.trim().startsWith(String.fromCharCode(96).repeat(3))) {
      if (code) { code = null; } else {
        code = addonNode('pre');
        host.append(code);
      }
      list = null;
      continue;
    }
    if (code) { code.textContent += line + '\n'; continue; }
    if (/^\s*<img\b/i.test(line) || /^\s*!\[/.test(line)) continue;
    if (!line.trim()) { list = null; continue; }
    const heading = line.match(/^(#{1,5})\s+(.+)$/);
    if (heading) {
      list = null;
      const h = addonNode('h' + Math.min(4, heading[1].length + 1));
      addReadmeInline(h, heading[2]);
      host.append(h);
      continue;
    }
    const li = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)$/);
    if (li) {
      if (!list) { list = addonNode('ul'); host.append(list); }
      const item = addonNode('li');
      addReadmeInline(item, li[1]);
      list.append(item);
      continue;
    }
    list = null;
    const quote = line.match(/^\s*>\s*(.*)$/);
    const para = addonNode(quote ? 'blockquote' : 'p');
    addReadmeInline(para, quote ? quote[1] : line);
    host.append(para);
  }
  if (!host.childNodes.length) host.append(addonNode('p', 'footnote',
    'The author has not published a README. Open the source repository for details.'));
}
async function showAddonDetails(item) {
  catalogView.selected = item;
  $('detailTitle').textContent = item.name;
  $('detailDescription').textContent = item.description || 'No description provided.';
  $('detailMetadata').replaceChildren();
  $('detailGallery').replaceChildren();
  $('detailReadme').replaceChildren();
  $('detailGalleryMessage').textContent = 'Loading screenshots from GitHub…';
  $('detailReadmeStatus').textContent = 'Loading full README and project metadata…';
  $('detailSource').href = item.url;
  $('detailInstall').disabled = !item.installable;
  $('detailInstall').textContent = item.installable ? 'Install safely' : 'No compatible direct download';
  $('addonDetails').showModal();
  if (item.managedId === 'party-inventory') {
    $('detailGalleryMessage').textContent = 'Party Inventory is maintained by Tortoise Crew.';
    $('detailReadmeStatus').textContent = 'Github-managed install and updates';
    renderReadme('## TBM Party Inventory\nRequires the TortoiseBotsManager base addon and compatible ALT commands on the server.\n\nInstall with a backup. The launcher fetches the verified Lua and TOC files from GitHub. Once installed through this manager, new releases are checked before launching WoW. Local modifications are preserved for manual review.');
    return;
  }
  try {
    const result = await api('addonDetails', { url: item.url });
    // Guard against updates from an earlier details request after a new card
    // was selected, without ever inserting untrusted README HTML.
    if (catalogView.selected !== item || !$('addonDetails').open) return;
    for (const [label, value] of [
      ['Author', result.author || item.author || 'Community'],
      ['Stars', result.stars ?? item.stars], ['Forks', result.forks],
      ['Open issues', result.issues], ['License', result.license],
      ['Updated', result.updated?.slice(0, 10)], ['Branch', result.branch],
    ]) {
      if (value !== undefined && value !== '') {
        $('detailMetadata').append(addonNode('span', '', label + ': ' + value));
      }
    }
    $('detailReadmeStatus').textContent = result.warning || 'Complete project README';
    renderReadme(result.readme || result.description || item.description);
    for (const url of result.images || []) {
      const link = addonNode('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const screenshot = addonNode('img');
      screenshot.alt = item.name + ' screenshot';
      screenshot.loading = 'lazy';
      screenshot.src = imageProxy(url);
      screenshot.onerror = () => link.replaceWith(addonNode('div', 'footnote',
        'Screenshot unavailable'));
      link.append(screenshot);
      $('detailGallery').append(link);
    }
    $('detailGalleryMessage').textContent = result.images?.length ?
      result.images.length + ' screenshots · click to view original' :
      'No screenshots are included in the project README.';
  } catch (error) {
    $('detailReadmeStatus').textContent = 'Could not load README: ' + error.message;
    $('detailGalleryMessage').textContent = 'Screenshots unavailable.';
    renderReadme(item.description);
  }
}
async function installAddon(item) {
  if (!item.installable) return;
  if (!confirm('Install ' + item.name + ' from ' + item.url +
    '?\n\nOnly compatible addon files are installed, with backups. Close WoW first.')) return;
  $('addonDetails').close();
  $('addonStatus').textContent = 'Downloading and checking ' + item.name + '…';
  try {
    const managed = item.managedId === 'party-inventory';
    const result = await api(managed ? 'installPartyInventory' : 'installRepository',
      managed ? {} : { url: item.url });
    $('addonStatus').textContent = result.upToDate ?
      'Party Inventory is already up to date (' + result.version + ').' :
      'Installed ' + result.imported + ' addon folder(s). Restart WoW to load them.';
    message(result.backup ? 'Addon installed. Backup saved at ' + result.backup :
      'Addon is already up to date.');
    if (managed) await refreshManagedStatus();
    await refreshInstalledAddons();
    void refreshAddonUpdateCount();
  } catch (error) {
    $('addonStatus').textContent = 'Install failed: ' + error.message;
    message(error.message, true);
  }
}
for (const tab of document.querySelectorAll('[data-addon-tab]'))
  tab.addEventListener('click', () => selectAddonTab(tab.dataset.addonTab));
for (const item of ['addonSearch', 'addonSort', 'addonPageSize']) {
  $(item).addEventListener(item === 'addonSearch' ? 'input' : 'change', () => {
    catalogView.page = 0; renderAddons();
  });
}
$('addonProvider').addEventListener('change', async () => {
  catalogView.page = 0;
  if ($('addonProvider').value === 'github') {
    const phrase = $('addonSearch').value.trim();
    if (!phrase) {
      $('addonStatus').textContent = 'Enter an addon name, then press Enter to search GitHub.';
    } else {
      try {
        const found = await run('githubSearch', { query: phrase }, 'GitHub search');
        catalogView.githubItems = found.items;
      } catch { catalogView.githubItems = []; }
    }
  }
  renderAddons();
});
$('addonSearch').addEventListener('keydown', async event => {
  if (event.key !== 'Enter' || $('addonProvider').value !== 'github') return;
  try {
    const found = await run('githubSearch', { query: $('addonSearch').value }, 'GitHub search');
    catalogView.githubItems = found.items;
    catalogView.page = 0;
    $('addonStatus').textContent = found.items.length +
      ' public repositories; compatibility is not verified.';
  } catch { catalogView.githubItems = []; }
  renderAddons();
});
$('addonPrev').addEventListener('click', () => { catalogView.page--; renderAddons(); });
$('addonNext').addEventListener('click', () => { catalogView.page++; renderAddons(); });
$('refreshCatalog').addEventListener('click', () => {
  void refreshCatalog(true);
  void refreshAddonUpdateCount();
});
$('closeAddonDetails').addEventListener('click', () => $('addonDetails').close());
$('detailInstall').addEventListener('click', () => {
  if (catalogView.selected) void installAddon(catalogView.selected);
});
protect($('scanClients'), async () => {
  const result = await run('scanClients', {}, 'Find previous clients');
  $('addonResult').textContent = result.clients.length ? result.clients.join('\n') :
    'No common OctoWoW or Turtle client folders found. Enter a path manually.';
  if (result.clients.length) $('source').value = result.clients[0];
});
document.querySelector('[data-tab="addons"]').addEventListener('click', () => {
  if (selectedGame() === 'forever') {
    selectForeverTab('discover');
    void refreshForeverLibrary();
    return;
  }
  void refreshInstalledAddons();
  if (!catalogView.loaded) void refreshCatalog(false);
  else void refreshManagedStatus();
});
protect($('checkUpdates'), async () => {
  const result = await run('updateStatus', {}, 'Check GitHub launcher updates');
  $('updateStatus').textContent = 'Installed: ' + result.current +
    ' · GitHub: ' + result.latest +
    (result.available ? ' · Restart to install the update.' :
      result.ahead ? ' · Installed version is newer than the published release.' : ' · Up to date.');
});
protect($('restartLauncher'), async () => {
  if (!confirm('Close this launcher window and restart to check GitHub for a new version? Close WoW first.')) return;
  await run('restartLauncher', {}, 'Restart launcher');
  window.close();
});
$('account').addEventListener('change', async () => {
  refreshProfile();
  $('password').value = '';
  applyAccountPreferences();
  await run('setAccount', { username: account() }, 'Select account').catch(() => {});
});
async function initial() {
  if (!key || !/^[0-9a-f]{64}$/.test(key)) {
    message('Invalid localhost launcher session.', true);
    return;
  }
  const state = await run('state', {}, 'Load preferences');
  const installedVersion = /^[0-9]+([.][0-9]+){2}$/.test(state.version) ?
    'v' + state.version : 'Unknown';
  $('launcherVersion').textContent = installedVersion;
  $('sidebarVersion').textContent = installedVersion;
  $('settingsVersion').textContent = 'Installed launcher version: ' + installedVersion;
  // Migration must see a real browser-to-backend handshake promptly.
  // Slow external realm-status requests must not cause a false rollback.
  await api('handshake');
  $('account').replaceChildren();
  for (const user of state.accounts) {
    const option = new Option(user, user, false, user === state.settings.username);
    $('account').add(option);
  }
  if (state.avatars) portraits = state.avatars;
  refreshProfile();
  renderPresence();
  savedAccountSet = new Set(state.savedAccounts);
  accountPreferenceMap = state.preferences || {};
  applyAccountPreferences();
  showNativeStatus(state.nativeInstant);
  void updatePreAuthStatus().catch(() => {});
  setInterval(() => { void updatePreAuthStatus().catch(() => {}); }, 2500);
  $('wowPath').value = state.settings.wowPath;
  $('wowLocation').textContent = state.settings.wowPath || 'No WoW.exe selected';
  refreshClientIndicator();
  void refreshAddonUpdateCount();
  await run('refreshManifest', {}, 'Check server settings').catch(() => {});
  try {
    await api('status');
    $('serviceStatus').textContent = '● Realm service online';
  } catch {
    $('serviceStatus').textContent = '○ Realm service unavailable';
  }
  if (presenceMode !== 'live') void updatePresence();
  message('Tortoise Crew Launcher ready.');
}
if (key && /^[0-9a-f]{64}$/.test(key)) void startPresence();
initial().catch(error => message(error.message, true));

// Forever client jobs run independently of the launcher window.
let latestForever = null;
let foreverBusy = false;
let foreverDiagnosticReport = '';
$('foreverErrorButton').addEventListener('click',()=>{
  openSettings('copyForeverError');
});
$('copyForeverError').addEventListener('click',async()=>{
  try {
    await navigator.clipboard.writeText(foreverDiagnosticReport);
    message('Forever error details copied.');
  } catch {
    $('foreverErrorReport').parentElement.open = true;
    const range = document.createRange();
    range.selectNodeContents($('foreverErrorReport'));
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    message('Select Ctrl+C to copy the highlighted error details.');
  }
});
function etaLabel(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const minutes = Math.ceil(seconds / 60);
  return minutes >= 60 ? Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm' : minutes + 'm';
}
async function refreshForever() {
  try {
    const s = await api('foreverStatus');
    latestForever = s;
    $('foreverDirectory').textContent = s.directory + ' | pinned ' + s.build;
    const installed = s.executablePresent && s.installedBuild === s.build;
    const diagnostic = !s.running ? s.diagnostic : null;
    $('foreverErrorButton').hidden = !diagnostic;
    $('foreverErrorPanel').hidden = !diagnostic;
    foreverDiagnosticReport = diagnostic?.report || '';
    if (diagnostic) {
      $('foreverErrorSummary').textContent = diagnostic.summary;
      $('foreverErrorHint').textContent = diagnostic.hint;
      $('foreverErrorReport').textContent = diagnostic.report;
    }
    $('foreverStatus').textContent = s.running ? 'Working: ' + (s.job.action || 'install') :
      (diagnostic ? 'Download failed: ' + diagnostic.summary : s.playStatus ||
        (installed ? 'Ready to play' : 'Client not installed'));
    $('foreverInstall').disabled = s.running || s.playing || !s.engineAvailable;
    $('foreverVerify').disabled = s.running || s.playing || !s.engineAvailable || !s.executablePresent;
    $('foreverPlay').disabled = foreverBusy || s.running || s.playing || (installed ? !s.realmReady : !s.engineAvailable);
    $('foreverPlay').textContent = s.running ? 'WORKING…' : s.playing ? 'PLAYING' : installed ? 'PLAY' : 'INSTALL';
    $('foreverProgress').hidden = !s.running;
    if (s.running) {
      const p = s.progress || {};
      const bar = $('foreverIndicator');
      if (Number.isFinite(p.percent)) bar.value = p.percent;
      else bar.removeAttribute('value');
      $('foreverDockStatus').textContent = s.job?.action === 'verify' ? 'Verifying files' : p.phase || 'Preparing client';
      $('foreverMetrics').textContent = (Number.isFinite(p.percent) ? '~' + p.percent.toFixed(1) + '%' : '—%') +
        ' · ' + (Number.isFinite(p.speed) ? p.speed.toFixed(1) : '—') + ' MB/s · ETA ' + etaLabel(p.etaSeconds);
    }
  } catch (error) { $('foreverStatus').textContent = error.message; $('foreverPlay').disabled = true; }
}
for (const [id, action] of [['foreverInstall','foreverInstall'],['foreverVerify','foreverVerify']]) {
  protect($(id), async () => {
    await run(action, {}, 'Start Forever client job');
    message('Forever client job started.');
    await refreshForever();
  });
}
document.querySelector('[data-tab="forever"]').addEventListener('click',refreshForever);
document.querySelector('[data-tab="settings"]').addEventListener('click',refreshForever);
$('foreverPlay').addEventListener('click', async () => {
  if (foreverBusy || !latestForever || latestForever.running || latestForever.playing) return;
  const input = $('foreverPassword');
  const installed = latestForever.executablePresent && latestForever.installedBuild === latestForever.build;
  if (installed && !account()) return openSettings('account');
  if (installed && !savedAccountSet.has(account()) && !input.value) return openSettings('foreverPassword');
  foreverBusy = true;
  $('foreverPlay').disabled = true;
  try {
    if (installed) await run('foreverPlay', {password: input.value}, 'Play Forever');
    else {
      $('foreverProgress').hidden = false;
      $('foreverIndicator').removeAttribute('value');
      $('foreverDockStatus').textContent = 'Preparing client';
      $('foreverMetrics').textContent = '—% · — MB/s · ETA —';
      await run('foreverInstall', {}, 'Start Forever client job');
      message('Forever client job started.');
    }
  } catch { /* status line reports errors */ }
  finally { if (installed) input.value = ''; foreverBusy = false; await refreshForever(); }
});
setInterval(() => { if ($('forever').classList.contains('active') || $('settings').classList.contains('active')) void refreshForever(); }, 2000);
function refreshClientIndicator() {
  const installed = Boolean($('wowPath').value.trim());
  $('realmReady').textContent = installed ? 'Tortoise WoW · Client configured' : 'Tortoise WoW · Client not configured';
}

// Forever has its own catalog, install inventory and settings. No Turtle paths
// or addon handlers are reused for mutations.
const foreverView={tab:'discover',catalog:[],curated:[],hub:[],index:[],media:{},sourceMedia:{},packs:[],profiles:[],library:null,updates:[],graphics:null,busy:false,detail:null,page:0,pageSize:24,searching:false,searchId:0,searchTimer:null};
function foreverElement(tag,cls,text){
  const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;
}
function foreverButton(text,callback,primary=false){
  const b=foreverElement('button',primary?'primary small':'small',text);
  b.disabled=foreverView.busy;b.addEventListener('click',callback);return b;
}
function foreverLink(item){
  const a=foreverElement('a','forever-source-link','Open source');
  a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function foreverError(error){
  const text=String(error?.message||error);
  $('foreverLibraryErrorText').textContent='Forever Addon Manager\n'+text;
  $('foreverLibraryError').hidden=false;
}
function foreverMedia(host,url,fallback,cls='',onResult=()=>{}){
  host.replaceChildren();
  const placeholder=foreverElement('span','forever-media-fallback',fallback);
  host.append(placeholder);
  const candidates=[...new Set((Array.isArray(url)?url:[url]).filter(Boolean))];
  if(!candidates.length){onResult(null);return;}
  const img=foreverElement('img',cls);
  img.alt=fallback;img.loading='lazy';img.decoding='async';
  img.onload=()=>{if(!host.contains(img))return;placeholder.hidden=true;img.classList.add('loaded');onResult(candidates[index]);};
  let index=0;
  img.onerror=()=>{if(!host.contains(img))return;if(++index<candidates.length){img.src=imageProxy(candidates[index]);return;}img.remove();placeholder.hidden=false;onResult(null);};
  img.src=imageProxy(candidates[0]);host.append(img);
}
const foreverSourceCache=new Map(),foreverSourceQueue=[];
let foreverSourceActive=0;
function foreverSourceArgs(item,full=false){
  return {id:item.mediaId||item.id,repo:item.repo||'',wagoUrl:item.wagoUrl||'',curseforgeId:item.curseforgeId||0,full};
}
function foreverApplyMedia(item,data){
  if(!data)return item;
  return {...item,author:data.author||item.author,description:data.description||item.description,
    documentation:data.documentation||item.documentation,addonIcon:data.icon||item.addonIcon,
    image:data.image||item.image,images:[...new Set([...(item.images||[]),...(data.images||[])])]};
}
function foreverSources(item){
  return [...new Set([item.source,...(item.sources||[]),item.repo?'GitHub':null,item.curseforgeUrl?'CurseForge':null,item.wagoUrl?'Wago':null].filter(Boolean))];
}
function foreverSourcePump(){
  while(foreverSourceActive<3&&foreverSourceQueue.length){
    const task=foreverSourceQueue.shift();
    if(!task.card.isConnected){task.resolve(null);continue;}
    foreverSourceActive++;
    api('foreverSourceDetails',foreverSourceArgs(task.item)).then(task.resolve,()=>task.resolve(null)).finally(()=>{foreverSourceActive--;foreverSourcePump();});
  }
}
const foreverMediaObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    foreverMediaObserver.unobserve(entry.target);
    const task=entry.target.foreverMediaTask;
    if(!task||!entry.target.isConnected)continue;
    const {item,apply}=task;
    if(foreverSourceCache.has(item.id)){Promise.resolve(foreverSourceCache.get(item.id)).then(apply);continue;}
    const result=new Promise(resolve=>foreverSourceQueue.push({item,card:entry.target,resolve}));
    foreverSourceCache.set(item.id,result);
    result.then(data=>{if(!data)foreverSourceCache.delete(item.id);else apply(data);});
    if(foreverSourceCache.size>250)foreverSourceCache.delete(foreverSourceCache.keys().next().value);
    foreverSourcePump();
  }
},{rootMargin:'100px'});
function foreverCatalogMerge(){
  const v=foreverView,used=new Set(),items=[];
  for(const item of v.curated){
    const hit=v.hub.find(h=>{
      if(!item.repo||h.repo?.toLowerCase()!==item.repo.toLowerCase()||used.has(h.id))return false;
      try{return new RegExp(item.asset,'i').test(decodeURIComponent(new URL(h.releaseUrl).pathname.split('/').at(-1)))&&new RegExp(item.tag,'i').test(h.version);}catch{return false;}
    });
    if(hit)used.add(hit.id);
    const media=v.media[item.id]||{},source=v.sourceMedia[item.id]||{};
    items.push({...hit,...media,...item,...source,mediaId:item.id,curseforgeUrl:item.source==='CurseForge'?item.url:undefined,
      images:[...new Set([...(source.images||[]),...(hit?.images||[]),...(media.images||[])])],image:source.image||hit?.image||media.image,icon:source.icon||media.icon||hit?.icon});
  }
  for(const h of v.hub)if(!used.has(h.id))items.push(h);
  const nameKey=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const known=new Map();
  for(const x of items){const k=x.repo?.toLowerCase();if(k){if(!known.has(k))known.set(k,[]);known.get(k).push(x);}}
  const names=new Map(items.map(x=>[nameKey(x.name),x]));
  const indexedRepos=new Map();
  for(const x of v.index){const key=x.repo?.toLowerCase();if(key)indexedRepos.set(key,(indexedRepos.get(key)||0)+1);}
  for(const x of v.index){
    const matches=known.get(x.repo?.toLowerCase())||[];
    const match=matches.find(m=>nameKey(m.name)===nameKey(x.name))||
      (matches.length===1&&indexedRepos.get(x.repo?.toLowerCase())===1?matches[0]:null);
    if(match){
      if(!match.icon&&x.icon)match.icon=x.icon;
      if(x.icon)match.addonIcon=x.icon;
      if(!match.downloads)match.downloads=x.downloads;
      if(!match.updated)match.updated=x.updated;
      match.categories=x.categories;
      match.curseforgeUrl=match.curseforgeUrl||x.curseforgeUrl;
      match.curseforgeId=match.curseforgeId||x.curseforgeId;
      match.wagoUrl=match.wagoUrl||x.wagoUrl;
      if(!match.description||/Forever addon from the author/i.test(match.description))match.description=x.description;
      continue;
    }
    const aliases={'index:bigwigs':'big-wigs','index:dbm-core':'deadly-boss-mods','index:plater':'plater-nameplates','index:pawn':'pawn','index:bartender4':'bartender4'};
    const duplicate=items.find(m=>m.id===aliases[x.id])||names.get(nameKey(x.name));
    // A manual source-only card can be superseded by a catalog entry that
    // has a verified author repository and an installation candidate.
    if(duplicate?.mode==='manual'&&x.mode==='index'&&!v.library?.packages[duplicate.id]){
      items.splice(items.indexOf(duplicate),1);
      items.push({...x,mediaId:duplicate.id,description:duplicate.description||x.description,documentation:duplicate.documentation||x.documentation,
        author:duplicate.author||x.author,images:[...new Set([...(duplicate.images||[]),...(x.images||[])])],
        image:duplicate.image||x.image,addonIcon:x.icon||duplicate.icon,curseforgeUrl:x.curseforgeUrl||duplicate.curseforgeUrl,curseforgeId:x.curseforgeId||duplicate.curseforgeId,
        wagoUrl:x.wagoUrl||duplicate.wagoUrl,sources:[...new Set([duplicate.source,x.source])]});
      continue;
    }else if(duplicate&&(!x.repo||duplicate.repo?.toLowerCase()===x.repo.toLowerCase()))continue;
    items.push(x);
  }
  v.catalog=items;
}
function foreverCategoryOptions(){
  const field=$('foreverAddonCategory'),prior=field.value;
  field.replaceChildren(new Option('All categories',''),...[...new Set(foreverView.catalog.flatMap(x=>[x.category,...(x.categories||[])]))].sort().map(x=>new Option(x,x)));
  if([...field.options].some(x=>x.value===prior))field.value=prior;
}
function foreverMergeHub(items){
  const v=foreverView;v.hub=[...new Map([...v.hub,...items].map(x=>[x.id,x])).values()];
  foreverCatalogMerge();foreverCategoryOptions();
}
function foreverCanInstall(item){return ['direct','hub','index'].includes(item.mode);}
function foreverArt(item){
  const art=foreverElement('div','forever-store-art');
  const preview=item.images?.[0],cover=preview||item.image||item.addonIcon||item.icon;
  if(!preview&&!item.image)art.classList.add('is-icon');
  const tag=foreverElement('span','forever-art-tag',cover?'Loading preview':'No published image');
  foreverMedia(art,[cover,item.image,item.addonIcon,item.icon],item.name.slice(0,2).toUpperCase(),'',url=>{
    const isPreview=url&&(item.images||[]).includes(url),isArtwork=url&&url===item.image;
    art.classList.toggle('is-icon',!isPreview&&!isArtwork);
    tag.textContent=!url?'No available image':isPreview?'Author preview':isArtwork?'Project artwork':'Icon';
  });
  art.append(tag);
  return art;
}
function foreverStoreCard(item){
  const v=foreverView,p=v.library?.packages[item.id],card=foreverElement('article','forever-store-card');
  let current=item;
  const art=foreverArt(item),preview=foreverElement('button','forever-art-button');
  preview.setAttribute('aria-label','Preview '+item.name);preview.append(art);preview.addEventListener('click',()=>showForeverDetails(current));
  const body=foreverElement('div','forever-store-body'),title=foreverElement('button','forever-store-title',item.name);
  title.addEventListener('click',()=>showForeverDetails(current));
  const meta=foreverElement('p','forever-store-meta',[item.author||item.source,item.category].filter(Boolean).join(' · '));
  const desc=foreverElement('p','forever-store-desc',item.description);
  const badges=foreverElement('div','forever-store-badges');
  badges.append(foreverElement('span','forever-addon-badge',p?'Installed':item.mode==='index'?'16001 indexed':foreverCanInstall(item)?'Forever release':'Source download'));
  if(item.downloads>0)badges.append(foreverElement('span','forever-store-downloads',Intl.NumberFormat('en',{notation:'compact'}).format(item.downloads)+' downloads'));
  const foot=foreverElement('div','forever-store-footer');
  foot.append(foreverButton('Details',()=>showForeverDetails(current)),foreverCanInstall(item)?foreverButton(p?'Reinstall':item.mode==='index'?'Check & install':'Install',()=>foreverAction('foreverAddonInstall',{id:item.id}),true):foreverLink(item));
  body.append(title,meta,desc,badges,foot);card.append(preview,body);
  if((!item.images?.length||!item.description||/Forever addon listed|Forever addon from the author/i.test(item.description))&&(item.repo||item.wagoUrl||item.curseforgeId)){
    card.foreverMediaTask={item,apply:data=>{
      if(!card.isConnected||!data)return;
      current=foreverApplyMedia(current,data);
      desc.textContent=current.description;meta.textContent=[current.author||current.source,current.category].filter(Boolean).join(' · ');
      if(data.images?.length||data.icon||data.image)preview.replaceChildren(foreverArt(current));
    }};
    foreverMediaObserver.observe(card);
  }
  return card;
}
function foreverCard(name,description,meta,actions,badge){
  const row=foreverElement('article','forever-addon-card');
  const icon=foreverElement('span','forever-addon-icon',name.slice(0,2).toUpperCase());
  const content=foreverElement('div','forever-addon-text');
  content.append(foreverElement('h3','',name),foreverElement('p','',description||''),foreverElement('small','',meta||''));
  if(badge)content.append(foreverElement('span','forever-addon-badge',badge));
  const controls=foreverElement('div','forever-card-actions');controls.append(...actions);
  row.append(icon,content,controls);return row;
}
function foreverDetailGallery(item,images){
  const host=$('foreverDetailsGallery');host.replaceChildren();
  const unique=[...new Set(images||[])].slice(0,12);
  const stage=$('foreverDetailPreview');
  function display(index){
    const url=unique[index]||item.image||item.addonIcon||item.icon;
    stage.classList.toggle('is-icon',!unique.length&&!item.image);
    const caption=$('foreverPreviewCaption');
    caption.textContent=url?'Loading author media…':'No published preview available.';
    foreverMedia(stage,[url,item.image,item.addonIcon,item.icon],unique.length?'Preview unavailable':item.image?'Artwork unavailable':item.name.slice(0,2).toUpperCase(),'',actual=>{
      const isPreview=actual&&unique.includes(actual),isArtwork=actual&&actual===item.image;
      stage.classList.toggle('is-icon',!isPreview&&!isArtwork);
      caption.textContent=!actual?'No available preview.':isPreview?'Author preview '+(index+1)+' of '+unique.length+' · may show another WoW version':isArtwork?'Project artwork · no available screenshot':'Icon · no available screenshot';
      if(actual){const a=foreverElement('a','forever-preview-original','Open original ↗');a.href=actual;a.target='_blank';a.rel='noopener noreferrer';caption.append(' · ',a);}
    });
    for(const [i,b] of [...host.children].entries())b.classList.toggle('active',i===index);
  }
  for(const [i,url] of unique.entries()){
    const b=foreverElement('button','forever-thumb');b.setAttribute('aria-label','Screenshot '+(i+1));
    foreverMedia(b,url,'Preview '+(i+1));b.addEventListener('click',()=>display(i));host.append(b);
  }
  display(0);
}
function foreverDetailStats(item,extra={}){
  const host=$('foreverDetailStats');host.replaceChildren();
  const installed=foreverView.library?.packages[item.id];
  for(const [label,value] of [['Author',extra.author||item.author],['Source',item.source],['Category',item.category],['Latest release',item.version],['Installed',installed?.version||'Not installed'],['Updated',(extra.updated||item.updated)?.slice(0,10)],['Downloads',item.downloads>0?item.downloads.toLocaleString('en'):null],['License',extra.license]]){
    if(!value)continue;const row=foreverElement('div','forever-stat');row.append(foreverElement('span','',label),foreverElement('strong','',value));host.append(row);
  }
}
async function showForeverDetails(item){
  foreverView.detail=item;
  $('foreverDetailsTitle').textContent=item.name;
  $('foreverDetailsDescription').textContent=item.description;
  $('foreverDetailsMetadata').textContent=[item.author||item.source,item.category,foreverSources(item).join(' / ')].join(' · ');
  $('foreverDetailsSource').href=item.url;
  const links=$('foreverAlternateSources');links.replaceChildren();
  for(const [label,url] of [['CurseForge',item.curseforgeUrl],['Wago',item.wagoUrl],['GitHub',item.repo?'https://github.com/'+item.repo:null]]){
    if(!url||url===item.url)continue;const a=foreverElement('a','',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
  }
  $('foreverDetailsInstall').hidden=!foreverCanInstall(item);
  $('foreverDetailsInstall').textContent=foreverView.library?.packages[item.id]?'Reinstall addon':item.mode==='index'?'Check & install':'Install addon';
  $('foreverDetailsInstall').disabled=foreverView.busy;
  foreverMedia($('foreverDetailIcon'),[item.addonIcon,item.icon,item.image],item.name.slice(0,2).toUpperCase());
  foreverDetailGallery(item,item.images);foreverDetailStats(item);
  renderReadme(item.documentation||item.description,$('foreverDetailsReadme'));
  $('foreverDetails').showModal();$('foreverDetails').scrollTop=0;
  const results=await Promise.allSettled([api('foreverSourceDetails',foreverSourceArgs(item,true)),
    item.hubId?api('foreverHubDetails',{id:'hub:'+item.hubId}):Promise.resolve(null)]);
  if(foreverView.detail!==item||!$('foreverDetails').open)return;
  const h=results[1].status==='fulfilled'?results[1].value:null;
  const extra=results[0].status==='fulfilled'?results[0].value:null;
  const data=foreverApplyMedia({...item,images:[...new Set([...(item.images||[]),...(h?.images||[])])],
    documentation:item.documentation||h?.documentation,description:item.description||h?.description},extra);
  $('foreverDetailsDescription').textContent=data.description||'No description published by the author.';
  foreverMedia($('foreverDetailIcon'),[data.addonIcon,data.icon,data.image],data.name.slice(0,2).toUpperCase());
  foreverDetailGallery(data,data.images);foreverDetailStats(data,extra||{});
  renderReadme(data.documentation||data.description,$('foreverDetailsReadme'));
}
function selectForeverTab(tab){
  foreverView.tab=tab;
  for(const button of document.querySelectorAll('[data-forever-tab]'))button.classList.toggle('active',button.dataset.foreverTab===tab);
  $('foreverAddonTitle').textContent=tab==='mods'?'Forever WoW mods.':'Forever WoW addons.';
  renderForeverLibrary();
  if(tab==='updates')void refreshForeverLibrary(true);
  if(tab==='mods')void refreshForeverLibrary();
}
function renderForeverLibrary(){
  const v=foreverView,list=$('foreverLibraryList');list.replaceChildren();
  list.classList.toggle('forever-store-grid',v.tab==='discover');
  $('foreverPagination').hidden=v.tab!=='discover';
  $('foreverCatalogCredit').hidden=v.tab!=='discover';
  $('foreverLibraryToolbar').hidden=v.tab!=='discover';
  $('foreverImportPanel').hidden=v.tab!=='import';
  $('foreverUpdateAll').disabled=v.busy||!v.updates.some(x=>x.available);
  $('foreverUpdateAll').textContent='Update all'+(v.updates.some(x=>x.available)?' ('+v.updates.filter(x=>x.available).length+')':'');
  $('foreverRollbackAddon').disabled=v.busy||!v.library?.canRollback;
  $('foreverImportZip').disabled=v.busy;
  $('foreverImportRelease').disabled=v.busy;
  if(v.busy)$('foreverLibraryNotice').textContent='Working… keep the launcher open until this addon operation completes.';
  else $('foreverLibraryNotice').textContent=(v.library?'Forever build 71309 · '+v.library.installed.length+' installed addon folders · ':'Install Forever to manage files · ')+'No Tortoise files are changed.';
  if(v.tab==='discover'){
    const term=$('foreverAddonSearch').value.trim().toLowerCase(),category=$('foreverAddonCategory').value,source=$('foreverAddonSource').value,sort=$('foreverAddonSort').value;
    const rows=v.catalog.filter(x=>(!category||x.category===category||x.categories?.includes(category))&&(!source||foreverSources(x).includes(source))&&[x.name,x.description,x.category,...(x.categories||[]),x.author,x.repo].join(' ').toLowerCase().includes(term));
    if(sort==='popular')rows.sort((a,b)=>(b.downloads||0)-(a.downloads||0));
    if(sort==='recent')rows.sort((a,b)=>(Date.parse(b.updated)||0)-(Date.parse(a.updated)||0));
    if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name));
    const pages=Math.max(1,Math.ceil(rows.length/v.pageSize));v.page=Math.min(v.page,pages-1);
    for(const item of rows.slice(v.page*v.pageSize,(v.page+1)*v.pageSize))list.append(foreverStoreCard(item));
    $('foreverPageCount').textContent=rows.length?((v.page*v.pageSize+1)+'–'+Math.min(rows.length,(v.page+1)*v.pageSize)+' of '+rows.length+' addons'):'0 addons';
    $('foreverPrev').disabled=v.page===0;$('foreverNext').disabled=v.page>=pages-1;
    $('foreverAddonHeading').textContent=v.catalog.length+' addons · Original author sources · Interface 16001';
    if(v.searching)$('foreverLibraryNotice').textContent='Searching WowUp Hub…';
  }else if(v.tab==='installed'){
    for(const item of v.library?.installed||[]){
      const actions=[];
      if(item.packageId&&!item.protected)actions.push(foreverButton('Remove package',()=>{if(confirm('Remove the managed package containing '+item.name+'? SavedVariables are kept.'))void foreverAction('foreverAddonRemove',{id:item.packageId});}));
      list.append(foreverCard(item.name,item.title||'Installed addon folder',(item.version||'Version unknown')+' · '+(item.toc||'No matching TOC'),actions,item.protected?'Built-in':item.compatible?(item.packageId?'Managed · 16001':'Unmanaged · 16001'):'Compatibility not confirmed'));
    }
    if(v.library?.missing?.length)list.append(foreverElement('pre','results','Missing dependencies (built-in APIs may not appear as folders):\n'+v.library.missing.map(x=>x.addon+' → '+x.dependency).join('\n')));
  }else if(v.tab==='updates'){
    list.append(foreverButton('Check GitHub releases',()=>refreshForeverLibrary(true)));
    for(const item of v.updates){
      const title=v.catalog.find(x=>x.id===item.id)?.name||item.name||item.id;
      list.append(foreverCard(title,item.error||('Installed: '+item.installed+' · Available: '+item.latest),'Original author release',item.available?[foreverButton('Update',()=>foreverAction('foreverAddonInstall',{id:item.id}),true)]:[],item.error?'Check failed':item.available?'Update available':'Current'));
    }
  }else if(v.tab==='packs'){
    for(const pack of v.packs)list.append(foreverCard(pack.name,pack.description,pack.items.map(id=>v.catalog.find(x=>x.id===id)?.name||id).join(' · '),[foreverButton('Install pack',()=>foreverAction('foreverAddonPack',{id:pack.id}),true)],'Curated pack'));
  }else if(v.tab==='mods'){
    list.append(foreverElement('p','footnote','Graphics profiles change only selected Forever configuration settings. Asset replacement and native DLL mods are not supported.'));
    for(const profile of v.profiles)list.append(foreverCard(profile.name,profile.description,Object.entries(profile.values).map(([k,x])=>k+': '+x).join(' · '),[foreverButton('Apply profile',()=>foreverAction('foreverGraphicsApply',{id:profile.id}),true)],v.graphics?.active?.id===profile.id?'Active':'Config profile'));
    if(v.graphics?.canRestore)list.append(foreverButton('Restore previous graphics settings',()=>foreverAction('foreverGraphicsRestore')));
    for(const item of v.catalog.filter(x=>x.category==='Graphics')){
      list.append(foreverCard(item.name,item.description,item.source,[foreverButton('Details',()=>showForeverDetails(item)),foreverCanInstall(item)?foreverButton('Install addon',()=>foreverAction('foreverAddonInstall',{id:item.id}),true):foreverLink(item)],'Graphics addon'));
    }
  }
  if(!list.childNodes.length&&v.tab!=='import')list.append(foreverElement('p','footnote','No matching entries.'));
}
async function refreshForeverLibrary(updates=false){
  if(foreverView.busy)return;
  try{
    const data=await api('foreverAddonCatalog');Object.assign(foreverView,{curated:data.items,index:data.index||[],media:data.media||{},sourceMedia:data.sourceMedia||{},packs:data.packs,profiles:data.profiles});
    foreverMergeHub(foreverView.hub.length?[]:data.hub||[]);renderForeverLibrary();
    if(!foreverView.hubLoaded||updates){
      foreverView.hubLoaded=true;
      void api('foreverHubSearch',{query:'',force:updates}).then(r=>{foreverMergeHub(r.items);renderForeverLibrary();}).catch(()=>{foreverView.hubLoaded=false;});
    }
    if(!foreverView.indexLoaded||updates){
      foreverView.indexLoaded=true;
      void api('foreverOpenRefresh').then(r=>{foreverView.index=r.items;foreverCatalogMerge();foreverCategoryOptions();renderForeverLibrary();}).catch(()=>{foreverView.indexLoaded=false;});
    }
    try{foreverView.library=await api('foreverAddonLibrary');}catch{foreverView.library=null;}
    if(foreverView.library&&(updates||foreverView.tab==='updates'))foreverView.updates=await api('foreverAddonUpdates',{force:updates});
    if(foreverView.library&&foreverView.tab==='mods')foreverView.graphics=await api('foreverGraphicsStatus');
    renderForeverLibrary();
  }catch(error){foreverError(error);}
}
async function foreverAction(action,args={}){
  if(foreverView.busy)return;
  foreverView.busy=true;$('foreverLibraryError').hidden=true;renderForeverLibrary();
  try{
    const result=await api(action,args);
    if(result.results?.some(x=>!x.ok))throw Error(result.results.map(x=>x.id+': '+(x.ok?'installed':x.error)).join('\n'));
    message('Forever operation completed.');
  }catch(error){foreverError(error);message(error.message,true);}
  finally{foreverView.busy=false;await refreshForeverLibrary(foreverView.tab==='updates');}
}
for(const b of document.querySelectorAll('[data-forever-tab]'))b.addEventListener('click',()=>selectForeverTab(b.dataset.foreverTab));
for(const id of ['foreverAddonCategory','foreverAddonSource','foreverAddonSort'])$(id).addEventListener('change',()=>{foreverView.page=0;renderForeverLibrary();});
$('foreverAddonSearch').addEventListener('input',()=>{
  const v=foreverView;v.page=0;clearTimeout(v.searchTimer);const generation=++v.searchId;
  const query=$('foreverAddonSearch').value.trim();v.searching=query.length>=2;renderForeverLibrary();
  if(!v.searching)return;
  v.searchTimer=setTimeout(async()=>{
    try{const r=await api('foreverHubSearch',{query});if(generation===v.searchId)foreverMergeHub(r.items);}
    catch{/* Local snapshot remains searchable. */}
    finally{if(generation===v.searchId){v.searching=false;renderForeverLibrary();}}
  },350);
});
$('foreverPrev').addEventListener('click',()=>{foreverView.page--;renderForeverLibrary();$('foreverAddons').scrollTop=0;});
$('foreverNext').addEventListener('click',()=>{foreverView.page++;renderForeverLibrary();$('foreverAddons').scrollTop=0;});
$('foreverLibraryRefresh').addEventListener('click',()=>refreshForeverLibrary(true));
$('foreverUpdateAll').addEventListener('click',()=>foreverAction('foreverAddonUpdateAll'));
$('foreverImportZip').addEventListener('click',()=>foreverAction('foreverAddonImport',{filename:$('foreverZipPath').value.trim().replace(/^"|"$/g,'')}));
$('foreverImportRelease').addEventListener('click',()=>foreverAction('foreverAddonGitHubImport',{url:$('foreverReleaseUrl').value.trim()}));
$('foreverRollbackAddon').addEventListener('click',()=>foreverAction('foreverAddonRollback'));
$('foreverDetailsClose').addEventListener('click',()=>$('foreverDetails').close());
$('foreverDetailsInstall').addEventListener('click',()=>{const id=foreverView.detail?.id;$('foreverDetails').close();if(id)void foreverAction('foreverAddonInstall',{id});});
$('foreverCopyLibraryError').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText($('foreverLibraryErrorText').textContent);message('Error details copied.');}
  catch{const r=document.createRange();r.selectNodeContents($('foreverLibraryErrorText'));const s=window.getSelection();s.removeAllRanges();s.addRange(r);}
});
