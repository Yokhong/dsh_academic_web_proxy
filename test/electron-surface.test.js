import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { academicPageAction } from '../browser-kit/page-agent.js';

const require = createRequire(import.meta.url);
const { createElectronSurface, publicHttps, argumentsFor } = require('../electron/surface.cjs');
const { PairingClient, parseCode, requestLoopback } = require('../electron/pairing.cjs');
const secret = 'A'.repeat(43), ticket = 'B'.repeat(43);

function fakeElectron() {
  const windows = [], sessions = [], handlers = new Map();
  class FakeContents extends EventEmitter {
    constructor() { super(); this.url = 'about:blank'; this.mainFrame = { url: this.url }; this.scripts = []; this.messages = []; this.destroyed = false; this.result = { kind: 'ready', url: 'https://example.org/article' }; }
    getURL() { return this.url; }
    isDestroyed() { return this.destroyed; }
    setWindowOpenHandler(handler) { this.popup = handler; }
    send(channel, value) { this.messages.push({ channel, value }); }
    async executeJavaScriptInIsolatedWorld(world, scripts, gesture) { this.scripts.push({ world, scripts, gesture }); return this.evaluate ? this.evaluate() : this.result; }
  }
  class FakeWindow extends EventEmitter {
    constructor(options) { super(); this.options = options; this.webContents = new FakeContents(); this.destroyed = false; this.loads = []; windows.push(this); }
    removeMenu() { this.menuRemoved = true; }
    show() { this.shown = true; }
    isDestroyed() { return this.destroyed; }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.webContents.destroyed = true; this.emit('closed'); }
    async loadURL(url) { this.loads.push(url); this.webContents.emit('did-start-navigation', {}, url, false, true); this.webContents.url = url; this.webContents.mainFrame.url = url; this.webContents.emit('did-navigate', {}, url); }
  }
  const session = { fromPartition(partition, options) {
    const current = new EventEmitter();
    Object.assign(current, { partition, options, cleared: false, webRequest: { onBeforeRequest(_filter, handler) { current.request = handler; } },
      setPermissionRequestHandler(handler) { this.permissionRequest = handler; }, setPermissionCheckHandler(handler) { this.permissionCheck = handler; },
      setDevicePermissionHandler(handler) { this.devicePermission = handler; }, async clearStorageData() { this.cleared = true; } });
    sessions.push(current); return current;
  } };
  const ipcMain = { handle(channel, handler) { assert.ok(!handlers.has(channel)); handlers.set(channel, handler); }, removeHandler(channel) { handlers.delete(channel); } };
  return { BrowserWindow: FakeWindow, session, ipcMain, windows, sessions, handlers };
}

function fakePageAction(op, args = {}) { return { op, args }; }

async function fixture(context, options = {}) {
  const electron = fakeElectron();
  const surface = createElectronSurface(electron, { pageAction: fakePageAction, ...options });
  await surface.ready;
  context.after(() => surface.dispose());
  const control = surface.controlWindow.webContents;
  const event = () => ({ sender: control, senderFrame: control.mainFrame });
  const act = (action, value, sender = event()) => electron.handlers.get('academic-proxy:control')(sender, action, value);
  const navigate = () => act('navigate', 'https://example.org/article');
  return { ...surface, electron, control, page: surface.pageWindow.webContents, event, act, navigate };
}

function prevented(target, name, ...args) {
  let blocked = false;
  target.emit(name, { preventDefault() { blocked = true; } }, ...args);
  return blocked;
}

function clientFixture() {
  const requests = [], states = [], pending = [], commands = [], effects = [];
  let nextResponse, resultFailure = false;
  const request = async (port, route, payload, signal) => {
    requests.push({ port, route, payload, signal });
    if (route === '/pair') return { ticket };
    if (route === '/next') return nextResponse ? nextResponse() : { command: commands.shift() ?? null };
    if (route === '/result' && resultFailure) throw new Error('synthetic failure with secret');
    return { ok: true };
  };
  const client = new PairingClient({ execute: async (op, args) => { effects.push({ op, args }); return { clicked: true }; }, request, changed: state => states.push(state),
    schedule: callback => { pending.push(callback); return pending.length; }, unschedule: () => {} });
  return { client, requests, states, commands, effects, pending, failResult() { resultFailure = true; }, setNext(callback) { nextResponse = callback; } };
}

function mockLoopback(context) {
  const calls = [];
  context.mock.method(http, 'request', (options, callback) => {
    const request = new EventEmitter();
    request.end = body => { request.body = body; };
    request.destroy = () => { request.destroyed = true; request.emit('error', new Error('synthetic transport failure')); };
    calls.push({ options, callback, request });
    return request;
  });
  const respond = (body, { statusCode = 200, contentType = 'application/json; charset=utf-8', end = true } = {}) => {
    const response = new EventEmitter();
    response.statusCode = statusCode; response.headers = { 'content-type': contentType };
    response.destroy = () => { response.destroyed = true; };
    calls.at(-1).callback(response);
    if (!response.destroyed && body !== undefined) response.emit('data', Buffer.from(body));
    if (!response.destroyed && end) response.emit('end');
    return response;
  };
  return { calls, respond };
}

test('pairing code accepts only literal loopback port and bounded base64url secret', () => {
  assert.deepEqual(parseCode(`AP1:49153:${secret}`), { port: 49153, secret });
  for (const value of [`AP1:0:${secret}`, `AP1:65536:${secret}`, `AP1:host:${secret}`, `AP1:12:${secret}:extra`, 'https://example.org', `AP1:12:${'x'.repeat(42)}`]) assert.throws(() => parseCode(value));
});

test('remote navigation allows only HTTPS public domain syntax', () => {
  assert.equal(publicHttps('https://example.org/article'), true);
  for (const value of ['http://example.org', 'file:///tmp/a.pdf', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pass@example.org', 'https://127.0.0.1', 'https://2130706433', 'https://[::1]', 'https://192.168.1.2', 'https://localhost', 'https://service.internal', 'https://127.0.0.1.nip.io', 'https://example.org:8443', 'https://example.org.']) assert.equal(publicHttps(value), false, value);
});

test('only fixed operations and bounded exact argument shapes are accepted', () => {
  assert.deepEqual(argumentsFor('click', { selector: '#pdf', url: 'https://example.org/article' }), { selector: '#pdf', url: 'https://example.org/article' });
  for (const [op, args] of [['execute', { script: '1' }], ['inspect', { script: '1' }], ['click', { selector: '#pdf', url: 'file:///a' }], ['metadata', { hostname: 'a/..' }], ['open', {}], ['click', { selector: '', url: 'https://example.org' }]]) assert.throws(() => argumentsFor(op, args));
});

test('control and remote windows have separate memory sessions and no remote IPC preload', async context => {
  const current = await fixture(context);
  const [control, remote] = current.electron.windows;
  assert.equal(current.electron.windows.length, 2);
  assert.notEqual(control.options.webPreferences.session, remote.options.webPreferences.session);
  assert.equal(remote.options.webPreferences.preload, undefined);
  assert.match(control.options.webPreferences.preload, /preload\.cjs$/u);
  for (const window of [control, remote]) {
    const preferences = window.options.webPreferences;
    assert.equal(preferences.sandbox, true); assert.equal(preferences.contextIsolation, true); assert.equal(preferences.nodeIntegration, false);
    assert.equal(preferences.webSecurity, true); assert.equal(preferences.allowRunningInsecureContent, false); assert.equal(preferences.devTools, false);
    assert.equal(preferences.webviewTag, false); assert.equal(window.menuRemoved, true);
  }
  for (const session of current.electron.sessions) { assert.ok(!session.partition.startsWith('persist:')); assert.equal(session.options.cache, false); }
});

test('remote page and spoofed URL/frame cannot invoke privileged control IPC', async context => {
  const current = await fixture(context);
  const action = current.electron.handlers.get('academic-proxy:control');
  const fakeFrame = { url: current.control.getURL() };
  for (const event of [{ sender: current.page, senderFrame: current.control.mainFrame }, { sender: current.control, senderFrame: fakeFrame }, { sender: current.control, senderFrame: current.page.mainFrame }]) {
    assert.deepEqual(await action(event, 'navigate', 'https://example.org/'), { ok: false, error: 'request-denied' });
  }
  assert.equal(current.pageWindow.loads.length, 0);
  current.control.mainFrame.url = 'https://example.org/';
  assert.equal((await current.act('navigate', 'https://example.org/')).ok, false);
});

test('manual navigation uses the sole page and pairing code never enters its script', async context => {
  const current = await fixture(context);
  assert.deepEqual(await current.navigate(), { ok: true });
  assert.equal(current.pageWindow.loads.length, 1);
  assert.equal(current.pageWindow.shown, true);
  const first = await current.execute('identity', {});
  const second = await current.execute('identity', {});
  assert.equal(first.tabId, second.tabId); assert.equal(first.sessionId, second.sessionId); assert.equal(first.url, current.page.getURL());
  assert.equal(current.electron.windows.length, 2);
  for (const script of current.page.scripts) {
    assert.equal(script.world, 1001); assert.equal(script.gesture, false);
    assert.match(script.scripts[0].code, /^\(function fakePageAction/u);
    assert.ok(!script.scripts[0].code.includes(secret));
  }
});

test('control displays actual committed origin without copying signed query strings', async context => {
  const current = await fixture(context);
  await current.navigate();
  current.page.url = 'https://publisher.example.org/paper?signature=synthetic-query';
  current.page.emit('did-navigate', {}, current.page.url);
  const update = current.control.messages.filter(message => message.channel === 'academic-proxy:location').at(-1);
  assert.deepEqual(update.value, { origin: 'https://publisher.example.org' });
  assert.ok(!JSON.stringify(current.control.messages).includes('synthetic-query'));
});

test('new site and initial blank require human navigation; open stays fixed page function', async context => {
  const current = await fixture(context);
  await assert.rejects(current.execute('open', { url: 'https://example.org/' }), /manual-navigation-required/u);
  await current.navigate();
  current.page.result = { url: current.page.getURL(), manual: true, reason: 'reauthorization-required' };
  assert.equal((await current.execute('open', { url: 'https://other.example.org/' })).manual, true);
  assert.equal(current.pageWindow.loads.length, 1);
  assert.equal(current.page.scripts.length, 1);
});

test('successful fixed-function open explicitly preserves opened true', async context => {
  const current = await fixture(context);
  await current.navigate();
  current.page.result = { opened: true, url: current.page.getURL() };
  assert.deepEqual(await current.execute('open', { url: current.page.getURL() }), current.page.result);
  assert.equal(current.pageWindow.loads.length, 1);
});

test('bundled page function permits its exact own navigation but refuses cross-origin, hidden and wall actions', async context => {
  const current = await fixture(context, { pageAction: academicPageAction });
  await current.navigate();
  const document = { visibilityState: 'visible', readyState: 'complete', title: 'Synthetic article', body: { innerText: 'Synthetic abstract' }, querySelector: () => null, querySelectorAll: () => [] };
  const assigned = [];
  const location = { href: current.page.getURL(), assign(url) {
    assigned.push(url); current.page.emit('did-start-navigation', {}, url, false, true); current.page.url = url; this.href = url;
  } };
  current.page.evaluate = () => JSON.parse(JSON.stringify(runInNewContext(current.page.scripts.at(-1).scripts[0].code, { document, location, URL }, { timeout: 100 })));
  assert.equal((await current.execute('open', { url: location.href })).opened, true);
  const target = 'https://example.org/next';
  assert.deepEqual(await current.execute('open', { url: target }), { opened: true, url: target });
  assert.equal((await current.execute('open', { url: 'https://other.example.org/' })).manual, true);
  document.title = 'Are you a robot?';
  const wall = await current.execute('open', { url: target });
  assert.equal(wall.challenge.blocked, true); assert.equal(wall.opened, undefined);
  document.visibilityState = 'hidden';
  await assert.rejects(current.execute('inspect', {}), /page-action-refused/u);
  assert.deepEqual(assigned, [target]);
});

test('navigation exception rejects foreign origins and mismatched open destinations', async context => {
  const current = await fixture(context);
  for (const [target, actual] of [['https://other.example.org/', 'https://other.example.org/'], ['https://example.org/next', 'https://example.org/unexpected']]) {
    await current.navigate();
    current.page.evaluate = () => {
      current.page.emit('did-start-navigation', {}, actual, false, true); current.page.url = actual;
      return { opened: true, url: target };
    };
    await assert.rejects(current.execute('open', { url: target }), /page-changed/u);
  }
});

test('navigation guards deny dangerous protocols, popups and attached webviews', async context => {
  const current = await fixture(context);
  for (const contents of [current.control, current.page]) {
    assert.deepEqual(contents.popup({ url: 'https://example.org/' }), { action: 'deny' });
    assert.equal(prevented(contents, 'will-attach-webview'), true);
  }
  for (const name of ['will-navigate', 'will-redirect', 'will-frame-navigate']) {
    assert.equal(prevented(current.control, name, 'https://example.org/'), true);
    assert.equal(prevented(current.page, name, 'file:///private'), true);
    assert.equal(prevented(current.page, name, 'https://example.org/'), false);
  }
});

test('remote subresource loopback access and all device permission requests are denied', async context => {
  const current = await fixture(context);
  for (const session of current.electron.sessions) {
    let granted;
    session.permissionRequest(current.page, 'camera', value => { granted = value; });
    assert.equal(granted, false); assert.equal(session.permissionCheck(), false); assert.equal(session.devicePermission(), false);
  }
  const remote = current.electron.sessions[1];
  for (const url of [`http://127.0.0.1:49153/pair`, 'https://127.0.0.1/']) remote.request({ url }, result => assert.equal(result.cancel, true));
  remote.request({ url: 'https://example.org/paper' }, result => assert.equal(result.cancel, false));
  current.electron.sessions[0].request({ url: 'https://example.org/' }, result => assert.equal(result.cancel, true));
});

test('changed page, wrong URL and concurrent operations fail closed', async context => {
  const current = await fixture(context);
  await current.navigate();
  await assert.rejects(current.execute('click', { selector: '#pdf', url: 'https://example.org/other' }), /page-changed/u);
  assert.equal(current.page.scripts.length, 0);
  let release;
  current.page.evaluate = () => new Promise(resolve => { release = resolve; });
  const operation = current.execute('inspect', {});
  await assert.rejects(current.execute('href', {}), /unavailable/u);
  assert.equal((await current.act('navigate', 'https://other.example.org/')).ok, false);
  current.page.emit('did-start-navigation', {}, 'https://example.org/changed', false, true);
  release({ kind: 'ready' });
  await assert.rejects(operation, /page-changed/u);
});

test('failed page execution never retries and closes timed-out renderer', async context => {
  const current = await fixture(context, { executionTimeout: 5 });
  await current.navigate();
  current.page.evaluate = () => new Promise(() => {});
  await assert.rejects(current.execute('inspect', {}), /page-timeout/u);
  assert.equal(current.page.scripts.length, 1);
  assert.equal(current.pageWindow.isDestroyed(), true);
  await assert.rejects(current.execute('inspect', {}), /surface-unavailable/u);
});

test('human walls remain explicit results and controls never become arbitrary clicks', async context => {
  const current = await fixture(context);
  await current.navigate();
  current.page.result = { clicked: false, challenge: { blocked: true, kind: 'challenge' }, url: current.page.getURL() };
  assert.equal((await current.execute('click', { selector: '#pdf', url: current.page.getURL() })).challenge.blocked, true);
  assert.equal(current.page.scripts.length, 1);
  await assert.rejects(current.execute('click', { selector: '#pdf', url: current.page.getURL(), script: 'alert(1)' }), /invalid-arguments/u);
  assert.equal(current.page.scripts.length, 1);
});

test('downloads require one explicit same-page human allowance and Save As only', async context => {
  let now = 1000;
  const current = await fixture(context, { now: () => now });
  await current.navigate();
  const session = current.electron.sessions[1];
  const dialogs = [];
  const item = { getMimeType: () => 'application/pdf', setSaveDialogOptions: value => dialogs.push(value) };
  assert.equal(prevented(session, 'will-download', item, current.page), true);
  assert.equal((await current.act('manual-download')).ok, true);
  assert.equal(prevented(session, 'will-download', item, current.page), false);
  assert.equal(dialogs.length, 1);
  assert.equal(prevented(session, 'will-download', item, current.page), true);
  await current.act('manual-download'); now += 60001;
  assert.equal(prevented(session, 'will-download', item, current.page), true);
  await current.act('manual-download');
  assert.equal(prevented(session, 'will-download', { ...item, getMimeType: () => 'text/html' }, current.page), true);
  await current.act('manual-download'); current.page.emit('did-navigate-in-page', {}, 'https://example.org/article#x', true);
  assert.equal(prevented(session, 'will-download', item, current.page), true);
  assert.equal(dialogs.length, 1);
});

test('closing either window disposes IPC, both windows and isolated storage once', async context => {
  const current = await fixture(context);
  current.controlWindow.destroy();
  await current.dispose();
  assert.equal(current.pageWindow.isDestroyed(), true);
  assert.equal(current.electron.handlers.size, 0);
  assert.ok(current.electron.sessions.every(session => session.cleared));
  await current.dispose();
});

test('manual disconnect destroys an active renderer instead of leaving queued actions alive', async context => {
  const current = await fixture(context);
  await current.navigate();
  let release;
  current.page.evaluate = () => new Promise(resolve => { release = resolve; });
  const operation = current.execute('inspect', {});
  await current.act('disconnect');
  assert.equal(current.pageWindow.isDestroyed(), true);
  assert.equal(current.electron.handlers.size, 0);
  release({ kind: 'ready' });
  await assert.rejects(operation, /page-changed/u);
  assert.equal(current.page.scripts.length, 1);
});

test('storage cleanup failures cannot keep either window or IPC alive', async context => {
  const current = await fixture(context);
  current.electron.sessions[0].clearStorageData = () => { throw new Error('synthetic storage failure'); };
  await current.dispose();
  assert.equal(current.controlWindow.isDestroyed(), true);
  assert.equal(current.pageWindow.isDestroyed(), true);
  assert.equal(current.electron.handlers.size, 0);
  assert.equal(current.electron.sessions[1].cleared, true);
});

test('AP1 polls once and emits exact result without secret in page inputs', async context => {
  const current = clientFixture(); context.after(() => current.client.disconnect());
  await current.client.connect(`AP1:49153:${secret}`);
  current.commands.push({ id: 'command-1', op: 'click', args: { selector: '#pdf', url: 'https://example.org/' } });
  await current.client.poll();
  assert.deepEqual(current.requests[0].payload, { secret, target: 'electron' });
  assert.equal(current.effects.length, 1);
  const result = current.requests.find(request => request.route === '/result');
  assert.deepEqual(result.payload, { ticket, id: 'command-1', ok: true, value: { clicked: true } });
  assert.ok(!JSON.stringify(current.effects).includes(secret));
});

test('repeated command id is disconnected rather than replayed', async () => {
  const current = clientFixture();
  await current.client.connect(`AP1:49153:${secret}`);
  const command = { id: 'duplicate', op: 'click', args: {} };
  current.commands.push(command, command);
  await current.client.poll(); await current.client.poll();
  assert.equal(current.effects.length, 1);
  assert.equal(current.client.connection, null);
  assert.equal(current.requests.filter(request => request.route === '/result').length, 1);
});

test('failed result transmission never repeats click or retries connection', async () => {
  const current = clientFixture();
  await current.client.connect(`AP1:49153:${secret}`);
  current.commands.push({ id: 'command-1', op: 'click', args: {} }); current.failResult();
  await current.client.poll(); await current.client.poll();
  assert.equal(current.effects.length, 1);
  assert.equal(current.requests.filter(request => request.route === '/result').length, 1);
  assert.equal(current.client.connection, null);
  assert.ok(!JSON.stringify(current.states).includes(secret));
});

test('operation failures report only fixed short errors', async () => {
  const current = clientFixture();
  current.client.execute = () => { throw new Error(`private detail ${secret}`); };
  await current.client.connect(`AP1:49153:${secret}`);
  current.commands.push({ id: 'failure', op: 'inspect', args: {} });
  await current.client.poll();
  const result = current.requests.find(request => request.route === '/result').payload;
  assert.equal(result.ok, false); assert.equal(result.value, 'operation-failed');
  await current.client.disconnect();
});

test('disconnect while command is pending discards late work and result', async () => {
  const current = clientFixture();
  await current.client.connect(`AP1:49153:${secret}`);
  let release;
  current.setNext(() => new Promise(resolve => { release = resolve; }));
  const poll = current.client.poll();
  await current.client.disconnect();
  release({ command: { id: 'late', op: 'click', args: {} } });
  await poll;
  assert.equal(current.effects.length, 0);
  assert.equal(current.requests.some(request => request.route === '/result'), false);
});

test('unsupported commands terminate the session before any page code', async () => {
  const current = clientFixture();
  await current.client.connect(`AP1:49153:${secret}`);
  current.commands.push({ id: 'invalid', op: 'execute', args: { script: 'anything' } });
  await current.client.poll();
  assert.equal(current.effects.length, 0);
  assert.equal(current.client.connection, null);
});

test('late pair acknowledgement after cancellation is revoked and never polled', async () => {
  const current = clientFixture();
  let release;
  const request = current.client.request;
  current.client.request = (port, route, payload, signal) => route === '/pair' ? new Promise(resolve => { release = resolve; }) : request(port, route, payload, signal);
  const connecting = current.client.connect(`AP1:49153:${secret}`);
  await current.client.disconnect();
  release({ ticket });
  await assert.rejects(connecting, /pairing-failed/u);
  assert.equal(current.client.connection, null);
  assert.deepEqual(current.requests.map(entry => entry.route), ['/disconnect']);
  assert.equal(current.effects.length, 0);
});

test('HTTP 200 without a positive result acknowledgement stops the client', async () => {
  const current = clientFixture();
  const request = current.client.request;
  current.client.request = (port, route, payload, signal) => route === '/result' ? Promise.resolve({ error: 'invalid-request' }) : request(port, route, payload, signal);
  await current.client.connect(`AP1:49153:${secret}`);
  current.commands.push({ id: 'acknowledgement', op: 'inspect', args: {} });
  await current.client.poll();
  assert.equal(current.client.connection, null);
  assert.equal(current.effects.length, 1);
});

test('HTTP client fixes literal loopback, four routes and JSON framing without cookies or Origin', async context => {
  const current = mockLoopback(context);
  const controller = new AbortController();
  const operation = requestLoopback(49153, '/pair', { secret, target: 'electron' }, controller.signal);
  const { options, request } = current.calls[0];
  assert.equal(options.hostname, '127.0.0.1'); assert.equal(options.method, 'POST'); assert.equal(options.path, '/pair');
  assert.equal(options.agent, false); assert.equal(options.signal, controller.signal);
  assert.deepEqual(Object.keys(options.headers).sort(), ['Content-Length', 'Content-Type']);
  assert.equal(options.headers['Content-Length'], Buffer.byteLength(request.body));
  current.respond(JSON.stringify({ ticket }));
  assert.deepEqual(await operation, { ticket });
  await assert.rejects(requestLoopback(0, '/pair', {}), /invalid-port/u);
  await assert.rejects(requestLoopback(49153, 'https://example.org/', {}), /invalid-route/u);
  assert.equal(current.calls.length, 1);
});

test('HTTP transport refuses redirects, wrong MIME, oversized and malformed responses without retries', async context => {
  const current = mockLoopback(context);
  const cases = [
    { body: '{}', options: { statusCode: 302 }, error: /connection-refused/u },
    { body: '{}', options: { contentType: 'text/html' }, error: /connection-refused/u },
    { body: '{}', options: { contentType: 'application/json-extra' }, error: /connection-refused/u },
    { body: '{', error: /invalid-response/u },
    { body: ' '.repeat(256 * 1024 + 1), error: /response-too-large/u },
    { body: '['.repeat(14) + '0' + ']'.repeat(14), error: /invalid-response/u },
  ];
  for (const entry of cases) {
    const operation = requestLoopback(49153, '/next', { ticket });
    current.respond(entry.body, entry.options);
    await assert.rejects(operation, entry.error);
  }
  assert.equal(current.calls.length, cases.length);
  await assert.rejects(requestLoopback(49153, '/result', { value: 'x'.repeat(256 * 1024) }), /response-too-large/u);
  assert.equal(current.calls.length, cases.length);
});

test('HTTP deadline is absolute even when partial response bytes continue arriving', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const current = mockLoopback(context);
  const operation = requestLoopback(49153, '/next', { ticket });
  const rejected = assert.rejects(operation, /connection-timeout/u);
  const response = current.respond('{"command":', { end: false });
  context.mock.timers.tick(4999);
  assert.ok(!current.calls[0].request.destroyed);
  response.emit('data', Buffer.from('null}'));
  context.mock.timers.tick(1);
  await rejected;
  assert.equal(current.calls[0].request.destroyed, true);
  assert.equal(current.calls.length, 1);
});

test('HTTP aborted response settles as a short transport error', async context => {
  const current = mockLoopback(context);
  const operation = requestLoopback(49153, '/next', { ticket });
  const response = current.respond(undefined, { end: false });
  response.emit('aborted');
  await assert.rejects(operation, /connection-failed/u);
  assert.equal(current.calls.length, 1);
});

test('local assets expose only finite controls and strict CSP', async () => {
  const html = await fs.readFile(new URL('../electron/control.html', import.meta.url), 'utf8');
  const preload = await fs.readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8');
  const main = await fs.readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  assert.match(html, /connect-src 'none'/u); assert.match(html, /frame-src 'none'/u);
  assert.ok(!preload.includes('executeJavaScript')); assert.ok(!preload.includes('sendSync'));
  assert.match(main, /app\.enableSandbox\(\)/u);
  assert.match(main, /remote-debugging-port/u); assert.match(main, /user-data-dir/u);
  assert.ok(!main.includes('app.commandLine.appendSwitch'));
});
