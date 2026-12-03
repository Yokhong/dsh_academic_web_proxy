import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanelRequests, publicUrl, articleTarget } from '../src/native-surfaces.js';
import { createHandlers } from '../src/routes.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';

const page = 'https://journals.example.org/articles/sample';
function owner(id = 'sample-task') {
  let disposed = false;
  const session = { id };
  const cleanups = new Set();
  const abort = new AbortController();
  const agent = { id, session, ctx: { fiber: { assertActive() { if (disposed) throw Error('disposed'); } }, effect(setup) { const close = setup(); cleanups.add(close); return () => { if (cleanups.delete(close)) close(); }; } } };
  return { exec: { agent, signal: abort.signal }, abort, end() { disposed = true; for (const close of cleanups) close(); } };
}

test('official sidebar requires matching task, explicit single use and the same target', () => {
  const panels = createPanelRequests(), sample = owner();
  const result = panels.open(sample.exec, 'sidebar', page);
  assert.equal(result.opened, false); assert.equal(result.saved, false); assert.equal('url' in result, false);
  assert.match(result.requestId, /^[a-f0-9]{32}$/);
  assert.throws(() => panels.take(result.requestId, 'dsh'));
  for (const session of [undefined, 'different-task']) assert.throws(() => panels.take(result.requestId, 'sidebar', session));
  assert.deepEqual(panels.take(result.requestId, 'sidebar', 'sample-task'), { url: page, target: 'sidebar' });
  assert.throws(() => panels.take(result.requestId, 'sidebar', 'sample-task'));
  panels.dispose();
});

test('a new request, expiry, cancellation, disposal or replaced session invalidates the manual request', () => {
  for (const failure of ['new', 'ttl', 'abort', 'dispose', 'session', 'settings']) {
    let now = 0;
    const panels = createPanelRequests({ now: () => now }), sample = owner();
    const { requestId } = panels.open(sample.exec, 'dsh', page);
    if (failure === 'new') panels.open(sample.exec, 'sidebar', page);
    if (failure === 'ttl') now = 120_000;
    if (failure === 'abort') sample.abort.abort();
    if (failure === 'dispose') sample.end();
    if (failure === 'session') sample.exec.agent.session = { ...sample.exec.agent.session };
    if (failure === 'settings') panels.clear();
    assert.throws(() => panels.take(requestId, 'dsh')); panels.dispose();
  }
});

test('public academic targets exclude local services, ambiguous hosts and unsupported schemes', () => {
  for (const input of ['http://127.0.0.1/', 'file:///sample.pdf','http://lab.internal/', 'https://private.localtest.me/', 'http://[::1]/', 'https://journals.example.org:8443/']) assert.throws(() => publicUrl(input));
  const config = { ...DEFAULT_SETTINGS, customHostnames: ['journals.example.org'] };
  assert.equal(articleTarget(config, page).source, page);
  assert.throws(() => articleTarget(config, 'https://other.example.org/'));
  assert.throws(() => articleTarget(config, 'https://doi.org/non-doi'));
});

test('human settings route checks request type, origin, revision and selected surface before consumption', async () => {
  const sample = owner(), panels = createPanelRequests();
  const store = { revision: 2, get: () => ({ ...DEFAULT_SETTINGS, browserTarget: 'sidebar' }) };
  const routes = createHandlers({ store, ready: Promise.resolve(), panels, hub: {}, monitor: { status: () => ({}) } });
  const { requestId } = panels.open(sample.exec, 'sidebar', page);
  const body = { revision: 2, target: 'sidebar', sessionId: 'sample-task', requestId };
  const send = (data, headers = {}, method = 'POST') => routes['sidebar-link'](new Request('https://host.example/api/academic', { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'GET' ? {} : {body:JSON.stringify(data)}) }));
  assert.equal((await send(body, {}, 'GET')).status, 405);
  assert.equal((await send(body, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send(body, { origin: 'https://other.example' })).status, 403);
  assert.equal((await send(body, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await send({ ...body, revision: 1 })).status, 409);
  assert.equal((await send({ ...body, target: 'dsh' })).status, 409);
  assert.equal((await send({ ...body, sessionId: 'unrelated' })).status, 409);
  assert.equal((await send({ ...body, url: page })).status, 400);
  const accepted = await send(body, { origin: 'https://host.example' });
  assert.equal(accepted.status, 200); assert.equal(accepted.headers.get('cache-control'),'no-store'); assert.deepEqual(await accepted.json(), { url: page, target: 'sidebar' });
  assert.equal((await send(body)).status, 409); panels.dispose();
});
