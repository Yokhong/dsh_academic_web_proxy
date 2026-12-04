const { randomUUID } = require('node:crypto');
const { createDownloadManager, UUID } = require('./download.cjs');

const OPERATIONS = new Set(['open', 'inspect', 'identity', 'href', 'metadata', 'controls', 'click', 'armDownload', 'downloadState', 'cancelDownload']);

function publicHttps(value) {
  if (typeof value !== 'string' || !value || value.length > 4096 || /[\p{Cc}\p{Cf}\p{Cs}\s]/u.test(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && host.includes('.') && !host.endsWith('.') && !/[:\[\]]|^[\d.]+$/u.test(host)
      && !/(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|onion|invalid)$/u.test(host)
      && !/(?:^|\.)(?:localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/u.test(host);
  } catch { return false; }
}

function argumentsFor(op, args) {
  if (!OPERATIONS.has(op) || !args || typeof args !== 'object' || Array.isArray(args)) throw new Error('invalid-operation');
  const allowed = { open: ['url'], metadata: ['hostname'], click: ['selector', 'url'], armDownload: ['url', 'directory', 'id'], downloadState: ['id'], cancelDownload: ['id'] }[op] ?? [];
  if (Object.keys(args).length !== allowed.length || allowed.some(key => typeof args[key] !== 'string') || Object.keys(args).some(key => !allowed.includes(key))) throw new Error('invalid-arguments');
  if (allowed.includes('url') && !publicHttps(args.url)) throw new Error('invalid-url');
  if (allowed.includes('id') && !UUID.test(args.id)) throw new Error('invalid-arguments');
  if (op === 'armDownload' && (!args.directory || args.directory.length > 4096 || /[\p{Cc}\p{Cf}]/u.test(args.directory))) throw new Error('invalid-arguments');
  if (op === 'click' && (!args.selector.trim() || args.selector.length > 2048 || /[\p{Cc}\p{Cf}]/u.test(args.selector))) throw new Error('invalid-selector');
  if (op === 'metadata' && (args.hostname.length > 253 || args.hostname && !/^[a-z\d.-]+$/iu.test(args.hostname))) throw new Error('invalid-hostname');
  return { ...args };
}

function createElectronSurface(electron, { pageAction, now = Date.now, executionTimeout = 12000, onClosed = () => {}, downloadOptions = {} } = {}) {
  if (typeof pageAction !== 'function') throw new Error('missing-page-action');
  const { BrowserWindow, session } = electron;
  const tabId = randomUUID();
  const pageSession = session.fromPartition(`academic-page-${randomUUID()}`, { cache: false });
  const pageWindow = new BrowserWindow({ width: 1200, height: 850, show: true, title: 'Academic Proxy — Ready', fullscreenable: false, webPreferences: {
    sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
    webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, devTools: false, safeDialogs: true, navigateOnDragDrop: false, spellcheck: false, session: pageSession
  } });
  pageWindow.removeMenu();
  const page = pageWindow.webContents;
  let closed = false;
  let busy = false;
  let navigation = 0;
  let lastNavigationUrl = null;
  let trustedOrigin = null;
  let disposal;
  const removers = [];
  const downloads = createDownloadManager({ page, pageSession, publicHttps, now, ...downloadOptions });
  const listen = (target, name, handler) => { target.on(name, handler); removers.push(() => target.removeListener(name, handler)); };
  const location = () => page.getURL() || 'about:blank';
  const title = () => { if (!closed) pageWindow.setTitle(publicHttps(location()) ? `Academic Proxy — ${new URL(location()).origin}` : 'Academic Proxy — Ready'); };
  const dispose = () => {
    if (disposal) return disposal;
    closed = true;
    downloads.dispose();
    for (const remove of removers.reverse()) remove();
    disposal = Promise.resolve().then(async () => {
      if (!pageWindow.isDestroyed()) pageWindow.destroy();
      await Promise.allSettled([Promise.resolve().then(() => pageSession.clearStorageData()), Promise.resolve().then(() => pageSession.clearCache())]);
      try { onClosed(); } catch {}
    });
    return disposal;
  };
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  listen(page, 'will-attach-webview', event => event.preventDefault());
  for (const eventName of ['will-navigate', 'will-redirect', 'will-frame-navigate']) listen(page, eventName, (event, candidate) => { if (!publicHttps(typeof candidate === 'string' ? candidate : event.url)) event.preventDefault(); });
  listen(page, 'page-title-updated', event => { event.preventDefault(); title(); });
  listen(page, 'did-start-navigation', (_event, url, _inPlace, isMainFrame) => {
    if (isMainFrame === false) return;
    navigation++;
    lastNavigationUrl = url;
    downloads.changed(url, false);
  });
  listen(page, 'did-navigate', (_event, url) => { downloads.changed(url, true); title(); });
  listen(page, 'did-navigate-in-page', (_event, url, isMainFrame) => { if (isMainFrame !== false) { navigation++; downloads.changed(url, true); title(); } });
  listen(page, 'did-finish-load', title);
  listen(pageWindow, 'closed', () => { void dispose(); });
  listen(page, 'render-process-gone', () => { void dispose(); });
  pageSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  pageSession.setPermissionCheckHandler(() => false);
  pageSession.setDevicePermissionHandler?.(() => false);
  pageSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => callback({ cancel: !publicHttps(details.url) }));

  const runPage = async (op, args) => {
    const before = location();
    const started = navigation;
    if (!publicHttps(before)) throw new Error('page-unavailable');
    const script = `(${pageAction.toString()})(${JSON.stringify(op)},${JSON.stringify(args)})`;
    const result = await page.executeJavaScriptInIsolatedWorld(1001, [{ code: script }], false);
    const expectedDownloadNavigation = op === 'click' && lastNavigationUrl === args.destination && before === location();
    if (closed || page.isDestroyed() || before !== location() || started !== navigation && !expectedDownloadNavigation) throw new Error('page-changed');
    if (Buffer.byteLength(JSON.stringify(result) ?? '', 'utf8') > 131072) throw new Error('page-result-refused');
    return result;
  };
  const inspection = async () => {
    const result = await runPage('inspect', {});
    if (!result || !['ready', 'login', 'challenge'].includes(result.kind) || result.url !== location() || result.readyState !== 'complete') throw new Error('page-unavailable');
    trustedOrigin = new URL(result.url).origin;
    return result;
  };
  const blocked = result => ({ url: result.url, challenge: { blocked: true, kind: result.kind } });
  const operation = async (op, args) => {
    if (op === 'downloadState') return downloads.state(args);
    if (op === 'cancelDownload') return downloads.cancel(args);
    const initial = location();
    if (op === 'identity') return { tabId, url: initial === 'about:blank' ? null : initial, ...(initial === 'about:blank' ? { empty: true } : {}) };
    if (op === 'href') return initial === 'about:blank' ? null : initial;
    if (op === 'open') {
      if (initial !== 'about:blank') {
        if (!publicHttps(initial) || new URL(initial).origin !== trustedOrigin) return { url: initial, manual: true, reason: 'unverified-origin' };
        const oldPage = await inspection();
        if (oldPage.kind !== 'ready') return blocked(oldPage);
        if (initial === args.url) return { opened: true, url: initial };
      }
      downloads.changed(args.url, true);
      await pageWindow.loadURL(args.url);
      const actual = location();
      if (!publicHttps(actual) || page.isLoadingMainFrame?.()) throw new Error('navigation-failed');
      trustedOrigin = new URL(args.url).origin;
      if (new URL(actual).origin === trustedOrigin) {
        const landed = await inspection();
        if (landed.kind !== 'ready') return blocked(landed);
      } else return { url: actual, manual: true, reason: 'unverified-origin' };
      return { opened: true, url: actual };
    }
    if (!publicHttps(initial)) throw new Error('page-unavailable');
    if (op === 'inspect') return inspection();
    if (new URL(initial).origin !== trustedOrigin) throw new Error('page-unverified');
    if (op === 'armDownload') {
      const current = await inspection();
      if (current.kind !== 'ready') return blocked(current);
      return downloads.arm(args);
    }
    if (op === 'click') {
      if (args.url !== initial) throw new Error('page-changed');
      const prepared = await runPage('prepareClick', args);
      if (prepared?.prepared !== true || prepared.url !== initial || prepared.selector !== args.selector || !publicHttps(prepared.destination)) { downloads.clicked(false); return prepared?.challenge ? prepared : { clicked: false, url: initial }; }
      downloads.beginClick(initial, prepared.destination);
      try {
        const result = await runPage('click', { ...args, destination: prepared.destination });
        downloads.clicked(result?.clicked === true);
        return result;
      } catch (error) { downloads.clicked(false); throw error; }
    }
    return runPage(op, args);
  };
  const execute = async (op, args) => {
    const safeArgs = argumentsFor(op, args);
    if (closed || page.isDestroyed() || busy) throw new Error('surface-unavailable');
    busy = true;
    let timer;
    try {
      return await Promise.race([operation(op, safeArgs), new Promise((_resolve, reject) => {
        timer = setTimeout(() => { void dispose(); reject(new Error('page-timeout')); }, executionTimeout);
      })]);
    } finally { clearTimeout(timer); busy = false; }
  };
  const ready = Promise.resolve().then(() => { if (closed) throw new Error('surface-unavailable'); pageWindow.show(); });
  return { ready, execute, dispose, pageWindow };
}

module.exports = { createElectronSurface, publicHttps, argumentsFor, OPERATIONS };
