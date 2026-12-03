const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { PairingClient, OPERATIONS } = require('./pairing.cjs');

function publicHttps(value) {
  if (typeof value !== 'string' || value.length > 8192 || /[\u0000-\u0020\u007f]/u.test(value)) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.') || url.port || /[:\[\]]/u.test(host) || /^[\d.]+$/u.test(host)) return false;
  if (/(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|onion|invalid)$/u.test(host)
    || /(?:^|\.)(?:localtest\.me|lvh\.me|nip\.io|sslip\.io|localhost\.direct)$/u.test(host)) return false;
  return true;
}

function argumentsFor(op, args) {
  if (!OPERATIONS.has(op) || !args || typeof args !== 'object' || Array.isArray(args)) throw new Error('invalid-operation');
  const allowed = { open: ['url'], metadata: ['hostname'], click: ['selector', 'url'] }[op] ?? [];
  if (Object.keys(args).some(key => !allowed.includes(key))) throw new Error('invalid-arguments');
  if ((op === 'open' || op === 'click') && !publicHttps(args.url)) throw new Error('invalid-url');
  if (op === 'click' && (typeof args.selector !== 'string' || !args.selector.trim() || args.selector.length > 2048)) throw new Error('invalid-selector');
  if (op === 'metadata' && (typeof args.hostname !== 'string' || args.hostname.length > 253 || !/^[a-z0-9.-]+$/iu.test(args.hostname))) throw new Error('invalid-hostname');
  return JSON.parse(JSON.stringify(args));
}

function createElectronSurface(electron, { pageAction, request, now = Date.now, executionTimeout = 10000 } = {}) {
  if (typeof pageAction !== 'function') throw new Error('missing-page-action');
  const { BrowserWindow, session, ipcMain } = electron;
  const sessionId = randomUUID(), tabId = randomUUID();
  const controlUrl = pathToFileURL(path.join(__dirname, 'control.html')).href;
  const controlSession = session.fromPartition(`academic-control-${randomUUID()}`, { cache: false });
  const pageSession = session.fromPartition(`academic-page-${randomUUID()}`, { cache: false });
  const preferences = { sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
    webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, devTools: false, safeDialogs: true, navigateOnDragDrop: false, spellcheck: false };
  const controlWindow = new BrowserWindow({ width: 580, height: 600, title: 'Academic Proxy — Local Control', webPreferences: { ...preferences, session: controlSession, preload: path.join(__dirname, 'preload.cjs') } });
  const pageWindow = new BrowserWindow({ width: 1200, height: 850, title: 'Academic Proxy — Isolated Page', webPreferences: { ...preferences, session: pageSession } });
  controlWindow.removeMenu(); pageWindow.removeMenu();
  const page = pageWindow.webContents, control = controlWindow.webContents;
  const removers = [];
  let closed = false, busy = false, navigation = 0, manualDownload = null;
  const listen = (target, name, handler) => { target.on(name, handler); removers.push(() => target.removeListener(name, handler)); };
  const notify = (channel, value) => { try { if (!control.isDestroyed()) control.send(channel, value); } catch {} };
  const send = status => notify('academic-proxy:status', { status });
  const location = () => notify('academic-proxy:location', { origin: publicHttps(page.getURL()) ? new URL(page.getURL()).origin : 'about:blank' });
  const denyNavigation = event => event.preventDefault();
  const navGuard = (event, candidate) => { const url = typeof candidate === 'string' ? candidate : event.url; if (!publicHttps(url)) event.preventDefault(); };
  const changedPage = (event, url, inPlace, isMainFrame) => { if (isMainFrame !== false) { navigation++; manualDownload = null; } };
  for (const contents of [control, page]) {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    listen(contents, 'will-attach-webview', denyNavigation);
    listen(contents, 'will-prevent-unload', event => event.preventDefault());
  }
  for (const eventName of ['will-navigate', 'will-redirect', 'will-frame-navigate']) {
    listen(control, eventName, denyNavigation);
    listen(page, eventName, navGuard);
  }
  listen(page, 'did-start-navigation', changedPage);
  listen(page, 'did-navigate-in-page', (event, url, isMainFrame) => { changedPage(event, url, true, isMainFrame); location(); });
  listen(page, 'did-navigate', location);
  listen(page, 'did-finish-load', location);
  listen(control, 'did-finish-load', location);
  for (const current of [controlSession, pageSession]) {
    current.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    current.setPermissionCheckHandler(() => false);
    current.setDevicePermissionHandler?.(() => false);
  }
  const assets = new Set(['control.html', 'control.js', 'control.css'].map(name => pathToFileURL(path.join(__dirname, name)).href));
  controlSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => callback({ cancel: !assets.has(details.url) }));
  pageSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => callback({ cancel: !publicHttps(details.url) }));
  listen(controlSession, 'will-download', event => event.preventDefault());
  listen(pageSession, 'will-download', (event, item, contents) => {
    const allowed = manualDownload && now() <= manualDownload.until && manualDownload.url === page.getURL() && contents === page && item.getMimeType() === 'application/pdf';
    manualDownload = null;
    if (!allowed) { event.preventDefault(); send('download-blocked'); return; }
    item.setSaveDialogOptions({ title: 'Save PDF manually', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    send('manual-save-dialog');
  });

  async function execute(op, args) {
    const safeArgs = argumentsFor(op, args);
    if (closed || page.isDestroyed() || busy) throw new Error('surface-unavailable');
    const initialUrl = page.getURL();
    if (!publicHttps(initialUrl)) throw new Error('manual-navigation-required');
    if (op === 'click' && safeArgs.url !== initialUrl) throw new Error('page-changed');
    busy = true;
    const started = navigation;
    let timer;
    try {
      const script = `(${pageAction.toString()})(${JSON.stringify(op)},${JSON.stringify(safeArgs)})`;
      const result = await Promise.race([
        page.executeJavaScriptInIsolatedWorld(1001, [{ code: script }], false),
        new Promise((_resolve, reject) => { timer = setTimeout(() => { pageWindow.destroy(); reject(new Error('page-timeout')); }, executionTimeout); }),
      ]);
      const openedTarget = op === 'open' && result?.opened === true && new URL(initialUrl).origin === new URL(safeArgs.url).origin
        && result.url === new URL(safeArgs.url).href && page.getURL() === result.url;
      if (closed || page.isDestroyed() || started !== navigation && !openedTarget || !publicHttps(page.getURL())) throw new Error('page-changed');
      if (op === 'identity') return { url: page.getURL(), sessionId, tabId };
      return result;
    } finally { clearTimeout(timer); busy = false; }
  }

  const pairing = new PairingClient({ execute, request, changed: send });
  const trusted = event => !closed && event.sender === control && event.senderFrame === control.mainFrame && event.senderFrame?.url === controlUrl && control.getURL() === controlUrl;
  const controlAction = async (event, action, value) => {
    if (!trusted(event)) return { ok: false, error: 'request-denied' };
    try {
      if (action === 'pair' && typeof value === 'string') await pairing.connect(value);
      else if (action === 'disconnect' && value === undefined) { if (busy) await dispose(); else await pairing.disconnect(); }
      else if (action === 'navigate' && publicHttps(value) && !busy) { manualDownload = null; navigation++; await pageWindow.loadURL(value); pageWindow.show(); }
      else if (action === 'manual-download' && value === undefined && !busy && publicHttps(page.getURL())) { manualDownload = { url: page.getURL(), until: now() + 60000 }; send('manual-download-armed'); }
      else throw new Error('invalid-request');
      return { ok: true };
    } catch { return { ok: false, error: 'request-failed' }; }
  };
  ipcMain.handle('academic-proxy:control', controlAction);
  let disposal;
  const dispose = () => disposal ??= (async () => {
    closed = true; manualDownload = null;
    ipcMain.removeHandler('academic-proxy:control');
    for (const remove of removers.reverse()) remove();
    if (!pageWindow.isDestroyed()) pageWindow.destroy();
    if (!controlWindow.isDestroyed()) controlWindow.destroy();
    await pairing.disconnect();
    await Promise.allSettled([pageSession, controlSession].map(current => Promise.resolve().then(() => current.clearStorageData())));
  })();
  listen(pageWindow, 'closed', () => { void dispose(); });
  listen(controlWindow, 'closed', () => { void dispose(); });
  listen(page, 'render-process-gone', () => { void dispose(); });
  const ready = controlWindow.loadURL(controlUrl);
  return { ready, execute, dispose, controlWindow, pageWindow, pairing };
}

module.exports = { createElectronSurface, publicHttps, argumentsFor };
