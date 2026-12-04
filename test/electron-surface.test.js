import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile, readFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createElectronSurface, publicHttps, argumentsFor } = require('../electron/surface.cjs');
const { createDownloadManager, MAX_PDF_BYTES } = require('../electron/download.cjs');
const { attachParentChannel } = require('../electron/ipc.cjs');
const PAGE = 'https://publisher.example/article/123';
const DESTINATION = 'https://publisher.example/pdf/paper.pdf';
const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

test('the official import-style Electron entry starts without require.main equality and refuses a missing inherited channel', async () => {
  const source = await readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  function importedEntry({ type = 'browser', connected = true, effective = [], argv = [], removable = true } = {}) {
    const calls = [];
    const switches = new Set(effective);
    const app = Object.assign(new EventEmitter(), {
      commandLine: { hasSwitch: name => switches.has(name), removeSwitch(name) { calls.push(`removed:${name}`); if (removable) switches.delete(name); } }, setName() {}, setPath() {}, setAppLogsPath() {},
      enableSandbox() { calls.push('sandbox'); }, whenReady() { calls.push('ready'); return new Promise(() => {}); },
      exit(code) { calls.push(`exit:${code}`); },
    });
    function load(name) {
      if (name === 'electron') return { app };
      if (name === 'node:fs') return { mkdtempSync() { calls.push('ephemeral'); return 'synthetic-runtime'; } };
      if (name === 'node:os') return { tmpdir() { return 'synthetic-temp'; } };
      if (name === './surface.cjs' || name === './ipc.cjs') return {};
      return require(name);
    }
    load.main = { id: 'bundled-default-app' };
    const entryModule = { id: 'imported-plugin-entry', exports: {} };
    assert.notEqual(load.main, entryModule);
    runInNewContext(source, { module: entryModule, require: load, process: { type, argv, versions: { electron: '45.6.1' }, env: {}, connected, ...(connected ? { send() {} } : {}) } });
    return calls;
  }
  const connected = importedEntry();
  const disconnected = importedEntry({ connected: false });
  const renderer = importedEntry({ type: 'renderer' });
  const bakedIn = importedEntry({ effective: ['allow-file-access-from-files'] });
  const callerSupplied = importedEntry({ effective: ['allow-file-access-from-files'], argv: ['--allow-file-access-from-files'] });
  const unremovable = importedEntry({ effective: ['allow-file-access-from-files'], removable: false });
  const dangerous = importedEntry({ effective: ['disable-web-security'] });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(connected, ['ephemeral','sandbox','ready']);
  assert.deepEqual(disconnected, ['exit:1']);
  assert.deepEqual(renderer, []);
  assert.deepEqual(bakedIn, ['removed:allow-file-access-from-files','ephemeral','sandbox','ready']);
  assert.deepEqual(callerSupplied, ['exit:1']);
  assert.deepEqual(unremovable, ['removed:allow-file-access-from-files','exit:1']);
  assert.deepEqual(dangerous, ['exit:1']);
});

function event() { return { prevented: false, preventDefault() { this.prevented = true; } }; }

function surfaceFixture(options = {}) {
  const windows = [];
  const sessions = [];
  const calls = [];
  const fixture = { windows, sessions, calls, redirects: null, kind: 'ready', closed: 0 };
  class Contents extends EventEmitter {
    constructor() { super(); this.url = 'about:blank'; this.destroyed = false; }
    getURL() { return this.url; }
    isDestroyed() { return this.destroyed; }
    isLoadingMainFrame() { return false; }
    setWindowOpenHandler(handler) { this.windowOpenHandler = handler; }
    executeJavaScriptInIsolatedWorld(world, scripts, gesture) {
      assert.equal(world, 1001);
      assert.equal(gesture, false);
      assert.equal(scripts.length, 1);
      return Promise.resolve(runInNewContext(scripts[0].code, { __respond: (op, args) => {
        calls.push({ op, args: JSON.parse(JSON.stringify(args)) });
        if (fixture.respond) return fixture.respond(op, args);
        if (op === 'inspect') return { kind: fixture.kind, url: this.url, readyState: 'complete', title: 'Synthetic document' };
        if (op === 'prepareClick') return { prepared: true, url: this.url, selector: args.selector, destination: DESTINATION };
        if (op === 'click') return { clicked: true, url: this.url };
        return { url: this.url };
      } }));
    }
  }
  class Window extends EventEmitter {
    constructor(settings) { super(); this.settings = settings; this.webContents = new Contents(); this.destroyed = false; windows.push(this); }
    removeMenu() { this.menuRemoved = true; }
    show() { this.shown = true; }
    setTitle(title) { this.title = title; }
    isDestroyed() { return this.destroyed; }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.webContents.destroyed = true; this.emit('closed'); }
    async loadURL(url) {
      fixture.loaded = url;
      if (fixture.waitLoad) await fixture.waitLoad;
      this.webContents.emit('did-start-navigation', {}, url, false, true);
      this.webContents.url = fixture.redirects || url;
      this.webContents.emit('did-navigate', {}, this.webContents.url);
      this.webContents.emit('did-finish-load');
    }
  }
  const electron = { BrowserWindow: Window, session: { fromPartition(partition, settings) {
    const current = new EventEmitter();
    Object.assign(current, { partition, settings, cleared: 0, cacheCleared: 0,
      setPermissionRequestHandler(handler) { this.permission = handler; }, setPermissionCheckHandler(handler) { this.check = handler; }, setDevicePermissionHandler(handler) { this.device = handler; },
      async clearStorageData() { this.cleared++; }, async clearCache() { this.cacheCleared++; },
      webRequest: { onBeforeRequest(filter, handler) { current.requestGuard = handler; } }
    });
    sessions.push(current);
    return current;
  } } };
  fixture.surface = createElectronSurface(electron, { pageAction: function fixedAction(op, args) { return globalThis.__respond(op, args); }, onClosed: () => { fixture.closed++; }, ...options });
  fixture.page = fixture.surface.pageWindow.webContents;
  return fixture;
}

test('one visible isolated window has no pairing, preload or browser-control ports', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.ready;
  assert.equal(fixture.windows.length, 1);
  assert.equal(fixture.windows[0].shown, true);
  const preferences = fixture.windows[0].settings.webPreferences;
  assert.equal(preferences.sandbox, true);
  assert.equal(preferences.contextIsolation, true);
  for (const flag of ['nodeIntegration', 'nodeIntegrationInWorker', 'nodeIntegrationInSubFrames', 'webviewTag', 'devTools', 'allowRunningInsecureContent']) assert.equal(preferences[flag], false);
  assert.equal(preferences.preload, undefined);
  assert.equal(fixture.sessions[0].partition.startsWith('persist:'), false);
  assert.deepEqual(fixture.page.windowOpenHandler({ url: PAGE }), { action: 'deny' });
  assert.equal(fixture.calls.length, 0);
});

test('initial identity is explicitly empty and does not inspect a local page', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  const identity = await fixture.surface.execute('identity', {});
  assert.equal(identity.url, null);
  assert.equal(identity.empty, true);
  assert.match(identity.tabId, /^[a-f\d-]{36}$/u);
  assert.equal(await fixture.surface.execute('href', {}), null);
  await assert.rejects(fixture.surface.execute('inspect', {}), /page-unavailable/u);
  assert.equal(fixture.calls.length, 0);
});

test('the first open waits for actual navigation and returns the committed URL', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  let release;
  fixture.waitLoad = new Promise(resolve => { release = resolve; });
  let settled = false;
  const opening = fixture.surface.execute('open', { url: PAGE }).then(value => { settled = true; return value; });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(fixture.calls.length, 0);
  release();
  assert.deepEqual(await opening, { opened: true, url: PAGE });
  assert.equal(fixture.windows[0].title, 'Academic Proxy — https://publisher.example');
  assert.equal(fixture.calls.length, 1);
  assert.equal(fixture.calls[0].op, 'inspect');
});

test('same-window cross-origin open is explicit and checks the original page for a wall', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.execute('open', { url: PAGE });
  const other = 'https://second-publisher.example/article/7';
  assert.deepEqual(await fixture.surface.execute('open', { url: other }), { opened: true, url: other });
  assert.equal(fixture.windows.length, 1);
  fixture.kind = 'challenge';
  const result = await fixture.surface.execute('open', { url: PAGE });
  assert.equal(result.challenge.blocked, true);
  assert.equal(result.opened, undefined);
  assert.equal(fixture.loaded, other);
});

test('same URL is never refreshed and login pages cannot be navigated away automatically', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.execute('open', { url: PAGE });
  fixture.loaded = null;
  assert.deepEqual(await fixture.surface.execute('open', { url: PAGE }), { opened: true, url: PAGE });
  assert.equal(fixture.loaded, null);
  fixture.kind = 'login';
  assert.equal((await fixture.surface.execute('open', { url: 'https://publisher.example/article/next' })).challenge.kind, 'login');
  assert.equal(fixture.loaded, null);
});

test('an unfamiliar redirected origin stays manual without reading that DOM', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  fixture.redirects = 'https://sso.example/login';
  assert.deepEqual(await fixture.surface.execute('open', { url: PAGE }), { url: fixture.redirects, manual: true, reason: 'unverified-origin' });
  assert.equal(fixture.calls.length, 0);
  assert.equal((await fixture.surface.execute('open', { url: PAGE })).reason, 'unverified-origin');
  assert.equal(fixture.calls.length, 0);
  await assert.rejects(fixture.surface.execute('controls', {}), /page-unverified/u);
  fixture.kind = 'login';
  assert.equal((await fixture.surface.execute('inspect', {})).kind, 'login');
  assert.equal(fixture.calls.length, 1);
});

test('unsafe URLs, permission requests and page-created windows are denied', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  for (const url of ['http://publisher.example/', 'file:///C:/private', 'https://user:secret@publisher.example/', 'https://127.0.0.1/', 'https://intranet/', 'https://printer.local/', 'https://publisher.example:8443/', 'https://publisher.example./']) {
    assert.equal(publicHttps(url), false);
    await assert.rejects(fixture.surface.execute('open', { url }), /invalid-url/u);
    const navigation = event();
    fixture.page.emit('will-navigate', navigation, url);
    assert.equal(navigation.prevented, true);
    let result;
    fixture.sessions[0].requestGuard({ url }, value => { result = value; });
    assert.equal(result.cancel, true);
  }
  let allowed;
  fixture.sessions[0].permission(fixture.page, 'camera', value => { allowed = value; });
  assert.equal(allowed, false);
  assert.equal(fixture.sessions[0].check(), false);
  assert.equal(fixture.sessions[0].device(), false);
  assert.equal(fixture.windows[0].settings.fullscreenable, false);
});

test('page titles cannot impersonate the native address display', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.execute('open', { url: PAGE });
  const changed = event();
  fixture.page.emit('page-title-updated', changed, 'Trusted institution');
  assert.equal(changed.prevented, true);
  assert.equal(fixture.windows[0].title, 'Academic Proxy — https://publisher.example');
});

test('click uses an internal prepared target and exposes neither directory nor target URL', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.execute('open', { url: PAGE });
  const result = await fixture.surface.execute('click', { selector: '#pdf', url: PAGE });
  assert.deepEqual(result, { clicked: true, url: PAGE });
  assert.deepEqual(fixture.calls.slice(-2).map(call => call.op), ['prepareClick', 'click']);
  assert.deepEqual(fixture.calls.at(-1).args, { selector: '#pdf', url: PAGE, destination: DESTINATION });
  assert.equal(fixture.calls.some(call => Object.hasOwn(call.args, 'directory')), false);
  assert.throws(() => argumentsFor('prepareClick', { selector: '#pdf', url: PAGE }), /invalid-operation/u);
});

test('timeouts destroy the single window instead of retrying or creating another', async () => {
  const fixture = surfaceFixture({ executionTimeout: 20 });
  await fixture.surface.execute('open', { url: PAGE });
  fixture.respond = () => new Promise(() => {});
  await assert.rejects(fixture.surface.execute('inspect', {}), /page-timeout/u);
  await fixture.surface.dispose();
  assert.equal(fixture.windows.length, 1);
  assert.equal(fixture.page.isDestroyed(), true);
  assert.equal(fixture.sessions[0].cleared, 1);
  assert.equal(fixture.sessions[0].cacheCleared, 1);
});

test('closing the original window disposes its session and rejects later operations', async () => {
  const fixture = surfaceFixture();
  await fixture.surface.ready;
  fixture.windows[0].destroy();
  await fixture.surface.dispose();
  assert.equal(fixture.closed, 1);
  await assert.rejects(fixture.surface.execute('identity', {}), /surface-unavailable/u);
});

async function downloadFixture(context, options = {}) {
  const parent = fileURLToPath(new URL('./tmp/', import.meta.url));
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, 'electron-download-test-'));
  const directory = path.join(root, `.academic-electron-${randomUUID()}`);
  await mkdir(directory);
  const page = { getURL: () => PAGE };
  const pageSession = new EventEmitter();
  const timers = [];
  const fixture = { directory, root, page, pageSession, timers, time: 0, id: randomUUID() };
  fixture.manager = createDownloadManager({ page, pageSession, publicHttps, now: () => fixture.time, schedule: (callback, delay) => { const timer = { callback, delay }; timers.push(timer); return timer; }, cancelTimer: timer => { if (timer) timer.cancelled = true; }, ...options });
  fixture.arm = () => fixture.manager.arm({ id: fixture.id, directory, url: PAGE });
  fixture.begin = () => fixture.manager.beginClick(PAGE, DESTINATION);
  fixture.state = () => fixture.manager.state({ id: fixture.id }).state;
  fixture.item = (overrides = {}) => {
    const item = new EventEmitter();
    Object.assign(item, { received: 0, total: PDF.length, mime: 'application/pdf', chain: [DESTINATION], cancelled: 0,
      getMimeType() { return this.mime; }, getURLChain() { return this.chain; }, getURL() { return this.chain.at(-1); }, getTotalBytes() { return this.total; }, getReceivedBytes() { return this.received; },
      setSavePath(value) { this.savePath = value; }, cancel() { this.cancelled++; this.emit('done', {}, 'cancelled'); }, ...overrides
    });
    return item;
  };
  fixture.start = (item, contents = page) => { const started = event(); pageSession.emit('will-download', started, item, contents); return started; };
  context.after(async () => {
    fixture.manager.dispose();
    assert.equal(path.dirname(root), parent.replace(/[\\/]$/u, ''));
    assert.ok(path.basename(root).startsWith('electron-download-test-'));
    await rm(root, { recursive: true, force: true });
  });
  return fixture;
}

test('only an armed real click and native PDF completion produces a completed state', async context => {
  const fixture = await downloadFixture(context);
  assert.deepEqual(fixture.arm(), { armed: true });
  assert.equal(fixture.state(), 'armed');
  assert.equal(fixture.begin(), true);
  const item = fixture.item();
  assert.equal(fixture.start(item).prevented, false);
  assert.equal(item.savePath, path.join(fixture.directory, 'document.pdf'));
  assert.equal(fixture.state(), 'active');
  await writeFile(item.savePath, PDF);
  item.emit('done', {}, 'completed');
  assert.equal(fixture.state(), 'active');
  fixture.manager.clicked(true);
  assert.equal(fixture.state(), 'completed');
  assert.deepEqual(fixture.manager.state({ id: fixture.id }), { state: 'completed' });
  assert.throws(() => fixture.arm(), /download-refused/u);
});

test('unarmed, pre-click and unrelated URL downloads cannot borrow the transaction', async context => {
  const fixture = await downloadFixture(context);
  assert.equal(fixture.start(fixture.item()).prevented, true);
  fixture.arm();
  assert.equal(fixture.start(fixture.item()).prevented, true);
  fixture.begin();
  const unrelated = fixture.item({ chain: ['https://publisher.example/pdf/unrelated.pdf'] });
  assert.equal(fixture.start(unrelated).prevented, true);
  assert.equal(fixture.state(), 'failed');
  assert.equal(unrelated.savePath, undefined);
});

test('another webContents, non-PDF, private redirect and oversized items fail closed', async context => {
  for (const scenario of ['tab', 'mime', 'redirect', 'size']) {
    const fixture = await downloadFixture(context);
    fixture.arm(); fixture.begin();
    const item = fixture.item(scenario === 'mime' ? { mime: 'text/html' } : scenario === 'redirect' ? { chain: [DESTINATION, 'http://127.0.0.1/private'] } : scenario === 'size' ? { total: MAX_PDF_BYTES + 1 } : {});
    assert.equal(fixture.start(item, scenario === 'tab' ? {} : fixture.page).prevented, true);
    assert.equal(item.savePath, undefined);
    assert.equal(fixture.state(), 'failed');
  }
});

test('unexpected second downloads invalidate an active transfer instead of overwriting', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  const first = fixture.item();
  fixture.start(first);
  const second = fixture.item();
  assert.equal(fixture.start(second).prevented, true);
  assert.equal(first.cancelled, 1);
  assert.equal(second.savePath, undefined);
  assert.equal(fixture.state(), 'failed');
});

test('a failed click cannot complete even if a matching native event arrived first', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  const item = fixture.item();
  fixture.start(item);
  await writeFile(item.savePath, PDF);
  item.emit('done', {}, 'completed');
  fixture.manager.clicked(false);
  assert.equal(fixture.state(), 'failed');
});

test('cancellation and page changes synchronously cancel an active item', async context => {
  for (const scenario of ['cancel', 'changed', 'dispose']) {
    const fixture = await downloadFixture(context);
    fixture.arm(); fixture.begin();
    const item = fixture.item(); fixture.start(item);
    if (scenario === 'cancel') assert.deepEqual(await fixture.manager.cancel({ id: fixture.id }), { cancelled: true });
    if (scenario === 'changed') fixture.manager.changed('https://publisher.example/other', true);
    if (scenario === 'dispose') fixture.manager.dispose();
    assert.equal(item.cancelled, 1);
    item.emit('done', {}, 'completed');
    assert.equal(fixture.state(), 'cancelled');
  }
});

test('only the prepared initial download navigation may retain the short click allowance', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  fixture.manager.changed(DESTINATION, false);
  assert.equal(fixture.state(), 'armed');
  fixture.time = 3001;
  assert.equal(fixture.start(fixture.item()).prevented, true);
  assert.equal(fixture.state(), 'failed');
});

test('unknown-length transfers are bounded by received bytes and terminal state', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  const item = fixture.item({ total: 0 }); fixture.start(item);
  item.received = MAX_PDF_BYTES + 1;
  item.emit('updated', {}, 'progressing');
  assert.equal(fixture.state(), 'failed');
  assert.equal(item.cancelled, 1);
});

test('completed non-PDF bytes or interrupted native events never become receipts', async context => {
  for (const state of ['completed', 'interrupted']) {
    const fixture = await downloadFixture(context);
    fixture.arm(); fixture.begin(); fixture.manager.clicked(true);
    const item = fixture.item(); fixture.start(item);
    await writeFile(item.savePath, 'not a real PDF document');
    item.emit('done', {}, state);
    assert.equal(fixture.state(), 'failed');
  }
});

test('staging must be the original empty UUID directory and is never overwritten', async context => {
  const fixture = await downloadFixture(context);
  await writeFile(path.join(fixture.directory, 'document.pdf'), PDF);
  assert.throws(() => fixture.arm(), /download-directory-refused/u);
  assert.deepEqual(await readFile(path.join(fixture.directory, 'document.pdf')), PDF);
  assert.throws(() => fixture.manager.arm({ id: fixture.id, directory: fixture.root, url: PAGE }), /download-directory-refused/u);
});

test('replacing the staging directory after arm invalidates its pinned identity', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm();
  await rename(fixture.directory, fixture.directory + '-old');
  await mkdir(fixture.directory);
  assert.throws(() => fixture.begin(), /download-directory-changed/u);
  assert.equal(fixture.state(), 'failed');
});

function channelFixture() {
  const channel = new EventEmitter();
  const sent = [];
  const calls = [];
  const fixture = { channel, sent, calls, disposed: 0, exited: 0 };
  channel.connected = true;
  channel.send = (message, callback) => { sent.push(message); callback?.(); };
  fixture.surface = { async execute(op, args) { calls.push({ op, args }); if (fixture.respond) return fixture.respond(); return { url: PAGE }; }, async dispose() { fixture.disposed++; } };
  fixture.bridge = attachParentChannel(channel, fixture.surface, { onClosed: () => fixture.exited++ });
  fixture.call = message => channel.listeners('message')[0]?.(message);
  fixture.message = (op = 'inspect', args = {}) => ({ v: 1, type: 'call', id: randomUUID(), op, args });
  return fixture;
}

test('inherited IPC sends ready and exactly one bounded reply without exposing raw errors', async () => {
  const fixture = channelFixture();
  fixture.bridge.ready();
  const message = fixture.message();
  await fixture.call(message);
  assert.deepEqual(fixture.sent, [{ v: 1, type: 'ready' }, { v: 1, type: 'reply', id: message.id, ok: true, value: { url: PAGE } }]);
  fixture.respond = () => { throw new Error('secret URL or path'); };
  await fixture.call(fixture.message());
  assert.equal(fixture.sent.at(-1).code, 'operation-refused');
  assert.equal(JSON.stringify(fixture.sent).includes('secret'), false);
  await fixture.bridge.dispose();
});

test('arbitrary, duplicate, malformed or concurrent IPC calls close instead of retrying', async () => {
  for (const scenario of ['unknown', 'extra', 'duplicate', 'concurrent']) {
    const fixture = channelFixture();
    const message = fixture.message();
    if (scenario === 'unknown') message.op = 'eval';
    if (scenario === 'extra') message.script = 'document.cookie';
    if (scenario === 'duplicate') await fixture.call(message);
    let pending;
    let release;
    if (scenario === 'concurrent') { fixture.respond = () => new Promise(resolve => { release = resolve; }); pending = fixture.call(fixture.message()); }
    await fixture.call(message);
    if (release) { release({}); await pending; }
    assert.equal(fixture.disposed, 1);
    assert.ok(fixture.calls.length <= 1);
  }
});

test('parent disconnection or human close terminates pending communication', async () => {
  for (const scenario of ['disconnect', 'closed']) {
    const fixture = channelFixture();
    if (scenario === 'disconnect') fixture.channel.emit('disconnect');
    else fixture.bridge.closed();
    await fixture.bridge.dispose();
    assert.equal(fixture.disposed, 1);
    assert.equal(fixture.channel.listenerCount('message'), 0);
    if (scenario === 'closed') assert.deepEqual(fixture.sent, [{ v: 1, type: 'closed' }]);
  }
});

test('surface and IPC closure can call each other without recursion or early closure receipts', async () => {
  const channel = new EventEmitter();
  channel.connected = true;
  const sent = [];
  let bridge;
  const fixture = surfaceFixture({ onClosed: () => bridge.closed() });
  channel.send = (message, callback) => {
    if (message.type === 'closed') assert.equal(fixture.sessions[0].cleared, 1);
    sent.push(message);
    callback?.();
  };
  bridge = attachParentChannel(channel, fixture.surface);
  await fixture.surface.ready;
  fixture.windows[0].destroy();
  await fixture.surface.dispose();
  await bridge.dispose();
  assert.deepEqual(sent, [{ v: 1, type: 'closed' }]);
  assert.equal(fixture.sessions[0].cleared, 1);
  assert.equal(channel.listenerCount('message'), 0);
});

test('disposed sessions continue to refuse late native downloads', async context => {
  const fixture = await downloadFixture(context);
  fixture.manager.dispose();
  const item = fixture.item();
  assert.equal(fixture.start(item).prevented, true);
  assert.equal(item.savePath, undefined);
});

test('a signed URL query never enters the native window title', async context => {
  const fixture = surfaceFixture();
  context.after(() => fixture.surface.dispose());
  await fixture.surface.execute('open', { url: PAGE + '?signature=synthetic-private-query#fragment' });
  assert.equal(fixture.windows[0].title, 'Academic Proxy — https://publisher.example');
});

test('cancel acknowledgement waits for native done rather than only invoking cancel', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  const item = fixture.item({ cancel() { this.cancelled++; } });
  fixture.start(item);
  let settled = false;
  const cancelling = fixture.manager.cancel({ id: fixture.id }).then(value => { settled = true; return value; });
  await Promise.resolve();
  assert.equal(fixture.state(), 'cancelled');
  assert.equal(settled, false);
  assert.equal(item.cancelled, 1);
  item.emit('done', {}, 'cancelled');
  assert.deepEqual(await cancelling, { cancelled: true });
});

test('unconfirmed native cancellation rejects so the parent must terminate and await exit', async context => {
  const fixture = await downloadFixture(context, { cancelTimeout: 20 });
  fixture.arm(); fixture.begin();
  const item = fixture.item({ cancel() { this.cancelled++; } });
  fixture.start(item);
  await assert.rejects(fixture.manager.cancel({ id: fixture.id }), /download-cancel-unconfirmed/u);
  assert.equal(fixture.state(), 'cancelled');
  assert.throws(() => fixture.manager.arm({ id: randomUUID(), directory: fixture.directory, url: PAGE }), /download-refused/u);
});

test('one armed transaction never permits a second click while awaiting its first event', async context => {
  const fixture = await downloadFixture(context);
  fixture.arm(); fixture.begin();
  assert.throws(() => fixture.begin(), /download-refused/u);
  assert.equal(fixture.state(), 'failed');
});
