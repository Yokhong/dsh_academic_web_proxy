import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createNativeHub } from '../src/native-hub.js';
import { createPairClient } from '../browser-kit/client.js';

const ORIGIN = `chrome-extension://${'a'.repeat(32)}`;
const OTHER_ORIGIN = `chrome-extension://${'b'.repeat(32)}`;
const ARTICLE = 'https://dl.acm.org/doi/10.1145/1234567';
const ready = () => ({ kind: 'ready', url: ARTICLE, readyState: 'complete', title: 'A synthetic academic paper' });

function task(id = 'synthetic-task') {
  const controller = new AbortController();
  const effects = new Set();
  let live = true;
  const session = { id };
  const agent = { id, session, ctx: {
    fiber: { assertActive() { if (!live) throw new Error('inactive fixture'); } },
    effect(callback) { const cleanup = callback(); effects.add(cleanup); return () => effects.delete(cleanup); },
  } };
  return { exec: { agent, signal: controller.signal }, controller,
    dispose() { live = false; for (const cleanup of [...effects]) cleanup(); },
    deactivate() { live = false; },
  };
}

function http(port, path, body, options = {}) {
  const text = options.text ?? (body === undefined ? '' : JSON.stringify(body));
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  const headers = { ...(origin === null ? {} : { Origin: origin }),
    ...(text ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } : {}), ...options.headers };
  return new Promise((resolveRequest, rejectRequest) => {
    const outgoing = request({ hostname: '127.0.0.1', port, path, method: options.method ?? 'POST', headers, agent: false }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const responseText = Buffer.concat(chunks).toString('utf8');
        let value;
        try { value = responseText ? JSON.parse(responseText) : null; } catch { rejectRequest(new Error('Non-JSON fixture response')); return; }
        resolveRequest({ status: response.statusCode, headers: response.headers, value, text: responseText });
      });
    });
    outgoing.on('error', rejectRequest);
    outgoing.setTimeout(2000, () => outgoing.destroy(new Error('fixture request timed out')));
    outgoing.end(text);
  });
}

async function fixture(context, options = {}, target = 'chrome-existing') {
  const owner = task();
  const hub = createNativeHub(options);
  context.after(() => hub.dispose());
  const begun = hub.begin(owner.exec, target);
  const issued = await hub.issue(begun.requestId, target);
  assert.match(issued.code, /^AP1:[1-9]\d{0,4}:[A-Za-z0-9_-]{43}$/);
  const [, portText, secret] = issued.code.split(':');
  const port = Number(portText);
  const origin = target === 'electron' ? null : ORIGIN;
  const send = (path, body, overrides = {}) => http(port, path, body, { origin, ...overrides });
  const pair = () => send('/pair', { secret, target });
  return { hub, owner, target, begun, issued, port, secret, origin, send, pair };
}

async function connected(context, options, target) {
  const environment = await fixture(context, options, target);
  const paired = await environment.pair();
  assert.equal(paired.status, 200);
  assert.match(paired.value.ticket, /^[A-Za-z0-9_-]{43}$/);
  return { ...environment, ticket: paired.value.ticket, sessionId: paired.value.sessionId };
}

async function exchange(environment, operation, args, value) {
  const promise = environment.hub.act(environment.owner.exec, environment.target, operation, args);
  const observed = await environment.send('/next', { ticket: environment.ticket });
  assert.equal(observed.status, 200);
  const command = observed.value.command;
  assert.equal(command.op, operation);
  const completed = await environment.send('/result', { ticket: environment.ticket, id: command.id, ok: true, value });
  assert.equal(completed.status, 200);
  return { value: await promise, command, completed };
}

test('human-only issue generates a one-use loopback code and task-scoped non-secret state', async context => {
  const environment = await fixture(context);
  assert.equal(environment.begun.status, 'pairing-required');
  assert.match(environment.begun.requestId, /^[a-f0-9]{32}$/);
  assert.deepEqual(Object.keys(environment.issued), ['code']);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).requestId, environment.begun.requestId);
  const outsider = task('another-task');
  assert.deepEqual(environment.hub.state(outsider.exec, environment.target), { status: 'unpaired', target: environment.target });
  const paired = await environment.pair();
  assert.equal(paired.status, 200);
  assert.match(paired.value.sessionId, /^[a-f0-9-]{36}$/);
  assert.notEqual(paired.value.sessionId, paired.value.ticket);
  assert.notEqual(paired.value.sessionId, environment.owner.exec.agent.id);
  const state = environment.hub.state(environment.owner.exec, environment.target);
  assert.equal(state.status, 'connected');
  assert.equal(state.sessionId, paired.value.sessionId);
  const encoded = JSON.stringify(state);
  assert.equal(encoded.includes(environment.secret), false);
  assert.equal(encoded.includes(paired.value.ticket), false);
  assert.equal(encoded.includes('AP1:'), false);
  assert.equal((await environment.pair()).status, 401);
  await assert.rejects(environment.hub.issue(environment.begun.requestId, environment.target), /authorization|unavailable/);
});

test('all three supported targets bind their exact client Origin convention', async context => {
  for (const target of ['edge-existing', 'chrome-existing', 'electron']) {
    const environment = await fixture(context, {}, target);
    const wrongOrigin = target === 'electron' ? ORIGIN : null;
    assert.equal((await environment.send('/pair', { secret: environment.secret, target }, { origin: wrongOrigin })).status, 401);
    const paired = await environment.pair();
    assert.equal(paired.status, 200);
    assert.equal((await environment.send('/next', { ticket: paired.value.ticket }, { origin: wrongOrigin })).status, 401);
    if (target !== 'electron') assert.equal((await environment.send('/next', { ticket: paired.value.ticket }, { origin: OTHER_ORIGIN })).status, 401);
    assert.equal((await environment.send('/next', { ticket: paired.value.ticket })).status, 200);
  }
});

test('expired, replaced, or wrong-target codes never authorize clients', async context => {
  let time = 1000;
  const environment = await fixture(context, { now: () => time, pairingTtlMs: 50 });
  assert.equal((await environment.send('/pair', { secret: environment.secret, target: 'edge-existing' })).status, 401);
  const replacement = await environment.hub.issue(environment.begun.requestId, environment.target);
  assert.equal((await environment.pair()).status, 401);
  time += 51;
  assert.equal((await environment.send('/pair', { secret: replacement.code.split(':')[2], target: environment.target })).status, 401);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).status, 'unpaired');
});

test('single pending commands are delivered once and results cannot be replayed', async context => {
  const environment = await connected(context);
  const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  assert.throws(() => environment.hub.act(environment.owner.exec, environment.target, 'href', {}), /already pending/);
  const next = await environment.send('/next', { ticket: environment.ticket });
  assert.match(next.value.command.id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(next.value.command.args, {});
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).value.command, null);
  const body = { ticket: environment.ticket, id: next.value.command.id, ok: true, value: ready() };
  assert.equal((await environment.send('/result', { ...body, id: 'wrong-id' })).status, 409);
  assert.equal((await environment.send('/result', body)).status, 200);
  assert.deepEqual(await promise, ready());
  assert.equal((await environment.send('/result', body)).status, 409);
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).value.command, null);
});

test('a client cannot finish a command that was never delivered', async context => {
  const environment = await connected(context);
  const pending = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  const rejected = assert.rejects(pending, /unavailable/);
  assert.equal((await environment.send('/result', { ticket: environment.ticket, id: 'undelivered', ok: true, value: ready() })).status, 409);
  environment.hub.revokeAll();
  await rejected;
});

test('bounded operations preserve only documented fields and override client identity', async context => {
  const environment = await connected(context);
  const scenarios = [
    ['open', { url: ARTICLE }, { url: ARTICLE }, { url: ARTICLE }],
    ['open', { url: ARTICLE }, { url: ARTICLE, manual: true, reason: 'reauthorization-required' }, { url: ARTICLE, manual: true }],
    ['inspect', {}, { ...ready(), cookies: 'discard-me' }, ready()],
    ['href', {}, ARTICLE, ARTICLE],
    ['identity', {}, { sessionId: 'client-forged-session', tabId: 'sole-tab', url: ARTICLE }, { sessionId: environment.sessionId, tabId: 'sole-tab', url: ARTICLE }],
    ['metadata', { hostname: 'dl.acm.org' }, { articleEvidence: true, pageUrl: ARTICLE, title: 'Synthetic matched title', author: 'Test Author', year: '2026', doi: '10.1145/1234567', pdfUrl: 'https://not-used.example/file.pdf' }, { articleEvidence: true, pageUrl: ARTICLE, title: 'Synthetic matched title', author: 'Test Author', year: '2026', doi: '10.1145/1234567' }],
    ['click', { selector: '#article-pdf', url: ARTICLE }, { clicked: true, url: ARTICLE, bytes: 'not-a-save' }, { clicked: true, url: ARTICLE }],
  ];
  for (const [operation, args, supplied, expected] of scenarios) {
    const result = await exchange(environment, operation, args, supplied);
    assert.deepEqual(result.value, expected);
    assert.deepEqual(result.command.args, args);
  }
  const controls = { url: ARTICLE, candidates: [{ selector: '#article-pdf', label: 'Article PDF', automatic: true,
    primaryArticlePdf: true, primaryArticleDocument: true, score: 9, frame: null, href: 'https://discard.example/' }],
  framesPresent: true, truncated: false, ambiguous: false, automaticSelector: '#article-pdf' };
  const result = await exchange(environment, 'controls', {}, controls);
  assert.equal(result.value.candidates[0].href, undefined);
  assert.equal(result.value.candidates[0].primaryArticleDocument, true);
  assert.equal(result.value.framesPresent, true);
  assert.equal(result.value.automaticSelector, '#article-pdf');
});

test('blocked results remain blocked rather than becoming successful content or clicks', async context => {
  const environment = await connected(context);
  for (const operation of ['open', 'inspect', 'metadata', 'controls', 'click', 'identity', 'href']) {
    const args = operation === 'open' ? { url: ARTICLE } : operation === 'click' ? { selector: '#pdf', url: ARTICLE }
      : operation === 'metadata' ? { hostname: 'dl.acm.org' } : {};
    const value = { challenge: { blocked: true, kind: 'challenge', answer: 'never-used' }, url: ARTICLE, clicked: true };
    const result = await exchange(environment, operation, args, value);
    assert.deepEqual(result.value, { ...(operation === 'click' ? { clicked: false } : {}), challenge: { blocked: true, kind: 'challenge' }, url: ARTICLE });
  }
});

test('unsupported operations, arbitrary scripts, unsafe URLs and malformed selectors never queue', async context => {
  const environment = await connected(context);
  const attempts = [
    ['execute', { script: 'document.cookie' }], ['download', { url: ARTICLE }], ['inspect', { script: '1' }],
    ['open', { url: 'http://127.0.0.1/private' }], ['open', { url: 'file:///C:/fake.pdf' }], ['open', { url: 'https://user:pass@example.com/' }],
    ['open', { url: 'https://example.com:444/' }], ['open', { url: 'https://localhost/' }], ['open', { url: 'https://example.com/\n' }],
    ['metadata', { hostname: 'example.com/path' }], ['metadata', { hostname: '127.0.0.1' }],
    ['click', { selector: '', url: ARTICLE }], ['click', { selector: '#pdf\0', url: ARTICLE }],
  ];
  for (const [operation, args] of attempts) assert.throws(() => environment.hub.act(environment.owner.exec, environment.target, operation, args), /Invalid/, JSON.stringify([operation, args]));
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).value.command, null);
});

test('task objects, sessions, signals and active contexts cannot be substituted', async context => {
  const environment = await connected(context);
  const imposter = task(environment.owner.exec.agent.id);
  assert.throws(() => environment.hub.act(imposter.exec, environment.target, 'inspect', {}), /unavailable/);
  assert.equal(environment.hub.state(imposter.exec, environment.target).status, 'unpaired');
  assert.throws(() => environment.hub.begin({ ...environment.owner.exec, signal: undefined }, environment.target), /unavailable/);
  environment.owner.exec.agent.session = { id: environment.owner.exec.agent.id };
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).status, 401);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).status, 'unpaired');
});

test('separate tasks and client tickets cannot receive or finish each other commands', async context => {
  const environment = await connected(context);
  const second = task('second-task');
  const begun = environment.hub.begin(second.exec, environment.target);
  const code = await environment.hub.issue(begun.requestId, environment.target);
  const paired = await environment.send('/pair', { secret: code.code.split(':')[2], target: environment.target });
  const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  assert.equal((await environment.send('/next', { ticket: paired.value.ticket })).value.command, null);
  const observed = await environment.send('/next', { ticket: environment.ticket });
  const body = { id: observed.value.command.id, ok: true, value: ready() };
  assert.equal((await environment.send('/result', { ...body, ticket: paired.value.ticket })).status, 409);
  assert.equal((await environment.send('/result', { ...body, ticket: environment.ticket })).status, 200);
  assert.deepEqual(await promise, ready());
  assert.notEqual(environment.sessionId, paired.value.sessionId);
});

test('operation cancellation revokes the client and never retries the delivered action', async context => {
  const environment = await connected(context);
  const operationController = new AbortController();
  const promise = environment.hub.act({ ...environment.owner.exec, signal: operationController.signal }, environment.target, 'click', { selector: '#pdf', url: ARTICLE });
  const rejected = assert.rejects(promise, /cancelled/);
  const observed = await environment.send('/next', { ticket: environment.ticket });
  assert.equal(observed.value.command.op, 'click');
  operationController.abort();
  await rejected;
  assert.equal((await environment.send('/result', { ticket: environment.ticket, id: observed.value.command.id, ok: true, value: { clicked: true } })).status, 401);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).status, 'unpaired');
});

test('initial signal abortion and context disposal revoke pairing and settle pending work', async context => {
  for (const action of ['abort', 'dispose', 'deactivate']) {
    const environment = await connected(context);
    const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
    const rejected = assert.rejects(promise, /cancelled|unavailable/);
    if (action === 'abort') environment.owner.controller.abort();
    if (action === 'dispose') environment.owner.dispose();
    if (action === 'deactivate') { environment.owner.deactivate(); await environment.send('/next', { ticket: environment.ticket }); }
    await rejected;
    assert.equal((await environment.send('/next', { ticket: environment.ticket })).status, 401);
  }
});

test('command timeout revokes the entire pair rather than replaying a possibly executed command', async context => {
  const environment = await connected(context, { commandTimeoutMs: 25 });
  const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  await Promise.all([assert.rejects(promise, /timed out; it will not be retried/), delay(40)]);
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).status, 401);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).status, 'unpaired');
});

test('client failures use a fixed error and never expose supplied credentials or raw errors', async context => {
  const environment = await connected(context);
  const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  const rejected = assert.rejects(promise, failure => failure.code === 'NATIVE_HUB_CLIENT_ERROR' && !failure.message.includes('synthetic-secret'));
  const observed = await environment.send('/next', { ticket: environment.ticket });
  const reply = await environment.send('/result', { ticket: environment.ticket, id: observed.value.command.id, ok: false,
    value: `synthetic-secret ${environment.secret} ${environment.ticket}` });
  assert.equal(reply.status, 200);
  await rejected;
  assert.equal(reply.text.includes('synthetic-secret'), false);
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).value.command, null);
});

test('invalid success results and reflected authorization tokens are not exposed to tools', async context => {
  for (const makeValue of [() => ({ kind: 'not-ready', url: ARTICLE }), environment => ({ ...ready(), title: environment.ticket }),
    environment => ({ ...ready(), title: environment.issued.code }), environment => ({ ...ready(), title: environment.secret }),
    () => ({ ...ready(), url: 'file:///C:/private.pdf' })]) {
    const environment = await connected(context);
    const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
    const rejected = assert.rejects(promise, failure => failure.code === 'NATIVE_HUB_INVALID_RESULT');
    const next = await environment.send('/next', { ticket: environment.ticket });
    const response = await environment.send('/result', { ticket: environment.ticket, id: next.value.command.id, ok: true, value: makeValue(environment) });
    assert.equal(response.status, 400);
    await rejected;
    assert.equal(response.text.includes(environment.ticket), false);
  }
});

test('disconnect, revokeAll, target switch and dispose invalidate prior tickets', async context => {
  const environment = await connected(context);
  assert.throws(() => environment.hub.disconnect(environment.begun.requestId, 'electron'), /unavailable/);
  assert.equal(environment.hub.disconnect(environment.begun.requestId, environment.target).disconnected, true);
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).status, 401);
  const again = environment.hub.begin(environment.owner.exec, environment.target);
  assert.notEqual(again.requestId, environment.begun.requestId);
  const issued = await environment.hub.issue(again.requestId, environment.target);
  const paired = await environment.send('/pair', { secret: issued.code.split(':')[2], target: environment.target });
  assert.notEqual(paired.value.sessionId, environment.sessionId);
  const switched = environment.hub.begin(environment.owner.exec, 'electron');
  assert.equal(switched.status, 'pairing-required');
  assert.equal((await environment.send('/next', { ticket: paired.value.ticket })).status, 401);
  environment.hub.revokeAll();
  assert.equal(environment.hub.state(environment.owner.exec, 'electron').status, 'unpaired');
  await environment.hub.dispose();
  assert.throws(() => environment.hub.begin(environment.owner.exec, 'electron'), /unavailable/);
});

test('client disconnect settles pending work and remains task-local', async context => {
  const environment = await connected(context);
  const promise = environment.hub.act(environment.owner.exec, environment.target, 'inspect', {});
  const rejected = assert.rejects(promise, /unavailable/);
  assert.equal((await environment.send('/disconnect', { ticket: environment.ticket })).status, 200);
  await rejected;
  assert.equal((await environment.send('/disconnect', { ticket: environment.ticket })).status, 401);
});

test('idle and absolute expiration remain enforced even while clients poll', async context => {
  let time = 0;
  const idle = await connected(context, { now: () => time, idleTtlMs: 50, sessionTtlMs: 100 });
  time = 51;
  assert.equal((await idle.send('/next', { ticket: idle.ticket })).status, 401);
  time = 0;
  const absolute = await connected(context, { now: () => time, idleTtlMs: 50, sessionTtlMs: 100 });
  for (time = 20; time < 100; time += 20) assert.equal((await absolute.send('/next', { ticket: absolute.ticket })).status, 200);
  time = 100;
  assert.equal((await absolute.send('/next', { ticket: absolute.ticket })).status, 401);
});

test('invalid HTTP origin, host, method, content type, routes and JSON are refused without CORS leakage', async context => {
  const environment = await fixture(context);
  const body = { secret: environment.secret, target: environment.target };
  const cases = [
    { origin: 'https://untrusted.example', expected: 403 }, { origin: 'null', expected: 403 },
    { origin: 'chrome-extension://short', expected: 403 }, { origin: `${ORIGIN}/`, expected: 403 },
    { headers: { Host: `localhost:${environment.port}` }, expected: 403 },
    { headers: { Host: '127.0.0.1:1' }, expected: 403 }, { method: 'GET', expected: 405 },
    { headers: { 'Content-Type': 'text/plain' }, expected: 400 }, { headers: { 'Content-Encoding': 'gzip' }, expected: 400 },
    { text: '{broken-json', expected: 400 }, { text: '[]', expected: 400 },
    { text: '{"secret":"nul\u0000value","target":"chrome-existing"}', expected: 400 },
    { text: '{"secret":"x","target":"chrome-existing","__proto__":{}}', expected: 400 },
  ];
  for (const item of cases) {
    const response = await environment.send('/pair', body, item);
    assert.equal(response.status, item.expected);
    if (item.origin && !/^chrome-extension:\/\/[a-p]{32}$/.test(item.origin)) assert.equal(response.headers['access-control-allow-origin'], undefined);
    assert.equal(response.text.includes(environment.secret), false);
  }
  assert.equal((await environment.send('/pair?other=1', body)).status, 404);
  assert.equal((await environment.send('/other', body)).status, 404);
  assert.equal((await environment.pair()).status, 200);
});

test('extension preflight is narrowly allowed and website preflight is refused', async context => {
  const environment = await fixture(context);
  const headers = { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' };
  const valid = await environment.send('/pair', undefined, { method: 'OPTIONS', headers });
  assert.equal(valid.status, 204);
  assert.equal(valid.headers['access-control-allow-origin'], ORIGIN);
  assert.equal(valid.headers['access-control-allow-methods'], 'POST');
  assert.equal(valid.headers['access-control-allow-credentials'], undefined);
  assert.equal((await environment.send('/pair', undefined, { method: 'OPTIONS', headers, origin: 'https://hostile.example' })).status, 403);
  assert.equal((await environment.send('/pair', undefined, { method: 'OPTIONS', headers: { ...headers, 'Access-Control-Request-Headers': 'authorization' } })).status, 403);
  assert.equal((await environment.send('/pair', undefined, { method: 'OPTIONS', headers, origin: null })).status, 403);
});

test('body size, nesting, risky object keys and header duplication are bounded', async context => {
  const environment = await fixture(context, { maxBodyBytes: 256 });
  assert.equal((await environment.send('/pair', { secret: 'x'.repeat(300), target: environment.target })).status, 413);
  let deep = { value: 'nested' };
  for (let depth = 0; depth < 13; depth++) deep = { child: deep };
  assert.equal((await environment.send('/pair', deep)).status, 400);
  const raw = `POST /pair HTTP/1.1\r\nHost: 127.0.0.1:${environment.port}\r\nOrigin: ${ORIGIN}\r\nOrigin: ${ORIGIN}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`;
  const response = await new Promise((resolveResponse, rejectResponse) => {
    const socket = connect(environment.port, '127.0.0.1', () => socket.end(raw));
    const chunks = [];
    socket.on('data', data => chunks.push(data));
    socket.on('end', () => resolveResponse(Buffer.concat(chunks).toString('utf8')));
    socket.on('error', rejectResponse);
    socket.setTimeout(2000, () => socket.destroy(new Error('duplicate-header fixture timeout')));
  });
  assert.match(response, /HTTP\/1\.1 400/);
});

test('task and HTTP rate caps are bounded and fail without broadening authorization', async context => {
  const environment = await fixture(context, { maxTasks: 1, requestsPerMinute: 2 });
  assert.throws(() => environment.hub.begin(task('extra-task').exec, 'electron'), /pending/);
  const paired = await environment.pair();
  assert.equal(paired.status, 200);
  assert.equal((await environment.send('/next', { ticket: paired.value.ticket })).status, 200);
  assert.equal((await environment.send('/next', { ticket: paired.value.ticket })).status, 429);
  for (const options of [{ maxTasks: 1000 }, { pairingTtlMs: 120001 }, { commandTimeoutMs: 30001 }, { maxBodyBytes: 300000 }, { idleTtlMs: 0 }]) {
    assert.throws(() => createNativeHub(options), /Invalid/);
  }
});

test('dispose during human issue never produces usable authorization', async context => {
  const owner = task();
  const hub = createNativeHub();
  context.after(() => hub.dispose());
  const begun = hub.begin(owner.exec, 'electron');
  const issuance = hub.issue(begun.requestId, 'electron');
  const rejected = assert.rejects(issuance, /unavailable/);
  await hub.dispose();
  await rejected;
});

test('mutating both owner and session identifiers does not move an existing grant to another task', async context => {
  const environment = await connected(context);
  environment.owner.exec.agent.id = 'changed-task';
  environment.owner.exec.agent.session.id = 'changed-task';
  assert.equal((await environment.send('/next', { ticket: environment.ticket })).status, 401);
  assert.equal(environment.hub.state(environment.owner.exec, environment.target).status, 'unpaired');
});

test('slow partial JSON bodies time out and cannot redeem a pending secret later', async context => {
  const environment = await fixture(context, { requestTimeoutMs: 25 });
  const raw = `POST /pair HTTP/1.1\r\nHost: 127.0.0.1:${environment.port}\r\nOrigin: ${ORIGIN}\r\nContent-Type: application/json\r\nContent-Length: 100\r\nConnection: close\r\n\r\n{`;
  const response = await new Promise((resolveResponse, rejectResponse) => {
    const socket = connect(environment.port, '127.0.0.1', () => socket.write(raw));
    const chunks = [];
    socket.on('data', data => chunks.push(data));
    socket.on('end', () => resolveResponse(Buffer.concat(chunks).toString('utf8')));
    socket.on('error', rejectResponse);
    socket.setTimeout(2000, () => socket.destroy(new Error('partial-body fixture timeout')));
  });
  assert.match(response, /HTTP\/1\.1 408/);
  assert.equal((await environment.pair()).status, 200);
});

test('current first-party fetch client completes a real loopback exchange with a fake page only', async context => {
  const environment = await fixture(context, {}, 'electron');
  const calls = [];
  const client = createPairClient({ intervalMs: 100, requestTimeoutMs: 1000,
    execute: async (operation, args) => { calls.push({ operation, args }); return ready(); } });
  context.after(() => client.disconnect());
  assert.equal((await client.connect(environment.issued.code, 'electron')).status, 'connected');
  const value = await environment.hub.act(environment.owner.exec, 'electron', 'inspect', {});
  assert.deepEqual(value, ready());
  assert.deepEqual(calls, [{ operation: 'inspect', args: {} }]);
  await client.disconnect();
  assert.equal(environment.hub.state(environment.owner.exec, 'electron').status, 'unpaired');
  await assert.rejects(client.connect(environment.issued.code, 'electron'), /connection-refused/);
});

test('only human issue exposes the requested page and changing an unpaired page revokes the old request', async context => {
  const environment = await fixture(context);
  const begun = environment.hub.begin(environment.owner.exec, environment.target, ARTICLE);
  assert.notEqual(begun.requestId, environment.begun.requestId);
  assert.equal(environment.hub.begin(environment.owner.exec, environment.target, ARTICLE).requestId, begun.requestId);
  assert.equal(environment.hub.begin(environment.owner.exec, environment.target).requestId, begun.requestId);
  assert.equal(JSON.stringify(begun).includes(ARTICLE), false);
  assert.equal(JSON.stringify(environment.hub.state(environment.owner.exec, environment.target)).includes(ARTICLE), false);
  const issued = await environment.hub.issue(begun.requestId, environment.target);
  assert.equal(issued.url, ARTICLE);
  const changedUrl = `${ARTICLE}?view=alternate`;
  const changed = environment.hub.begin(environment.owner.exec, environment.target, changedUrl);
  assert.notEqual(changed.requestId, begun.requestId);
  await assert.rejects(environment.hub.issue(begun.requestId, environment.target), /unavailable/);
  assert.equal((await environment.send('/pair', { secret: issued.code.split(':')[2], target: environment.target })).status, 401);
  const replacement = await environment.hub.issue(changed.requestId, environment.target);
  assert.equal(replacement.url, changedUrl);
  assert.equal((await environment.send('/pair', { secret: replacement.code.split(':')[2], target: environment.target })).status, 200);
  const established = environment.hub.state(environment.owner.exec, environment.target);
  assert.deepEqual(environment.hub.begin(environment.owner.exec, environment.target, ARTICLE), established);
  assert.equal(JSON.stringify(established).includes(changedUrl), false);
  assert.throws(() => environment.hub.begin(environment.owner.exec, environment.target, 'http://127.0.0.1/'), /Invalid/);
});
