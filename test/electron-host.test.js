import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile, rename, symlink, rmdir } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep } from 'node:path';
import { createElectronHost } from '../src/electron-host.js';
import { attachParentChannel } from '../electron/ipc.cjs';

const PAGE = 'https://publisher.example/article/one';
const readyPage = { url: PAGE, kind: 'ready', readyState: 'complete' };
const tick = () => new Promise(resolveTick => setImmediate(resolveTick));

function task(id = randomUUID()) {
  const controller = new AbortController();
  const disposers = new Set();
  const services = new Map();
  let active = true;
  const context = {
    fiber: { assertActive() { if (!active) throw new Error('private context detail'); } },
    effect(effect) { const dispose = effect(); disposers.add(dispose); return () => { disposers.delete(dispose); dispose(); }; },
    get(name) { return services.get(name); },
  };
  const agent = { id, session: { id }, ctx: context };
  return { exec: { agent, signal: controller.signal }, controller, services,
    end() { active = false; for (const dispose of [...disposers]) dispose(); },
    deactivate() { active = false; } };
}

class FakeChild extends EventEmitter {
  constructor(handler) { super(); this.handler = handler; this.connected = true; this.exitCode = null; this.sent = []; this.kills = 0; }
  send(command, callback) {
    this.sent.push(structuredClone(command));
    callback?.(null);
    if (this.handler) Promise.resolve().then(() => this.handler(command, this)).then(value => {
      if (value !== undefined) this.emit('message', { v: 1, type: 'reply', id: command.id, ok: true, value });
    }).catch(() => this.emit('error', new Error('private child error')));
  }
  disconnect() { this.connected = false; this.emit('disconnect'); }
  kill() { this.kills++; this.connected = false; this.exitCode = 1; this.emit('exit', 1); return true; }
}

function defaultResult(command) {
  if (command.op === 'open') return { opened: true, url: command.args.url };
  if (command.op === 'identity') return { tabId: 'tab-one', url: PAGE, sessionId: 'untrusted-page-session' };
  if (command.op === 'inspect') return readyPage;
  if (command.op === 'metadata') return { pageUrl: PAGE, articleEvidence: true, title: 'Synthetic academic article', doi: '10.1000/synthetic' };
  if (command.op === 'controls') return { url: PAGE, candidates: [{ selector: '#pdf', label: 'PDF', primaryArticlePdf: true, automatic: true }], truncated: false };
  if (command.op === 'click') return { clicked: true, url: PAGE };
  if (command.op === 'href') return PAGE;
  if (command.op === 'armDownload') return { armed: true };
  if (command.op === 'cancelDownload') return { cancelled: true };
  if (command.op === 'downloadState') return { state: 'armed' };
  throw new Error('unknown synthetic operation');
}

function fixture(context, options = {}) {
  const calls = [];
  const children = [];
  let resolutions = 0;
  const host = createElectronHost({ startupTimeoutMs: 200, commandTimeoutMs: 100, downloadTimeoutMs: 100, pollIntervalMs: 5,
    environment: {}, resolveRuntime: async () => { resolutions++; return resolve('synthetic-electron.exe'); },
    spawnProcess(executable, args, configuration) {
      calls.push({ executable, args, configuration });
      const child = new FakeChild(options.handler ?? defaultResult);
      children.push(child);
      if (options.ready !== false) queueMicrotask(() => child.emit('message', { v: 1, type: 'ready' }));
      return child;
    }, ...options.hostOptions });
  context.after(() => host.dispose());
  return { host, calls, children, get resolutions() { return resolutions; } };
}

test('status and academic actions never launch an unrequested process', async context => {
  const current = task();
  const fixtureValue = fixture(context);
  assert.deepEqual(fixtureValue.host.state(current.exec, 'electron'), { status: 'idle' });
  for (const operation of ['inspect', 'identity', 'controls', 'click']) {
    await assert.rejects(async () => fixtureValue.host.act(current.exec, 'electron', operation,
      operation === 'click' ? { selector: '#pdf', url: PAGE } : {}), { code: 'ELECTRON_HOST_NOT_CONNECTED' });
  }
  assert.equal(fixtureValue.resolutions, 0);
  assert.equal(fixtureValue.calls.length, 0);
});

test('explicit ensure waits for ready and binds one task to one fixed IPC child', async context => {
  const current = task();
  const fixtureValue = fixture(context, { ready: false });
  const pending = fixtureValue.host.ensure(current.exec, 'electron');
  assert.equal(fixtureValue.host.state(current.exec, 'electron').status, 'starting');
  await tick();
  const child = fixtureValue.children[0];
  child.emit('message', { v: 1, type: 'ready' });
  const state = await pending;
  assert.equal(state.status, 'connected');
  assert.match(state.sessionId, /^[\da-f-]{36}$/);
  assert.deepEqual(Object.keys(state).sort(), ['sessionId', 'status']);
  assert.notEqual(state.sessionId, current.exec.agent.id);
  assert.deepEqual(await fixtureValue.host.ensure(current.exec, 'electron'), state);
  assert.equal(fixtureValue.calls.length, 1);
  const call = fixtureValue.calls[0];
  assert.equal(call.args.length, 1);
  assert.equal(call.args[0], resolve('electron/main.cjs'));
  assert.deepEqual(call.configuration.stdio, ['ignore', 'ignore', 'ignore', 'ipc']);
  assert.equal(call.configuration.shell, false);
  assert.equal(call.configuration.detached, false);
  assert.equal(call.configuration.serialization, 'json');
  assert.deepEqual(child.sent, []);
});

test('environment forwarding excludes injection, proxies, profiles and remote display', async context => {
  const current = task();
  const fixtureValue = fixture(context, { hostOptions: { environment: {
    SystemRoot: resolve('system'), TEMP: resolve('tmp'), LANG: 'en_US.UTF-8', DISPLAY: ':0',
    NODE_OPTIONS: '--require private.js', ELECTRON_RUN_AS_NODE: '1', ELECTRON_PATH: 'secret.exe',
    HTTP_PROXY: 'https://private.example', HTTPS_PROXY: 'https://private.example', PATH: 'private',
    HOME: resolve('profile'), USERPROFILE: resolve('profile'), DSH_SECRET: 'secret',
    LD_PRELOAD: 'inject.so', DYLD_INSERT_LIBRARIES: 'inject.dylib', LC_ALL: 'bad\nvalue',
    WAYLAND_DISPLAY: 'https://remote.example', TMPDIR: 'https://remote.example',
  } } });
  await fixtureValue.host.ensure(current.exec, 'electron');
  assert.deepEqual(fixtureValue.calls[0].configuration.env, { SystemRoot: resolve('system'), TEMP: resolve('tmp'), LANG: 'en_US.UTF-8', DISPLAY: ':0' });
});

test('unsupported target, invalid task, context and cancelled signals fail before resolution', async context => {
  const current = task();
  const fixtureValue = fixture(context);
  for (const target of ['edge-existing', 'chrome-existing', 'dsh', '', undefined]) {
    await assert.rejects(async () => fixtureValue.host.ensure(current.exec, target), { code: 'ELECTRON_HOST_INVALID_TARGET' });
  }
  for (const exec of [{}, { ...current.exec, agent: {} }, { ...current.exec, signal: {} }]) {
    await assert.rejects(async () => fixtureValue.host.ensure(exec, 'electron'), { code: 'ELECTRON_HOST_TASK_UNAVAILABLE' });
  }
  current.controller.abort();
  await assert.rejects(async () => fixtureValue.host.ensure(current.exec, 'electron'), { code: 'ELECTRON_HOST_CANCELLED' });
  assert.equal(fixtureValue.resolutions, 0);
});

test('task objects and duplicate session identifiers cannot adopt another task process', async context => {
  const first = task();
  const fixtureValue = fixture(context);
  await fixtureValue.host.ensure(first.exec, 'electron');
  const duplicate = task(first.exec.agent.id);
  assert.equal(fixtureValue.host.state(duplicate.exec, 'electron').status, 'unavailable');
  await assert.rejects(async () => fixtureValue.host.ensure(duplicate.exec, 'electron'), { code: 'ELECTRON_HOST_TASK_UNAVAILABLE' });
  first.exec.agent.session = { id: first.exec.agent.id };
  assert.equal(fixtureValue.host.state(first.exec, 'electron').status, 'unavailable');
  assert.equal(fixtureValue.children[0].kills, 1);
  assert.equal(fixtureValue.calls.length, 1);
});

test('two genuine tasks have distinct child processes and generated session identities', async context => {
  const fixtureValue = fixture(context);
  const first = task();
  const second = task();
  const states = await Promise.all([fixtureValue.host.ensure(first.exec, 'electron'), fixtureValue.host.ensure(second.exec, 'electron')]);
  assert.notEqual(states[0].sessionId, states[1].sessionId);
  await fixtureValue.host.act(first.exec, 'electron', 'inspect');
  assert.equal(fixtureValue.children[0].sent.length, 1);
  assert.equal(fixtureValue.children[1].sent.length, 0);
});

test('single pending operation rejects concurrency without queueing or replay', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: () => undefined });
  await fixtureValue.host.ensure(current.exec, 'electron');
  const pending = fixtureValue.host.act(current.exec, 'electron', 'inspect');
  await assert.rejects(async () => fixtureValue.host.act(current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE }), { code: 'ELECTRON_HOST_BUSY' });
  const child = fixtureValue.children[0];
  const command = child.sent[0];
  assert.match(command.id, /^[\da-f-]{36}$/);
  child.emit('message', { v: 1, type: 'reply', id: command.id, ok: true, value: readyPage });
  assert.deepEqual(await pending, readyPage);
  assert.equal(child.sent.length, 1);
});

test('finite operation allowlist rejects script, file URL, private hosts and caller paths', async context => {
  const current = task();
  const fixtureValue = fixture(context);
  await fixtureValue.host.ensure(current.exec, 'electron');
  const cases = [['evaluate', { script: 'private()' }], ['armDownload', { directory: resolve('.') }],
    ['downloadState', { id: randomUUID() }], ['cancelDownload', { id: randomUUID() }], ['inspect', { script: '' }],
    ['metadata', { hostname: 'publisher.example/path' }], ['click', { selector: '#pdf\0', url: PAGE }]];
  for (const target of ['file:///private.pdf', 'https://localhost/', 'https://127.0.0.1/', 'https://user:pass@publisher.example/', 'https://publisher.example:444/']) cases.push(['open', { url: target }]);
  for (const [operation, args] of cases) await assert.rejects(async () => fixtureValue.host.act(current.exec, 'electron', operation, args), { code: 'ELECTRON_HOST_INVALID_REQUEST' });
  assert.equal(fixtureValue.children[0].sent.length, 0);
});

test('results project documented fields and never trust page session or secret properties', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: command => {
    const value = defaultResult(command);
    return typeof value === 'string' ? value : { ...value, cookie: 'private', path: resolve('private'), arbitraryDom: '<html>secret</html>' };
  } });
  const state = await fixtureValue.host.ensure(current.exec, 'electron');
  for (const operation of ['open', 'inspect', 'identity', 'metadata', 'controls', 'click', 'href']) {
    const args = operation === 'open' ? { url: PAGE } : operation === 'metadata' ? { hostname: 'publisher.example' }
      : operation === 'click' ? { selector: '#pdf', url: PAGE } : {};
    const value = await fixtureValue.host.act(current.exec, 'electron', operation, args);
    assert.doesNotMatch(JSON.stringify(value), /private|arbitraryDom|cookie|untrusted-page-session/);
    if (operation === 'identity') assert.equal(value.sessionId, state.sessionId);
  }
});

test('static welcome state is projected without file paths or page claims', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: command => command.op === 'identity' ? { tabId: 'welcome', url: null, empty: true }
    : null });
  await fixtureValue.host.ensure(current.exec, 'electron');
  assert.equal((await fixtureValue.host.act(current.exec, 'electron', 'identity')).empty, true);
  assert.equal(await fixtureValue.host.act(current.exec, 'electron', 'href'), null);
});

test('challenge envelopes stay blocked and cannot masquerade as clicked success', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: () => ({ clicked: true, challenge: { blocked: true, kind: 'challenge' }, url: PAGE, secret: 'private' }) });
  await fixtureValue.host.ensure(current.exec, 'electron');
  assert.deepEqual(await fixtureValue.host.act(current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE }),
    { clicked: false, challenge: { blocked: true, kind: 'challenge' }, url: PAGE });
  assert.equal(fixtureValue.children[0].sent.length, 1);
});

test('command failures and refusals redact raw errors and permanently close the process', async context => {
  for (const variant of ['failure', 'refusal']) {
    const current = task();
    const fixtureValue = fixture(context, { handler: (command, child) => {
      if (variant === 'refusal') return { clicked: false, url: PAGE };
      child.emit('message', { v: 1, type: 'reply', id: command.id, ok: false, code: 'PRIVATE secret C:\\Users\\Private' });
    } });
    await fixtureValue.host.ensure(current.exec, 'electron');
    await assert.rejects(fixtureValue.host.act(current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE }), error => {
      assert.doesNotMatch(error.message, /PRIVATE|Users|secret/);
      return error.code === (variant === 'failure' ? 'ELECTRON_HOST_COMMAND_FAILED' : 'ELECTRON_HOST_ACTION_REFUSED');
    });
    assert.equal((await fixtureValue.host.ensure(current.exec, 'electron')).status, 'closed');
    assert.equal(fixtureValue.calls.length, 1);
    assert.equal(fixtureValue.children[0].sent.length, 1);
  }
});

test('unexpected, duplicate, malformed and oversized replies terminate without secondary commands', async context => {
  for (const makeReply of [id => ({ v: 1, type: 'reply', id: randomUUID(), ok: true, value: readyPage }),
    id => ({ v: 2, type: 'reply', id, ok: true, value: readyPage }),
    id => ({ v: 1, type: 'reply', id, ok: true, value: { ...readyPage, extra: 'x'.repeat(70000) } }),
    id => ({ v: 1, type: 'reply', id, ok: true, value: { ...readyPage, kind: 'unknown' } }),
    () => ({ v: 1, type: 'ready' })]) {
    const current = task();
    const fixtureValue = fixture(context, { handler: (command, child) => child.emit('message', makeReply(command.id)) && undefined });
    await fixtureValue.host.ensure(current.exec, 'electron');
    await assert.rejects(fixtureValue.host.act(current.exec, 'electron', 'inspect'), { code: 'ELECTRON_HOST_INVALID_RESULT' });
    assert.equal(fixtureValue.children[0].sent.length, 1);
  }
  const current = task();
  const fixtureValue = fixture(context);
  await fixtureValue.host.ensure(current.exec, 'electron');
  await fixtureValue.host.act(current.exec, 'electron', 'inspect');
  fixtureValue.children[0].emit('message', { v: 1, type: 'reply', id: fixtureValue.children[0].sent[0].id, ok: true, value: readyPage });
  assert.equal(fixtureValue.host.state(current.exec, 'electron').status, 'closed');
});

test('cancelling a later operation closes the original child and never replays its click', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: () => undefined });
  await fixtureValue.host.ensure(current.exec, 'electron');
  const controller = new AbortController();
  const nextExec = { ...current.exec, signal: controller.signal };
  const pending = fixtureValue.host.act(nextExec, 'electron', 'click', { selector: '#pdf', url: PAGE });
  controller.abort();
  await assert.rejects(pending, { code: 'ELECTRON_HOST_CANCELLED' });
  assert.equal((await fixtureValue.host.ensure(current.exec, 'electron')).status, 'closed');
  assert.equal(fixtureValue.calls.length, 1);
  assert.equal(fixtureValue.children[0].sent.length, 1);
});

test('command deadline closes rather than re-sending a possibly executed command', async context => {
  const current = task();
  const fixtureValue = fixture(context, { handler: () => undefined, hostOptions: { commandTimeoutMs: 15 } });
  await fixtureValue.host.ensure(current.exec, 'electron');
  await assert.rejects(fixtureValue.host.act(current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE }), { code: 'ELECTRON_HOST_COMMAND_TIMEOUT' });
  assert.equal((await fixtureValue.host.ensure(current.exec, 'electron')).status, 'closed');
  assert.equal(fixtureValue.children[0].sent.length, 1);
});

test('startup timeout and cancellation ignore late resolver completion and never spawn', async context => {
  for (const cancelled of [true, false]) {
    const current = task();
    let finish;
    const fixtureValue = fixture(context, { hostOptions: { startupTimeoutMs: 15, resolveRuntime: () => new Promise(resolveRuntime => { finish = resolveRuntime; }) } });
    const pending = fixtureValue.host.ensure(current.exec, 'electron');
    if (cancelled) current.controller.abort();
    const state = await pending;
    assert.equal(state.status, cancelled ? 'closed' : 'unavailable');
    finish(resolve('private-electron.exe'));
    await tick();
    assert.equal(fixtureValue.calls.length, 0);
  }
});

test('runtime failures expose only fixed actionable codes and never fall back to PATH', async context => {
  for (const code of ['ELECTRON_RUNTIME_ASSET_MISSING', 'UNKNOWN_PRIVATE_CODE']) {
    const current = task();
    const fixtureValue = fixture(context, { hostOptions: { resolveRuntime: async () => { throw Object.assign(new Error('secret private C:\\Users\\Someone'), { code }); } } });
    const state = await fixtureValue.host.ensure(current.exec, 'electron');
    assert.deepEqual(state, { status: 'unavailable', code: code === 'ELECTRON_RUNTIME_ASSET_MISSING' ? 'ELECTRON_HOST_RUNTIME_ASSET_MISSING' : 'ELECTRON_HOST_RUNTIME_UNAVAILABLE' });
    assert.deepEqual(await fixtureValue.host.ensure(current.exec, 'electron'), state);
    assert.equal(fixtureValue.calls.length, 0);
  }
});

test('manual close, crash, IPC disconnect, revocation and disposal never open replacements', async context => {
  for (const close of [(child, current, host) => child.emit('message', { v: 1, type: 'closed' }),
    child => child.emit('exit', 1), child => child.emit('error', new Error('private')),
    child => child.disconnect(), (child, current) => current.end(),
    (child, current, host) => host.revokeAll(), (child, current, host) => host.dispose()]) {
    const current = task();
    const fixtureValue = fixture(context, { handler: () => undefined });
    await fixtureValue.host.ensure(current.exec, 'electron');
    const pending = fixtureValue.host.act(current.exec, 'electron', 'inspect');
    close(fixtureValue.children[0], current, fixtureValue.host);
    await assert.rejects(pending, error => error.code.startsWith('ELECTRON_HOST_'));
    assert.notEqual(fixtureValue.host.state(current.exec, 'electron').status, 'connected');
    try { await fixtureValue.host.ensure(current.exec, 'electron'); } catch {}
    assert.equal(fixtureValue.calls.length, 1);
  }
});

test('task capacity and starting concurrency are bounded', async context => {
  const current = task();
  const fixtureValue = fixture(context, { ready: false, hostOptions: { maxTasks: 1 } });
  const pending = fixtureValue.host.ensure(current.exec, 'electron');
  await assert.rejects(async () => fixtureValue.host.ensure(current.exec, 'electron'), { code: 'ELECTRON_HOST_BUSY' });
  await assert.rejects(async () => fixtureValue.host.ensure(task().exec, 'electron'), { code: 'ELECTRON_HOST_TASK_LIMIT' });
  await tick();
  fixtureValue.children[0].emit('message', { v: 1, type: 'ready' });
  await pending;
});

async function stagingFixture(context, options = {}) {
  const base = resolve('test/tmp');
  await mkdir(base, { recursive: true });
  const workspace = await mkdtemp(join(base, 'electron-host-'));
  const directory = join(workspace, `.academic-electron-${randomUUID()}`);
  await mkdir(directory, { mode: 0o700 });
  const current = task();
  const snapshot = { mode: 'workspace-write', workspaceRoot: workspace, sessionId: current.exec.agent.id };
  current.services.set('sandboxPolicy', { resolve: () => ({ ...snapshot }) });
  current.services.set('workingDirectory', { get: () => workspace });
  const filesystem = { resolve: async path => path, processPath: path => path, processPathFromHostPath: path => path,
    contains(root, path) { const pathPart = relative(root, path); return pathPart === '' || pathPart !== '..' && !pathPart.startsWith(`..${sep}`) && !isAbsolute(pathPart); },
    listDir: async path => (await readdir(path)).map(name => ({ name })) };
  current.services.set('fs', filesystem);
  const fixtureValue = fixture(context, options);
  await fixtureValue.host.ensure(current.exec, 'electron');
  context.after(async () => {
    fixtureValue.host.dispose();
    assert.equal(resolve(workspace), workspace);
    assert.equal(resolve(workspace, '..'), base);
    assert.match(workspace, /electron-host-[^\\/]+$/);
    await rm(workspace, { recursive: true, force: true });
  });
  return { ...fixtureValue, current, workspace, directory, snapshot, filesystem };
}

test('parent-only download capability accepts authorized empty staging but never writes or deletes it', async context => {
  const fixtureValue = await stagingFixture(context);
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  assert.deepEqual(Object.keys(transfer).sort(), ['arm', 'cancel', 'completed']);
  assert.deepEqual(await readdir(fixtureValue.directory), []);
  assert.equal(fixtureValue.children[0].sent.length, 0);
  assert.equal(await transfer.arm(), true);
  assert.equal(await transfer.arm(), true);
  const command = fixtureValue.children[0].sent[0];
  assert.equal(command.op, 'armDownload');
  assert.deepEqual(Object.keys(command.args).sort(), ['directory', 'id', 'url']);
  assert.equal(command.args.directory, fixtureValue.directory);
  assert.match(command.args.id, /^[\da-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(fixtureValue.host.state(fixtureValue.current.exec, 'electron')), /academic-electron|directory|publisher/);
  assert.equal(await transfer.cancel(), true);
  assert.equal(await transfer.cancel(), true);
  assert.deepEqual(fixtureValue.children[0].sent.map(item => item.op), ['armDownload', 'cancelDownload']);
  assert.deepEqual(await readdir(fixtureValue.directory), []);
});

test('native completion is awaited by bounded read-only polling and requires fixed local file', async context => {
  let progress = 0;
  let directory;
  const fixtureValue = await stagingFixture(context, { handler: async command => {
    if (command.op === 'downloadState') {
      if (++progress < 3) return { state: 'active' };
      await writeFile(join(directory, 'document.pdf'), '%PDF-1.7 synthetic-not-yet-identity-verified');
      return { state: 'completed', arbitraryPath: 'private' };
    }
    return defaultResult(command);
  } });
  directory = fixtureValue.directory;
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory });
  assert.equal(await transfer.arm(), true);
  await fixtureValue.host.act(fixtureValue.current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE });
  const first = transfer.completed();
  const second = transfer.completed();
  assert.equal(first, second);
  assert.equal(await first, true);
  assert.equal(progress, 3);
  assert.equal(fixtureValue.children[0].sent.filter(command => command.op === 'click').length, 1);
  await transfer.cancel();
  assert.match(await readFile(join(directory, 'document.pdf'), 'utf8'), /^%PDF-1.7/);
});

test('false completion or unknown staging contents cannot become a saved receipt', async context => {
  for (const extra of ['missing', 'foreign']) {
    const fixtureValue = await stagingFixture(context, { handler: command => command.op === 'downloadState' ? { state: 'completed' } : defaultResult(command) });
    const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
    await transfer.arm();
    if (extra === 'foreign') {
      await writeFile(join(fixtureValue.directory, 'document.pdf'), '%PDF-synthetic');
      await writeFile(join(fixtureValue.directory, 'foreign.txt'), 'preserve me');
    }
    assert.equal(await transfer.completed(), false);
    assert.equal(fixtureValue.host.state(fixtureValue.current.exec, 'electron').status, 'closed');
    if (extra === 'foreign') assert.equal(await readFile(join(fixtureValue.directory, 'foreign.txt'), 'utf8'), 'preserve me');
  }
});

test('download failures stop early and active transfers expire without a second click', async context => {
  for (const state of ['failed', 'cancelled', 'active']) {
    const fixtureValue = await stagingFixture(context, { handler: command => command.op === 'downloadState' ? { state } : defaultResult(command),
      hostOptions: { downloadTimeoutMs: 25, pollIntervalMs: 2 } });
    const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
    await transfer.arm();
    await fixtureValue.host.act(fixtureValue.current.exec, 'electron', 'click', { selector: '#pdf', url: PAGE });
    assert.equal(await transfer.completed(), false);
    await transfer.cancel();
    assert.equal(fixtureValue.children[0].sent.filter(command => command.op === 'click').length, 1);
    assert.equal(fixtureValue.children[0].sent.filter(command => command.op === 'armDownload').length, 1);
    assert.deepEqual(await readdir(fixtureValue.directory), []);
  }
});

test('missing services, read-only and mismatched sandbox ownership prevent arming', async context => {
  const missing = task();
  const fixtureValue = fixture(context);
  await fixtureValue.host.ensure(missing.exec, 'electron');
  await assert.rejects(fixtureValue.host.prepareTransfer(missing.exec, 'electron', { url: PAGE, directory: resolve('missing') }), { code: 'ELECTRON_HOST_TRANSFER_UNAVAILABLE' });
  for (const mutate of [value => { value.snapshot.mode = 'read-only'; }, value => { value.snapshot.sessionId = 'other'; },
    value => { value.snapshot.workspaceRoot = join(value.workspace, 'other'); }, value => { value.current.services.delete('fs'); }]) {
    const fixtureValue = await stagingFixture(context);
    mutate(fixtureValue);
    await assert.rejects(fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory }), { code: 'ELECTRON_HOST_TRANSFER_UNAVAILABLE' });
    assert.equal(fixtureValue.children[0].sent.length, 0);
  }
});

test('unsafe, nonempty, out-of-workspace and scoped-read-denied staging fail without fallback', async context => {
  for (const variant of ['nonempty', 'wrongname', 'outside', 'denied']) {
    const fixtureValue = await stagingFixture(context);
    let directory = fixtureValue.directory;
    if (variant === 'nonempty') await writeFile(join(directory, 'document.pdf'), 'baseline');
    if (variant === 'wrongname') { directory = join(fixtureValue.workspace, 'arbitrary'); await mkdir(directory); }
    if (variant === 'outside') directory = resolve(fixtureValue.workspace, '..', `.academic-electron-${randomUUID()}`);
    if (variant === 'denied') fixtureValue.filesystem.listDir = async () => { throw new Error('policy denied private'); };
    await assert.rejects(fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory }), { code: 'ELECTRON_HOST_TRANSFER_UNAVAILABLE' });
    assert.equal(fixtureValue.children[0].sent.length, 0);
    if (variant === 'nonempty') assert.equal(await readFile(join(directory, 'document.pdf'), 'utf8'), 'baseline');
  }
});

test('permission, filesystem service and workspace changes after prepare prevent arm', async context => {
  for (const mutate of [value => { value.snapshot.mode = 'read-only'; },
    value => { value.current.services.set('fs', { ...value.filesystem }); },
    value => { value.current.services.set('workingDirectory', { get: () => value.workspace }); }]) {
    const fixtureValue = await stagingFixture(context);
    const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
    mutate(fixtureValue);
    assert.equal(await transfer.arm(), false);
    assert.equal(fixtureValue.children[0].sent.length, 0);
    await transfer.cancel();
  }
});

test('staging replacement and symlink substitution never arm a different directory', async context => {
  const fixtureValue = await stagingFixture(context);
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  const preserved = join(fixtureValue.workspace, 'preserved');
  await rename(fixtureValue.directory, preserved);
  await mkdir(fixtureValue.directory, { mode: 0o700 });
  assert.equal(await transfer.arm(), false);
  assert.equal(fixtureValue.children[0].sent.length, 0);
  const next = await stagingFixture(context);
  const target = join(next.workspace, 'target');
  await mkdir(target);
  await rmdir(next.directory);
  await symlink(target, next.directory, process.platform === 'win32' ? 'junction' : 'dir');
  try {
    await assert.rejects(next.host.prepareTransfer(next.current.exec, 'electron', { url: PAGE, directory: next.directory }), { code: 'ELECTRON_HOST_TRANSFER_UNAVAILABLE' });
    assert.equal(next.children[0].sent.length, 0);
  } finally { await rmdir(next.directory); }
});

test('transfer ownership serializes prepare, arm, collection and cancellation', async context => {
  const fixtureValue = await stagingFixture(context, { handler: command => command.op === 'downloadState' ? undefined : defaultResult(command) });
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await assert.rejects(fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory }), { code: 'ELECTRON_HOST_BUSY' });
  const arming = transfer.arm();
  await assert.rejects(async () => fixtureValue.host.act(fixtureValue.current.exec, 'electron', 'inspect'), { code: 'ELECTRON_HOST_BUSY' });
  await arming;
  const completing = transfer.completed();
  await tick();
  await assert.rejects(async () => fixtureValue.host.act(fixtureValue.current.exec, 'electron', 'click', { url: PAGE, selector: '#pdf' }), { code: 'ELECTRON_HOST_BUSY' });
  await transfer.cancel();
  assert.equal(await completing, false);
  assert.equal(fixtureValue.children[0].sent.filter(command => command.op === 'click').length, 0);
  assert.deepEqual(await readdir(fixtureValue.directory), []);
});

test('task cancellation during polling settles promptly without cleanup outside the owner', async context => {
  const fixtureValue = await stagingFixture(context);
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await transfer.arm();
  const pending = transfer.completed();
  fixtureValue.current.controller.abort();
  assert.equal(await pending, false);
  await transfer.cancel();
  assert.deepEqual(await readdir(fixtureValue.directory), []);
  assert.equal(fixtureValue.calls.length, 1);
});

test('default process environment is accepted without starting a runtime', () => {
  const host = createElectronHost();
  assert.deepEqual(host.state(task().exec, 'electron'), { status: 'idle' });
  host.dispose();
});

test('two tasks cannot arm the same staging directory concurrently', async context => {
  const fixtureValue = await stagingFixture(context);
  const second = task();
  second.services.set('workingDirectory', fixtureValue.current.services.get('workingDirectory'));
  second.services.set('fs', fixtureValue.filesystem);
  second.services.set('sandboxPolicy', { resolve: () => ({ ...fixtureValue.snapshot, sessionId: second.exec.agent.id }) });
  await fixtureValue.host.ensure(second.exec, 'electron');
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await assert.rejects(fixtureValue.host.prepareTransfer(second.exec, 'electron', { url: PAGE, directory: fixtureValue.directory }), { code: 'ELECTRON_HOST_TRANSFER_UNAVAILABLE' });
  assert.equal(fixtureValue.children[1].sent.length, 0);
  await transfer.cancel();
  const next = await fixtureValue.host.prepareTransfer(second.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await next.cancel();
});

test('policy change during native polling stops immediately without another state request', async context => {
  let current;
  const fixtureValue = await stagingFixture(context, { handler: command => {
    if (command.op === 'downloadState') { current.snapshot.mode = 'read-only'; return { state: 'active' }; }
    return defaultResult(command);
  } });
  current = fixtureValue;
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await transfer.arm();
  assert.equal(await transfer.completed(), false);
  assert.equal(fixtureValue.children[0].sent.filter(command => command.op === 'downloadState').length, 1);
  assert.equal(fixtureValue.host.state(fixtureValue.current.exec, 'electron').status, 'closed');
});

test('same-task disposal does not revoke another task process', async context => {
  const fixtureValue = fixture(context);
  const first = task();
  const second = task();
  await fixtureValue.host.ensure(first.exec, 'electron');
  await fixtureValue.host.ensure(second.exec, 'electron');
  first.end();
  assert.equal(fixtureValue.children[0].kills, 1);
  assert.equal(fixtureValue.children[1].kills, 0);
  assert.deepEqual(await fixtureValue.host.act(second.exec, 'electron', 'inspect'), readyPage);
});

test('IPC transport failure and invalid runtime paths cannot trigger fallback launches', async context => {
  const current = task();
  const fixtureValue = fixture(context);
  await fixtureValue.host.ensure(current.exec, 'electron');
  fixtureValue.children[0].send = () => { throw new Error('private pipe detail'); };
  await assert.rejects(fixtureValue.host.act(current.exec, 'electron', 'inspect'), { code: 'ELECTRON_HOST_IPC_UNAVAILABLE' });
  assert.equal((await fixtureValue.host.ensure(current.exec, 'electron')).status, 'closed');
  assert.equal(fixtureValue.calls.length, 1);
  const invalid = fixture(context, { hostOptions: { resolveRuntime: async () => 'electron' } });
  const state = await invalid.host.ensure(task().exec, 'electron');
  assert.equal(state.status, 'unavailable');
  assert.equal(invalid.calls.length, 0);
});

test('forced transfer cancellation waits for process exit and refuses an unconfirmed writer stop', async context => {
  let started;
  const observed = new Promise(resolveObserved => { started = resolveObserved; });
  const fixtureValue = await stagingFixture(context, { handler: command => {
    if (command.op === 'downloadState') { started(); return undefined; }
    return defaultResult(command);
  },
    hostOptions: { shutdownTimeoutMs: 20 } });
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  await transfer.arm();
  const child = fixtureValue.children[0];
  child.kill = () => { child.kills++; return true; };
  const pending = transfer.completed();
  await observed;
  await assert.rejects(transfer.cancel(), { code: 'ELECTRON_HOST_STOP_UNCONFIRMED' });
  assert.equal(await pending, false);
  assert.deepEqual(await readdir(fixtureValue.directory), []);
  child.emit('exit', 1);
});

test('a challenge during arm preserves the exact window and returns a structured human handoff', async context => {
  const blocked = { url: PAGE, challenge: { blocked: true, kind: 'challenge' } };
  const fixtureValue = await stagingFixture(context, { handler: command => command.op === 'armDownload' ? blocked : defaultResult(command) });
  const transfer = await fixtureValue.host.prepareTransfer(fixtureValue.current.exec, 'electron', { url: PAGE, directory: fixtureValue.directory });
  assert.deepEqual(await transfer.arm(), blocked);
  assert.deepEqual(await transfer.arm(), blocked);
  assert.equal(await transfer.completed(), false);
  await transfer.cancel();
  assert.equal(fixtureValue.host.state(fixtureValue.current.exec, 'electron').status, 'connected');
  assert.deepEqual(fixtureValue.children[0].sent.map(command => command.op), ['armDownload']);
  assert.equal(fixtureValue.children[0].kills, 0);
  assert.deepEqual(await readdir(fixtureValue.directory), []);
});

test('real parent-channel adapter interoperates with the host through synthetic child IPC', async context => {
  const current = task();
  const executed = [];
  let stopAdapter;
  const fixtureValue = fixture(context, { hostOptions: { spawnProcess() {
    const parent = new FakeChild();
    const channel = new EventEmitter();
    channel.connected = true;
    parent.send = (command, callback) => { parent.sent.push(structuredClone(command)); callback?.(null); queueMicrotask(() => channel.emit('message', command)); };
    channel.send = (reply, callback) => { callback?.(null); queueMicrotask(() => parent.emit('message', reply)); };
    parent.disconnect = () => { parent.connected = false; channel.connected = false; channel.emit('disconnect'); parent.emit('disconnect'); };
    const adapter = attachParentChannel(channel, { async execute(operation, args) { executed.push(operation); return defaultResult({ op: operation, args }); }, async dispose() {} });
    stopAdapter = adapter.dispose;
    queueMicrotask(() => adapter.ready());
    return parent;
  } } });
  await fixtureValue.host.ensure(current.exec, 'electron');
  assert.deepEqual(await fixtureValue.host.act(current.exec, 'electron', 'open', { url: PAGE }), { opened: true, url: PAGE });
  assert.deepEqual(await fixtureValue.host.act(current.exec, 'electron', 'inspect'), readyPage);
  assert.equal((await fixtureValue.host.act(current.exec, 'electron', 'identity')).url, PAGE);
  assert.deepEqual(executed, ['open', 'inspect', 'identity']);
  fixtureValue.host.dispose();
  await stopAdapter();
});
