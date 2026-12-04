import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicUrl } from './academic-target.js';
import { resolveElectronRuntime } from './electron-runtime.js';

const ENTRY = fileURLToPath(new URL('../electron/main.cjs', import.meta.url));
const OPERATIONS = new Set(['open', 'inspect', 'metadata', 'controls', 'click', 'identity', 'href']);
const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const failure = code => Object.assign(new Error(`Academic Electron operation unavailable (${code}); no action was retried.`), { code: `ELECTRON_HOST_${code}` });
const requireValue = (condition, code = 'INVALID_REQUEST') => { if (!condition) throw failure(code); };

function fields(value, required, optional = []) {
  requireValue(object(value) && required.every(key => own(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key)));
}

function text(value, limit, empty = false) {
  requireValue(typeof value === 'string' && (empty || value.length > 0) && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value));
  return value;
}

function safeJson(value, depth = 0, count = { nodes: 0 }) {
  requireValue(++count.nodes <= 5000 && depth <= 12, 'INVALID_RESULT');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') { requireValue(Number.isFinite(value), 'INVALID_RESULT'); return; }
  if (typeof value === 'string') { requireValue(value.length <= 65536 && !value.includes('\0'), 'INVALID_RESULT'); return; }
  requireValue(Array.isArray(value) || object(value), 'INVALID_RESULT');
  for (const [key, child] of Object.entries(value)) {
    requireValue(!['__proto__', 'constructor', 'prototype'].includes(key) && !key.includes('\0'), 'INVALID_RESULT');
    safeJson(child, depth + 1, count);
  }
}

function url(value) {
  try { requireValue(typeof value === 'string' && value.length <= 4096); return publicUrl(value).href; }
  catch { throw failure('INVALID_REQUEST'); }
}

function commandArgs(operation, args) {
  requireValue(OPERATIONS.has(operation));
  if (operation === 'open') { fields(args, ['url']); return { url: url(args.url) }; }
  if (operation === 'click') { fields(args, ['selector', 'url']); return { selector: text(args.selector, 2048), url: url(args.url) }; }
  if (operation === 'metadata') {
    fields(args, ['hostname']);
    const hostname = text(args.hostname, 253, true);
    if (hostname) requireValue(/^[a-z\d.-]+$/i.test(hostname) && url(`https://${hostname}/`) === `https://${hostname.toLowerCase()}/`);
    return { hostname };
  }
  fields(args, []);
  return {};
}

function output(operation, value, sessionId) {
  const boolean = input => { requireValue(typeof input === 'boolean'); return input; };
  const kind = input => { requireValue(['ready', 'login', 'challenge'].includes(input)); return input; };
  if (object(value) && own(value, 'challenge')) {
    requireValue(object(value.challenge) && value.challenge.blocked === true);
    return { ...(operation === 'click' ? { clicked: false } : {}), challenge: { blocked: true,
      ...(own(value.challenge, 'kind') ? { kind: kind(value.challenge.kind) } : {}) }, url: url(value.url) };
  }
  if (operation === 'href') return value === null ? null : url(value);
  requireValue(object(value));
  if (operation === 'armDownload') { requireValue(value.armed === true); return { armed: true }; }
  if (operation === 'cancelDownload') { requireValue(value.cancelled === true); return { cancelled: true }; }
  if (operation === 'downloadState') {
    requireValue(['armed', 'active', 'completed', 'failed', 'cancelled'].includes(value.state));
    return { state: value.state };
  }
  if (operation === 'identity') {
    requireValue(typeof value.tabId === 'string' || Number.isSafeInteger(value.tabId));
    const identity = { sessionId, tabId: text(String(value.tabId), 200) };
    if (value.url === null) { requireValue(value.empty === true); return { ...identity, url: null, empty: true }; }
    return { ...identity, url: url(value.url) };
  }
  if (operation === 'metadata') {
    const result = { pageUrl: url(value.pageUrl), articleEvidence: boolean(value.articleEvidence) };
    for (const [key, limit] of Object.entries({ title: 1000, author: 300, year: 4, venue: 500, platform: 80, doi: 512 })) {
      if (own(value, key)) result[key] = text(value[key], limit, true);
    }
    return result;
  }
  if (operation === 'controls') {
    requireValue(Array.isArray(value.candidates) && value.candidates.length <= 30);
    const result = { url: url(value.url), candidates: value.candidates.map(candidate => {
      requireValue(object(candidate));
      const item = { selector: text(candidate.selector, 2048), label: text(candidate.label, 240, true) };
      for (const key of ['automatic', 'primaryArticlePdf', 'primaryArticleDocument']) if (own(candidate, key)) item[key] = boolean(candidate[key]);
      if (own(candidate, 'frame')) item.frame = candidate.frame === null ? null : text(candidate.frame, 4096);
      if (own(candidate, 'score')) { requireValue(Number.isFinite(candidate.score) && candidate.score >= 0 && candidate.score <= 100); item.score = candidate.score; }
      return item;
    }) };
    for (const key of ['framesPresent', 'ambiguous', 'truncated']) if (own(value, key)) result[key] = boolean(value[key]);
    if (own(value, 'automaticSelector')) result.automaticSelector = value.automaticSelector === null ? null : text(value.automaticSelector, 2048);
    if (own(value, 'totalCandidates')) { requireValue(Number.isSafeInteger(value.totalCandidates) && value.totalCandidates >= 0 && value.totalCandidates <= 100000); result.totalCandidates = value.totalCandidates; }
    return result;
  }
  if (operation === 'inspect') {
    const result = { url: url(value.url), kind: kind(value.kind) };
    if (own(value, 'title')) result.title = text(value.title, 2000, true);
    if (own(value, 'readyState')) { requireValue(['loading', 'interactive', 'complete'].includes(value.readyState)); result.readyState = value.readyState; }
    return result;
  }
  const result = {};
  if (operation === 'click') result.clicked = boolean(value.clicked);
  if (own(value, 'url')) result.url = url(value.url);
  for (const key of ['opened', 'manual']) if (own(value, key)) result[key] = boolean(value[key]);
  if (own(value, 'kind')) result.kind = kind(value.kind);
  if (operation === 'open') requireValue(own(result, 'url'));
  return result;
}

function childEnvironment(environment) {
  const result = {};
  const paths = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'XDG_RUNTIME_DIR']);
  for (const [key, value] of Object.entries(environment)) {
    if (typeof value !== 'string' || value.length > 4096 || /[\u0000-\u001f\u007f]/u.test(value)) continue;
    const normalized = key.toUpperCase();
    if (paths.has(normalized) && isAbsolute(value) && !value.startsWith('\\\\') && !value.includes('://')) result[key] = value;
    else if (/^(?:LANG|LC_ALL|LC_CTYPE|LC_MESSAGES)$/.test(normalized) && /^[a-z\d_.@-]{1,80}$/i.test(value)) result[key] = value;
    else if (normalized === 'DISPLAY' && /^:\d+(?:\.\d+)?$/.test(value)) result[key] = value;
    else if (normalized === 'WAYLAND_DISPLAY' && /^wayland-[a-z\d_-]{1,80}$/i.test(value)) result[key] = value;
  }
  return result;
}

const samePath = (left, right) => process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
const within = (root, path) => { const part = relative(root, path); return part !== '' && part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part); };

async function directoryIdentity(path) {
  requireValue(typeof path === 'string' && isAbsolute(path) && !path.startsWith('\\\\') && !/[\u0000-\u001f\u007f]/u.test(path) && resolve(path) === path, 'TRANSFER_UNAVAILABLE');
  const name = basename(path);
  requireValue(name.startsWith('.academic-electron-') && UUID.test(name.slice('.academic-electron-'.length)), 'TRANSFER_UNAVAILABLE');
  let current = path;
  while (true) {
    const stat = await lstat(current);
    requireValue(stat.isDirectory() && !stat.isSymbolicLink(), 'TRANSFER_UNAVAILABLE');
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  requireValue(samePath(await realpath(path), path), 'TRANSFER_UNAVAILABLE');
  const stat = await lstat(path);
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode };
}

export function createElectronHost({ resolveRuntime = resolveElectronRuntime, spawnProcess = spawn,
  environment = process.env, startupTimeoutMs = 60000, commandTimeoutMs = 15000,
  downloadTimeoutMs = 12000, pollIntervalMs = 250, shutdownTimeoutMs = 2000, maxTasks = 32 } = {}) {
  requireValue(typeof resolveRuntime === 'function' && typeof spawnProcess === 'function' && environment !== null && typeof environment === 'object' && !Array.isArray(environment));
  for (const [value, maximum] of [[startupTimeoutMs, 120000], [commandTimeoutMs, 30000],
    [downloadTimeoutMs, 15000], [pollIntervalMs, 1000], [shutdownTimeoutMs, 5000], [maxTasks, 64]]) {
    requireValue(Number.isSafeInteger(value) && value > 0 && value <= maximum);
  }
  const rows = new Map();
  const owners = new WeakMap();
  const cleanups = new Set();
  const transferDirectories = new Map();
  let disposed = false;

  const summary = row => row ? { status: row.status,
    ...(row.sessionId ? { sessionId: row.sessionId } : {}), ...(row.code ? { code: row.code } : {}) } : { status: 'idle' };
  const active = row => {
    requireValue(!disposed && rows.get(row.ownerId) === row && owners.get(row.owner) === row
      && row.owner.id === row.ownerId && row.owner.session === row.session && row.session.id === row.ownerId
      && row.owner.ctx === row.context && !row.signal.aborted, 'TASK_UNAVAILABLE');
    try { row.context.fiber.assertActive(); } catch { throw failure('TASK_UNAVAILABLE'); }
  };
  const settle = (row, error, value) => {
    const pending = row.pending;
    if (!pending) return;
    row.pending = null;
    clearTimeout(pending.timer);
    pending.signal.removeEventListener('abort', pending.abort);
    if (error) pending.reject(error); else pending.resolve(value);
  };
  const stop = (row, code = 'PROCESS_CLOSED', status = 'closed') => {
    if (row.status === 'closed' || row.status === 'unavailable') return;
    row.status = status;
    row.code = `ELECTRON_HOST_${code}`;
    row.startController.abort();
    clearTimeout(row.startTimer);
    row.signal.removeEventListener('abort', row.abort);
    if (row.transfer) { row.transfer.cancelled = true; row.transfer.controller.abort(); row.transfer.release?.(); }
    settle(row, failure(code));
    row.finishStart?.(summary(row));
    row.finishStart = null;
    const child = row.child;
    if (child) {
      try { if (child.connected) child.disconnect(); } catch {}
      try { if (child.exitCode === null || child.exitCode === undefined) child.kill(); } catch {}
    }
  };
  const validateExec = (exec, target) => {
    requireValue(target === 'electron', 'INVALID_TARGET');
    requireValue(!disposed && exec?.agent && typeof exec.agent === 'object'
      && typeof exec.agent.id === 'string' && exec.agent.id.length > 0 && exec.agent.id.length <= 200
      && exec.agent.session && typeof exec.agent.session === 'object' && exec.agent.session.id === exec.agent.id
      && typeof exec.agent.ctx?.effect === 'function' && typeof exec.agent.ctx?.fiber?.assertActive === 'function'
      && exec.signal instanceof AbortSignal, 'TASK_UNAVAILABLE');
    requireValue(!exec.signal.aborted, 'CANCELLED');
    try { exec.agent.ctx.fiber.assertActive(); } catch { throw failure('TASK_UNAVAILABLE'); }
    const row = owners.get(exec.agent);
    if (row) {
      try { active(row); } catch { stop(row, 'TASK_UNAVAILABLE'); throw failure('TASK_UNAVAILABLE'); }
    }
    requireValue(!rows.has(exec.agent.id) || rows.get(exec.agent.id) === row, 'TASK_UNAVAILABLE');
    return row;
  };
  const connected = (exec, target) => {
    const row = validateExec(exec, target);
    requireValue(row?.status === 'connected' && row.child?.connected === true, 'NOT_CONNECTED');
    return row;
  };
  const message = (row, value) => {
    if (row.status === 'closed' || row.status === 'unavailable') return;
    try {
      active(row);
      safeJson(value);
      requireValue(Buffer.byteLength(JSON.stringify(value)) <= 262144, 'INVALID_RESULT');
      requireValue(object(value) && value.v === 1, 'INVALID_RESULT');
      if (value.type === 'ready') {
        fields(value, ['v', 'type']);
        requireValue(row.status === 'starting' && row.child?.connected === true, 'INVALID_RESULT');
        row.status = 'connected';
        row.sessionId = randomUUID();
        clearTimeout(row.startTimer);
        row.finishStart(summary(row));
        row.finishStart = null;
        return;
      }
      if (value.type === 'closed') { fields(value, ['v', 'type']); stop(row, 'WINDOW_CLOSED'); return; }
      fields(value, ['v', 'type', 'id', 'ok'], value.ok === true ? ['value'] : ['code']);
      requireValue(value.type === 'reply' && row.status === 'connected' && row.pending
        && value.id === row.pending.id && typeof value.ok === 'boolean', 'INVALID_RESULT');
      if (!value.ok) { stop(row, 'COMMAND_FAILED'); return; }
      requireValue(own(value, 'value'), 'INVALID_RESULT');
      const result = output(row.pending.operation, value.value, row.sessionId);
      if (row.pending.operation === 'click' && result.clicked === false && !result.challenge
        || row.pending.operation === 'open' && result.opened === false && !result.challenge) {
        stop(row, 'ACTION_REFUSED');
        return;
      }
      settle(row, null, result);
    } catch { stop(row, 'INVALID_RESULT'); }
  };
  const send = (row, exec, operation, args, timeoutMs = commandTimeoutMs) => {
    try { active(row); requireValue(!exec.signal.aborted, 'CANCELLED'); }
    catch { stop(row, 'CANCELLED'); throw failure('CANCELLED'); }
    requireValue(row.status === 'connected' && row.child?.connected === true, 'NOT_CONNECTED');
    requireValue(!row.pending, 'BUSY');
    const id = randomUUID();
    return new Promise((resolveCall, rejectCall) => {
      const pending = { id, operation, signal: exec.signal, resolve: resolveCall, reject: rejectCall,
        abort: () => stop(row, 'CANCELLED'), timer: null };
      row.pending = pending;
      pending.timer = setTimeout(() => stop(row, 'COMMAND_TIMEOUT'), timeoutMs);
      exec.signal.addEventListener('abort', pending.abort, { once: true });
      if (exec.signal.aborted) { stop(row, 'CANCELLED'); return; }
      try {
        row.child.send({ v: 1, type: 'call', id, op: operation, args }, error => {
          if (error && row.pending === pending) stop(row, 'IPC_UNAVAILABLE');
        });
      } catch { stop(row, 'IPC_UNAVAILABLE'); }
    });
  };
  const launch = async row => {
    try {
      const executable = await resolveRuntime({ signal: row.startController.signal });
      active(row);
      if (row.status !== 'starting') return;
      requireValue(typeof executable === 'string' && isAbsolute(executable)
        && !/[\u0000-\u001f\u007f]/u.test(executable) && !executable.startsWith('\\\\'), 'RUNTIME_UNAVAILABLE');
      const child = spawnProcess(executable, [ENTRY], { cwd: dirname(ENTRY), env: childEnvironment(environment),
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'], shell: false, windowsHide: false, detached: false, serialization: 'json' });
      row.child = child;
      requireValue(child && typeof child.on === 'function' && typeof child.send === 'function'
        && typeof child.kill === 'function' && typeof child.disconnect === 'function', 'SPAWN_UNAVAILABLE');
      row.exitPromise = new Promise(resolveExit => { row.resolveExit = resolveExit; });
      const exited = () => { row.exited = true; row.resolveExit(); };
      child.on('message', value => message(row, value));
      child.on('error', () => stop(row, 'PROCESS_ERROR', row.status === 'starting' ? 'unavailable' : 'closed'));
      child.on('exit', () => { exited(); stop(row, 'PROCESS_EXIT', row.status === 'starting' ? 'unavailable' : 'closed'); });
      child.on('close', () => { exited(); stop(row, 'PROCESS_EXIT', row.status === 'starting' ? 'unavailable' : 'closed'); });
      child.on('disconnect', () => stop(row, 'IPC_DISCONNECTED', row.status === 'starting' ? 'unavailable' : 'closed'));
      if (row.status !== 'starting') stop(row, 'TASK_UNAVAILABLE');
    } catch (error) {
      const runtimeCodes = new Set(['ELECTRON_RUNTIME_UNSUPPORTED', 'ELECTRON_RUNTIME_ASSET_MISSING', 'ELECTRON_RUNTIME_INTEGRITY',
        'ELECTRON_RUNTIME_CACHE_UNAVAILABLE', 'ELECTRON_RUNTIME_BUSY', 'ELECTRON_RUNTIME_EXTRACTOR_UNAVAILABLE', 'ELECTRON_RUNTIME_EXTRACTION_FAILED']);
      const code = runtimeCodes.has(error?.code) ? error.code.slice('ELECTRON_'.length) : 'RUNTIME_UNAVAILABLE';
      stop(row, row.startController.signal.aborted ? 'CANCELLED' : code, 'unavailable');
    }
  };
  const stopped = async row => {
    if (!row.child || row.exited) return;
    requireValue(row.exitPromise, 'STOP_UNCONFIRMED');
    let timer;
    try {
      await Promise.race([row.exitPromise, new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(failure('STOP_UNCONFIRMED')), shutdownTimeoutMs);
      })]);
    } finally { clearTimeout(timer); }
  };

  const host = {
    state(exec, target) {
      try { return summary(validateExec(exec, target)); }
      catch (error) { return { status: 'unavailable', code: error.code ?? 'ELECTRON_HOST_TASK_UNAVAILABLE' }; }
    },
    ensure(exec, target) {
      const previous = validateExec(exec, target);
      if (previous) return previous.status === 'starting' ? Promise.reject(failure('BUSY')) : Promise.resolve(summary(previous));
      requireValue(rows.size < maxTasks, 'TASK_LIMIT');
      const row = { owner: exec.agent, ownerId: exec.agent.id, session: exec.agent.session, context: exec.agent.ctx,
        signal: exec.signal, status: 'starting', startController: new AbortController(), pending: null, transfer: null };
      rows.set(row.ownerId, row);
      owners.set(row.owner, row);
      row.started = new Promise(resolveStart => { row.finishStart = resolveStart; });
      row.abort = () => stop(row, 'CANCELLED');
      row.signal.addEventListener('abort', row.abort, { once: true });
      row.startTimer = setTimeout(() => stop(row, 'START_TIMEOUT', 'unavailable'), startupTimeoutMs);
      try {
        let cleanup;
        cleanup = row.context.effect(() => () => { stop(row, 'TASK_ENDED'); rows.delete(row.ownerId); cleanups.delete(cleanup); });
        if (typeof cleanup === 'function') cleanups.add(cleanup);
        if (row.signal.aborted) stop(row, 'CANCELLED');
        if (row.status === 'starting') void launch(row);
      } catch { stop(row, 'TASK_UNAVAILABLE', 'unavailable'); }
      return row.started;
    },
    act(exec, target, operation, args = {}) {
      const normalized = commandArgs(operation, args);
      const row = connected(exec, target);
      requireValue(!row.transfer?.preparing && !row.transfer?.arming && !row.transfer?.waiting && !row.transfer?.cancelling, 'BUSY');
      return send(row, exec, operation, normalized);
    },
    async prepareTransfer(exec, target, args) {
      fields(args, ['url', 'directory']);
      const pageUrl = url(args.url);
      const row = connected(exec, target);
      requireValue(!row.pending && !row.transfer, 'BUSY');
      const transaction = { id: randomUUID(), preparing: true, cancelled: false, controller: new AbortController() };
      row.transfer = transaction;
      let policy;
      let filesystem;
      let directoryService;
      let workspace;
      let policyKey;
      let identity;
      let timer;
      const abort = () => stop(row, 'CANCELLED');
      exec.signal.addEventListener('abort', abort, { once: true });
      const release = () => {
        clearTimeout(timer);
        exec.signal.removeEventListener('abort', abort);
        if (row.transfer === transaction) row.transfer = null;
        if (transferDirectories.get(transaction.directoryKey) === transaction) transferDirectories.delete(transaction.directoryKey);
      };
      transaction.release = release;
      const check = () => {
        active(row);
        requireValue(row.status === 'connected' && row.transfer === transaction && !transaction.cancelled && !exec.signal.aborted, 'TRANSFER_UNAVAILABLE');
        requireValue(row.context.get('sandboxPolicy') === policy && row.context.get('workingDirectory') === directoryService
          && row.context.get('fs') === filesystem && directoryService.get(row.session) === workspace, 'TRANSFER_UNAVAILABLE');
        const snapshot = policy.resolve({ session: row.session });
        requireValue(JSON.stringify([snapshot?.mode, snapshot?.workspaceRoot, snapshot?.sessionId]) === policyKey, 'TRANSFER_UNAVAILABLE');
      };
      const guard = async (empty = false) => {
        check();
        const mapped = await filesystem.resolve(args.directory, { cwd: workspace, signal: exec.signal });
        check();
        requireValue(filesystem.processPath(mapped) === args.directory, 'TRANSFER_UNAVAILABLE');
        const workTarget = await filesystem.resolve(workspace, { cwd: workspace, signal: exec.signal });
        check();
        requireValue(filesystem.processPath(workTarget) === workspace && filesystem.contains(workTarget, mapped) === true, 'TRANSFER_UNAVAILABLE');
        const current = await directoryIdentity(args.directory);
        check();
        requireValue(JSON.stringify(current) === JSON.stringify(identity), 'TRANSFER_UNAVAILABLE');
        if (empty) {
          const entries = await filesystem.listDir(mapped, exec.signal);
          check();
          requireValue(Array.isArray(entries) && entries.length === 0 && (await readdir(args.directory)).length === 0, 'TRANSFER_UNAVAILABLE');
          check();
        }
      };
      const stopTransfer = code => {
        transaction.cancelled = true;
        transaction.controller.abort();
        stop(row, code);
        release();
      };
      const pause = milliseconds => new Promise((resolvePause, rejectPause) => {
        const signal = transaction.controller.signal;
        const abortPause = () => { clearTimeout(pauseTimer); signal.removeEventListener('abort', abortPause); rejectPause(failure('CANCELLED')); };
        const pauseTimer = setTimeout(() => { signal.removeEventListener('abort', abortPause); resolvePause(); }, milliseconds);
        signal.addEventListener('abort', abortPause, { once: true });
        if (signal.aborted) abortPause();
      });
      try {
        requireValue(typeof row.context.get === 'function', 'TRANSFER_UNAVAILABLE');
        policy = row.context.get('sandboxPolicy');
        filesystem = row.context.get('fs');
        directoryService = row.context.get('workingDirectory');
        requireValue(typeof policy?.resolve === 'function' && typeof directoryService?.get === 'function'
          && typeof filesystem?.resolve === 'function' && typeof filesystem?.processPath === 'function'
          && typeof filesystem?.processPathFromHostPath === 'function' && typeof filesystem?.contains === 'function'
          && typeof filesystem?.listDir === 'function', 'TRANSFER_UNAVAILABLE');
        workspace = directoryService.get(row.session);
        const snapshot = policy.resolve({ session: row.session });
        requireValue(['workspace-write', 'danger-full-access'].includes(snapshot?.mode) && snapshot.sessionId === row.ownerId
          && typeof snapshot.workspaceRoot === 'string' && isAbsolute(snapshot.workspaceRoot)
          && typeof workspace === 'string' && isAbsolute(workspace) && resolve(workspace) === workspace
          && typeof args.directory === 'string' && within(workspace, args.directory), 'TRANSFER_UNAVAILABLE');
        requireValue(snapshot.mode === 'danger-full-access' || samePath(resolve(snapshot.workspaceRoot), workspace)
          || within(resolve(snapshot.workspaceRoot), workspace), 'TRANSFER_UNAVAILABLE');
        requireValue(filesystem.processPathFromHostPath(args.directory) === args.directory, 'TRANSFER_UNAVAILABLE');
        policyKey = JSON.stringify([snapshot.mode, snapshot.workspaceRoot, snapshot.sessionId]);
        identity = await directoryIdentity(args.directory);
        check();
        transaction.directoryKey = process.platform === 'win32' ? args.directory.toLowerCase() : args.directory;
        requireValue(!transferDirectories.has(transaction.directoryKey), 'TRANSFER_UNAVAILABLE');
        transferDirectories.set(transaction.directoryKey, transaction);
        await guard(true);
        transaction.preparing = false;
        timer = setTimeout(() => stopTransfer('TRANSFER_TIMEOUT'), downloadTimeoutMs + 15000);
        const transfer = {
          arm() {
            if (transaction.armPromise) return transaction.armPromise;
            transaction.arming = true;
            transaction.armPromise = (async () => {
              try {
                await guard(true);
                const result = await send(row, exec, 'armDownload', { url: pageUrl, directory: args.directory, id: transaction.id });
                check();
                if (result.challenge?.blocked === true) { transaction.armBlocked = result; return result; }
                requireValue(result.armed === true, 'TRANSFER_UNAVAILABLE');
                transaction.armed = true;
                return true;
              } catch { stopTransfer('TRANSFER_UNAVAILABLE'); return false; }
              finally { transaction.arming = false; }
            })();
            return transaction.armPromise;
          },
          completed() {
            if (transaction.completion) return transaction.completion;
            if (transaction.armBlocked) return transaction.completion = Promise.resolve(false);
            transaction.completion = (async () => {
              transaction.waiting = true;
              const deadline = performance.now() + downloadTimeoutMs;
              try {
                check();
                requireValue(transaction.armed === true, 'TRANSFER_UNAVAILABLE');
                while (true) {
                  await guard();
                  const remaining = Math.ceil(deadline - performance.now());
                  if (remaining <= 0) { stopTransfer('TRANSFER_TIMEOUT'); return false; }
                  const result = await send(row, exec, 'downloadState', { id: transaction.id }, Math.min(commandTimeoutMs, remaining));
                  check();
                  if (result.state === 'completed') {
                    await guard();
                    const entries = await readdir(args.directory);
                    check();
                    requireValue(entries.length === 1 && entries[0] === 'document.pdf', 'TRANSFER_UNAVAILABLE');
                    const stat = await lstat(resolve(args.directory, 'document.pdf'));
                    check();
                    requireValue(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size > 0 && stat.size <= 64 * 1024 * 1024, 'TRANSFER_UNAVAILABLE');
                    clearTimeout(timer);
                    return true;
                  }
                  if (result.state === 'failed' || result.state === 'cancelled') return false;
                  await pause(Math.min(pollIntervalMs, Math.max(1, deadline - performance.now())));
                }
              } catch { stopTransfer('TRANSFER_UNAVAILABLE'); return false; }
              finally { transaction.waiting = false; }
            })();
            return transaction.completion;
          },
          cancel() {
            if (transaction.cancelPromise) return transaction.cancelPromise;
            transaction.cancelPromise = (async () => {
              const wasCancelled = transaction.cancelled;
              transaction.cancelled = true;
              transaction.cancelling = true;
              transaction.controller.abort();
              clearTimeout(timer);
              try {
                if (!wasCancelled && row.status === 'connected') {
                  if (row.pending) stop(row, 'CANCELLED');
                  else if (transaction.armed) await send(row, exec, 'cancelDownload', { id: transaction.id });
                }
              } catch { stop(row, 'CANCELLED'); }
              finally { release(); }
              if (row.status !== 'connected') await stopped(row);
              return true;
            })();
            return transaction.cancelPromise;
          },
        };
        return transfer;
      } catch {
        transaction.cancelled = true;
        transaction.controller.abort();
        release();
        throw failure('TRANSFER_UNAVAILABLE');
      }
    },
    revokeAll() { for (const row of rows.values()) stop(row, 'REVOKED'); },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const row of rows.values()) stop(row, 'DISPOSED');
      for (const cleanup of cleanups) { try { cleanup(); } catch {} }
      cleanups.clear();
      rows.clear();
    },
  };
  return host;
}
