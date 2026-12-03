import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { publicUrl } from './native-surfaces.js';

const TARGETS = new Set(['edge-existing', 'chrome-existing', 'electron']);
const OPERATIONS = new Set(['open', 'inspect', 'metadata', 'controls', 'click', 'identity', 'href']);
const ROUTES = new Set(['/pair', '/next', '/result', '/disconnect']);
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const token = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const messages = Object.freeze({
  'invalid-request': 'Invalid native academic browser request.',
  unauthorized: 'Native academic browser authorization is unavailable.',
  expired: 'Native academic browser authorization expired.',
  busy: 'A native academic browser operation is already pending.',
  unavailable: 'Native academic browser is unavailable for this task.',
  'rate-limited': 'Native academic browser request limit reached.',
  cancelled: 'Native academic browser operation was cancelled.',
  timeout: 'Native academic browser operation timed out; it will not be retried.',
  'client-error': 'The native academic browser did not complete the operation; it will not be retried.',
  'invalid-result': 'The native academic browser returned an invalid result.',
});

function error(code, status = 400) {
  const failure = new Error(messages[code] ?? messages.unavailable);
  failure.code = `NATIVE_HUB_${code.replaceAll('-', '_').toUpperCase()}`;
  failure.reason = code;
  failure.status = status;
  return failure;
}

function requireValue(condition, code = 'invalid-request', status = 400) {
  if (!condition) throw error(code, status);
}

function bounded(value, maximum, allowEmpty = false) {
  requireValue(typeof value === 'string' && (allowEmpty || value.length > 0) && value.length <= maximum && !/[\u0000-\u001f\u007f]/u.test(value));
  return value;
}

function fields(value, required, optional = []) {
  requireValue(object(value) && required.every(key => own(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key)));
}

function safeJson(value, depth = 0, count = { nodes: 0 }) {
  requireValue(++count.nodes <= 5000 && depth <= 12);
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') { requireValue(Number.isFinite(value)); return; }
  if (typeof value === 'string') { requireValue(value.length <= 65536 && !value.includes('\0')); return; }
  requireValue(Array.isArray(value) || object(value));
  for (const [key, child] of Object.entries(value)) {
    requireValue(!['__proto__', 'constructor', 'prototype'].includes(key) && !key.includes('\0'));
    safeJson(child, depth + 1, count);
  }
}

function url(value) {
  try { requireValue(typeof value === 'string' && value.length <= 4096); return publicUrl(value).href; }
  catch { throw error('invalid-request'); }
}

function commandArgs(operation, args) {
  requireValue(OPERATIONS.has(operation));
  if (operation === 'open') { fields(args, ['url']); return { url: url(args.url) }; }
  if (operation === 'click') {
    fields(args, ['selector', 'url']);
    return { selector: bounded(args.selector, 2048), url: url(args.url) };
  }
  if (operation === 'metadata') {
    fields(args, ['hostname']);
    const hostname = bounded(args.hostname, 253, true);
    if (hostname) requireValue(/^[a-z\d.-]+$/i.test(hostname) && url(`https://${hostname}/`) === `https://${hostname.toLowerCase()}/`);
    return { hostname };
  }
  fields(args, []);
  return {};
}

function output(operation, value, sessionId) {
  const string = (input, size = 8192, empty = false) => bounded(input, size, empty);
  const boolean = input => { requireValue(typeof input === 'boolean'); return input; };
  const pageKind = input => { requireValue(['ready', 'login', 'challenge'].includes(input)); return input; };
  const result = {};
  if (object(value) && own(value, 'challenge')) {
    requireValue(object(value.challenge) && value.challenge.blocked === true);
    const challenge = { blocked: true };
    if (own(value.challenge, 'kind')) challenge.kind = pageKind(value.challenge.kind);
    return { ...(operation === 'click' ? { clicked: false } : {}), challenge, url: url(value.url) };
  }
  if (operation === 'href') return url(value);
  requireValue(object(value));
  if (operation === 'identity') {
    requireValue(typeof value.tabId === 'string' || Number.isSafeInteger(value.tabId));
    return { sessionId, tabId: string(String(value.tabId), 200), url: url(value.url) };
  }
  if (operation === 'metadata') {
    const limits = { title: 1000, author: 300, year: 4, venue: 500, platform: 80, doi: 512 };
    for (const [key, limit] of Object.entries(limits)) if (own(value, key)) result[key] = string(value[key], limit, true);
    result.pageUrl = url(value.pageUrl);
    result.articleEvidence = boolean(value.articleEvidence);
    return result;
  }
  if (operation === 'controls') {
    requireValue(Array.isArray(value.candidates) && value.candidates.length <= 30);
    result.url = url(value.url);
    result.candidates = value.candidates.map(candidate => {
      requireValue(object(candidate));
      const item = { selector: string(candidate.selector, 2048), label: string(candidate.label, 240, true) };
      for (const key of ['automatic', 'primaryArticlePdf', 'primaryArticleDocument']) if (own(candidate, key)) item[key] = boolean(candidate[key]);
      if (own(candidate, 'frame')) { requireValue(candidate.frame === null || typeof candidate.frame === 'string'); item.frame = candidate.frame === null ? null : string(candidate.frame, 4096); }
      if (own(candidate, 'score')) { requireValue(Number.isFinite(candidate.score) && candidate.score >= 0 && candidate.score <= 100); item.score = candidate.score; }
      return item;
    });
    for (const key of ['framesPresent', 'ambiguous', 'truncated']) if (own(value, key)) result[key] = boolean(value[key]);
    if (own(value, 'automaticSelector')) result.automaticSelector = value.automaticSelector === null ? null : string(value.automaticSelector, 2048);
    if (own(value, 'totalCandidates')) { requireValue(Number.isSafeInteger(value.totalCandidates) && value.totalCandidates >= 0 && value.totalCandidates <= 100000); result.totalCandidates = value.totalCandidates; }
    return result;
  }
  if (operation === 'inspect') {
    result.url = url(value.url);
    result.kind = pageKind(value.kind);
    if (own(value, 'title')) result.title = string(value.title, 2000, true);
    if (own(value, 'readyState')) { requireValue(['loading', 'interactive', 'complete'].includes(value.readyState)); result.readyState = value.readyState; }
    return result;
  }
  if (operation === 'click') result.clicked = boolean(value.clicked);
  if (own(value, 'url')) result.url = url(value.url);
  for (const key of ['opened', 'manual']) if (own(value, key)) result[key] = boolean(value[key]);
  if (own(value, 'kind')) result.kind = pageKind(value.kind);
  if (operation === 'open') requireValue(own(result, 'url'));
  return result;
}

export function createNativeHub({ now = Date.now, pairingTtlMs = 120_000, commandTimeoutMs = 15_000,
  idleTtlMs = 30 * 60_000, sessionTtlMs = 2 * 60 * 60_000, maxTasks = 32, maxBodyBytes = 262144,
  requestTimeoutMs = 5000, requestsPerMinute = 2400 } = {}) {
  for (const [value, maximum] of [[pairingTtlMs, 120_000], [commandTimeoutMs, 30_000], [idleTtlMs, 30 * 60_000],
    [sessionTtlMs, 2 * 60 * 60_000], [maxTasks, 64], [maxBodyBytes, 262144], [requestTimeoutMs, 10_000], [requestsPerMinute, 10000]]) {
    requireValue(Number.isSafeInteger(value) && value > 0 && value <= maximum);
  }
  requireValue(typeof now === 'function');
  const rows = new Map();
  const byAgent = new WeakMap();
  const secrets = new Map();
  const tickets = new Map();
  const sockets = new Set();
  let server;
  let listening;
  let port = 0;
  let disposed = false;
  let globalRate = { at: now(), count: 0 };

  const active = row => {
    requireValue(!disposed && rows.get(row.id) === row && row.owner.session === row.session
      && row.owner.id === row.ownerId && row.session.id === row.ownerId && row.owner.ctx === row.context, 'unavailable', 410);
    try { row.context.fiber.assertActive(); } catch { throw error('unavailable', 410); }
  };
  const settle = (row, failure, value) => {
    const pending = row.pending;
    if (!pending) return;
    row.pending = null;
    clearTimeout(pending.timer);
    pending.signal.removeEventListener('abort', pending.abort);
    if (failure) pending.reject(failure); else pending.resolve(value);
  };
  const remove = (row, reason = 'unavailable') => {
    if (rows.get(row.id) !== row) return;
    rows.delete(row.id);
    if (byAgent.get(row.owner) === row) byAgent.delete(row.owner);
    if (row.secretHash) secrets.delete(row.secretHash);
    if (row.ticketHash) tickets.delete(row.ticketHash);
    row.signal.removeEventListener('abort', row.abort);
    settle(row, error(reason, 410));
    try { row.dispose?.(); } catch {}
  };
  const prune = () => {
    for (const row of rows.values()) {
      try { active(row); } catch { remove(row); continue; }
      if (row.signal.aborted) { remove(row, 'cancelled'); continue; }
      if (now() >= row.expiresAt || row.pairedAt !== undefined && now() - row.pairedAt >= sessionTtlMs) remove(row, 'expired');
    }
  };
  const checkExec = exec => {
    requireValue(!disposed && typeof exec?.agent?.id === 'string' && exec.agent.id.length > 0
      && exec.agent.session?.id === exec.agent.id && typeof exec.agent.ctx?.effect === 'function'
      && typeof exec.agent.ctx?.fiber?.assertActive === 'function' && typeof exec.signal?.addEventListener === 'function'
      && typeof exec.signal?.throwIfAborted === 'function', 'unavailable', 410);
    if (exec.signal.aborted) throw error('cancelled', 410);
    try { exec.agent.ctx.fiber.assertActive(); } catch { throw error('unavailable', 410); }
    prune();
  };
  const summary = row => ({ status: row.ticketHash ? 'connected' : 'pairing-required', requestId: row.id,
    target: row.target, ...(row.sessionId ? { sessionId: row.sessionId } : {}) });
  const limit = rate => {
    const time = now();
    if (time - rate.at >= 60000) { rate.at = time; rate.count = 0; }
    requireValue(++rate.count <= requestsPerMinute, 'rate-limited', 429);
  };
  const originAllowed = (row, origin) => row.target === 'electron' ? origin === undefined : EXTENSION_ORIGIN.test(origin ?? '');
  const authenticated = (ticket, origin) => {
    requireValue(typeof ticket === 'string' && TOKEN.test(ticket), 'unauthorized', 401);
    const row = tickets.get(hash(ticket));
    requireValue(row && originAllowed(row, origin) && row.origin === origin, 'unauthorized', 401);
    active(row);
    limit(row.rate);
    row.expiresAt = Math.min(now() + idleTtlMs, row.pairedAt + sessionTtlMs);
    return row;
  };
  const respond = (response, status, value, origin) => {
    if (response.destroyed || response.writableEnded) return;
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', Vary: 'Origin',
      ...(origin && EXTENSION_ORIGIN.test(origin) ? { 'Access-Control-Allow-Origin': origin } : {}) });
    response.end(JSON.stringify(value));
  };
  const bodyOf = request => new Promise((resolveBody, rejectBody) => {
    let chunks = [];
    let size = 0;
    let finished = false;
    const timer = setTimeout(() => finish(error('invalid-request', 408)), requestTimeoutMs);
    timer.unref?.();
    const finish = (failure, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      chunks = [];
      if (failure) rejectBody(failure); else resolveBody(value);
    };
    request.on('error', () => finish(error('invalid-request')));
    request.on('aborted', () => finish(error('invalid-request')));
    request.on('data', chunk => {
      if (finished) return;
      size += chunk.length;
      if (size > maxBodyBytes) { finish(error('invalid-request', 413)); return; }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (finished) return;
      try {
        requireValue(size === Number(request.headers['content-length']));
        const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
        const parsed = JSON.parse(text);
        requireValue(object(parsed)); safeJson(parsed);
        finish(null, parsed);
      } catch { finish(error('invalid-request')); }
    });
  });
  const handleRequest = async (request, response) => {
    const origin = request.headers.origin;
    try {
      requireValue(!disposed, 'unavailable', 410);
      const sensitiveHeaders = new Set(['host', 'origin', 'content-type', 'content-length', 'access-control-request-method', 'access-control-request-headers']);
      const seen = new Set();
      for (let index = 0; index < request.rawHeaders.length; index += 2) {
        const name = request.rawHeaders[index].toLowerCase();
        requireValue(!sensitiveHeaders.has(name) || !seen.has(name));
        seen.add(name);
      }
      requireValue(request.socket.remoteAddress === '127.0.0.1' && request.headers.host === `127.0.0.1:${port}`, 'unauthorized', 403);
      requireValue(origin === undefined || typeof origin === 'string' && EXTENSION_ORIGIN.test(origin), 'unauthorized', 403);
      requireValue(ROUTES.has(request.url), 'invalid-request', 404);
      limit(globalRate);
      if (request.method === 'OPTIONS') {
        requireValue(origin && EXTENSION_ORIGIN.test(origin) && request.headers['access-control-request-method'] === 'POST'
          && (request.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean).every(value => value === 'content-type'), 'unauthorized', 403);
        requireValue(request.headers['content-length'] === undefined || request.headers['content-length'] === '0');
        response.writeHead(204, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '0', 'Cache-Control': 'no-store', Vary: 'Origin' });
        response.end(); return;
      }
      requireValue(request.method === 'POST', 'invalid-request', 405);
      requireValue(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] ?? '')
        && request.headers['content-encoding'] === undefined && request.headers['transfer-encoding'] === undefined);
      requireValue(/^[1-9]\d{0,6}$/.test(request.headers['content-length'] ?? '') && Number(request.headers['content-length']) <= maxBodyBytes, 'invalid-request', 413);
      const body = await bodyOf(request);
      prune();
      requireValue(!disposed, 'unavailable', 410);
      if (request.url === '/pair') {
        fields(body, ['secret', 'target']);
        requireValue(typeof body.secret === 'string' && TOKEN.test(body.secret) && TARGETS.has(body.target), 'unauthorized', 401);
        const row = secrets.get(hash(body.secret));
        requireValue(row && row.target === body.target && originAllowed(row, origin) && !row.ticketHash, 'unauthorized', 401);
        active(row);
        secrets.delete(row.secretHash); row.redeemedSecretHash = row.secretHash; row.secretHash = undefined;
        const ticket = token();
        row.ticketHash = hash(ticket); row.origin = origin; row.sessionId = randomUUID();
        row.pairedAt = now(); row.expiresAt = Math.min(now() + idleTtlMs, row.pairedAt + sessionTtlMs);
        tickets.set(row.ticketHash, row);
        respond(response, 200, { ticket, sessionId: row.sessionId }, origin); return;
      }
      const row = authenticated(body.ticket, origin);
      if (request.url === '/next') {
        fields(body, ['ticket']);
        const pending = row.pending;
        if (!pending || pending.delivered) { respond(response, 200, { command: null }, origin); return; }
        if (pending.signal.aborted) { remove(row, 'cancelled'); throw error('cancelled', 410); }
        pending.delivered = true;
        respond(response, 200, { command: { id: pending.id, op: pending.operation, args: pending.args } }, origin); return;
      }
      if (request.url === '/disconnect') {
        fields(body, ['ticket']); remove(row);
        respond(response, 200, { ok: true }, origin); return;
      }
      fields(body, ['ticket', 'id', 'ok', 'value']);
      const pending = row.pending;
      requireValue(pending && pending.delivered && body.id === pending.id && typeof body.ok === 'boolean', 'invalid-request', 409);
      if (pending.signal.aborted) { remove(row, 'cancelled'); throw error('cancelled', 410); }
      if (!body.ok) {
        settle(row, error('client-error'));
        respond(response, 200, { ok: true }, origin); return;
      }
      let value;
      try {
        const encoded = JSON.stringify(body.value);
        requireValue(!encoded.includes(body.ticket) && !/AP1:\d{1,5}:[A-Za-z0-9_-]{43}/u.test(encoded));
        requireValue(!(encoded.match(/[A-Za-z0-9_-]{43}/gu) ?? []).some(candidate => hash(candidate) === row.redeemedSecretHash));
        value = output(pending.operation, body.value, row.sessionId);
      } catch {
        settle(row, error('invalid-result'));
        throw error('invalid-request');
      }
      settle(row, null, value);
      respond(response, 200, { ok: true }, origin);
    } catch (failure) {
      respond(response, failure?.status ?? 400, { error: failure?.reason ?? 'invalid-request' }, origin);
      if (!request.complete) response.once('finish', () => request.destroy());
    }
  };
  const ensureListening = () => {
    requireValue(!disposed, 'unavailable', 410);
    if (listening) return listening;
    listening = new Promise((resolveListening, rejectListening) => {
      server = createServer({ maxHeaderSize: 4096 }, (request, response) => { void handleRequest(request, response); });
      server.maxConnections = 32;
      server.maxRequestsPerSocket = 128;
      server.headersTimeout = requestTimeoutMs;
      server.requestTimeout = requestTimeoutMs;
      server.keepAliveTimeout = 1000;
      server.setTimeout(requestTimeoutMs + 1000, socket => socket.destroy());
      server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
      server.on('clientError', (_failure, socket) => socket.destroy());
      server.once('error', () => rejectListening(error('unavailable', 503)));
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (disposed || !address || typeof address === 'string') { rejectListening(error('unavailable', 410)); return; }
        port = address.port; server.unref(); resolveListening();
      });
    });
    return listening;
  };
  const sweep = setInterval(prune, 1000); sweep.unref?.();
  const revokeAll = () => { for (const row of [...rows.values()]) remove(row); };

  return {
    begin(exec, target, requestedUrl) {
      checkExec(exec); requireValue(TARGETS.has(target));
      const destination = requestedUrl === undefined ? undefined : url(requestedUrl);
      const existing = byAgent.get(exec.agent);
      if (existing && existing.target === target && (existing.ticketHash || destination === undefined || destination === existing.destination)) {
        active(existing); return summary(existing);
      }
      if (existing) remove(existing);
      requireValue(rows.size < maxTasks, 'busy', 429);
      const row = { id: randomBytes(16).toString('hex'), owner: exec.agent, ownerId: exec.agent.id, session: exec.agent.session, context: exec.agent.ctx,
        signal: exec.signal, target, destination, expiresAt: now() + pairingTtlMs, pending: null, rate: { at: now(), count: 0 } };
      row.abort = () => remove(row, 'cancelled');
      rows.set(row.id, row); byAgent.set(row.owner, row);
      row.signal.addEventListener('abort', row.abort, { once: true });
      try { row.dispose = row.context.effect(() => () => remove(row)); }
      catch { remove(row); throw error('unavailable'); }
      if (row.signal.aborted) { remove(row, 'cancelled'); throw error('cancelled'); }
      active(row);
      return summary(row);
    },
    async issue(id, target) {
      prune();
      const row = rows.get(id);
      requireValue(row && row.target === target && !row.ticketHash, 'unavailable', 410);
      active(row); requireValue(!row.issuing, 'busy', 409); row.issuing = true;
      try {
        await ensureListening(); prune(); active(row);
        requireValue(!row.ticketHash, 'unavailable', 410);
        if (row.secretHash) secrets.delete(row.secretHash);
        const secret = token(); row.secretHash = hash(secret); row.expiresAt = now() + pairingTtlMs;
        secrets.set(row.secretHash, row);
        return { code: `AP1:${port}:${secret}`, ...(row.destination ? { url: row.destination } : {}) };
      } finally { row.issuing = false; }
    },
    act(exec, target, operation, args = {}) {
      checkExec(exec); requireValue(TARGETS.has(target));
      const argumentSnapshot = commandArgs(operation, args);
      const row = byAgent.get(exec.agent);
      requireValue(row && row.target === target && row.ticketHash, 'unavailable', 410);
      active(row); requireValue(!row.pending, 'busy', 409);
      return new Promise((resolveCommand, rejectCommand) => {
        const pending = { id: randomUUID(), operation, args: argumentSnapshot, signal: exec.signal,
          resolve: resolveCommand, reject: rejectCommand, delivered: false };
        pending.abort = () => remove(row, 'cancelled');
        pending.timer = setTimeout(() => remove(row, 'timeout'), commandTimeoutMs);
        pending.timer.unref?.(); row.pending = pending;
        exec.signal.addEventListener('abort', pending.abort, { once: true });
        if (exec.signal.aborted) pending.abort();
      });
    },
    state(exec, target) {
      checkExec(exec); requireValue(TARGETS.has(target));
      const row = byAgent.get(exec.agent);
      return row && row.target === target ? summary(row) : { status: 'unpaired', target };
    },
    disconnect(id, target) {
      prune();
      const row = rows.get(id);
      requireValue(row && row.target === target, 'unavailable', 410);
      remove(row);
      return { disconnected: true };
    },
    revokeAll,
    async dispose() {
      if (disposed) return;
      disposed = true; clearInterval(sweep); revokeAll();
      await listening?.catch(() => {});
      for (const socket of sockets) socket.destroy();
      if (server?.listening) await new Promise(resolveClosed => server.close(resolveClosed));
      server = undefined;
    },
  };
}
