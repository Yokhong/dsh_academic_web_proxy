import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandlers, installRoutes } from '../src/routes.js';
import { DEFAULT_HOSTNAMES } from '../src/default-hostnames.js';
import { DEFAULT_SETTINGS, validateSettings } from '../src/settings.js';

const baseUrl = 'https://host.example/api/dsh-academic-web-proxy/';
const request = (path, method = 'GET', body, headers = {}) => new Request(baseUrl + path, {
  method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
  ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
});

function fixture(ready = Promise.resolve()) {
  let settings = validateSettings(DEFAULT_SETTINGS);
  const calls = { saves: 0, configured: 0, namingConfigured: 0, status: 0 };
  const store = {
    revision: 4,
    get: () => structuredClone(settings),
    async save(value, { revision }) {
      calls.saves++;
      if (revision !== this.revision) throw Object.assign(new Error('Settings conflict.'), { statusCode: 409 });
      settings = validateSettings(value);
      this.revision++;
      return { settings: this.get(), revision: this.revision };
    },
  };
  const unexpected = () => assert.fail('Settings must not perform browser or filesystem polling');
  const monitor = {
    status() { calls.status++; return { mode: settings.enabled ? 'electron-only' : 'disabled', target: 'electron', firstParty: true, pending: [], renaming: { mode: 'disabled', enabled: false } }; },
    configure() { calls.configured++; }, tick: unexpected, present: unexpected,
  };
  const downloads = { configure() { calls.namingConfigured++; }, tick: unexpected };
  const handlers = createHandlers({ store, monitor, downloads, ready,
    browserStatus: unexpected, hub: { issue: unexpected, disconnect: unexpected }, panels: { take: unexpected } });
  return { store, calls, handlers };
}

test('registers only settings GET/POST and status GET on the authenticated host transport', () => {
  const { handlers } = fixture();
  assert.deepEqual(Object.keys(handlers).sort(), ['settings', 'status']);
  const registrations = [];
  const unexpected = () => assert.fail('Obsolete route registered');
  installRoutes({ inject(services, install) {
    assert.deepEqual(services, ['connection']);
    install({ connection: { fetch: { register: spec => registrations.push(spec) } } });
  } }, { ...handlers, present: unexpected, pairing: unexpected, disconnect: unexpected, 'sidebar-link': unexpected });
  assert.deepEqual(registrations.map(({ path, methods, requestBody }) => ({ path, methods, requestBody })), [
    { path: '/api/dsh-academic-web-proxy/settings', methods: ['GET', 'POST'], requestBody: 'buffered' },
    { path: '/api/dsh-academic-web-proxy/status', methods: ['GET'], requestBody: 'buffered' },
  ]);
  assert.equal(registrations[0].fetch, handlers.settings);
  assert.equal(registrations[1].fetch, handlers.status);
});

test('settings and status reads report only configuration without starting or inspecting a browser', async () => {
  const { handlers, calls } = fixture();
  const response = await handlers.settings(request('settings'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const payload = await response.json();
  assert.deepEqual(payload.settings, validateSettings(DEFAULT_SETTINGS));
  assert.equal(payload.revision, 4);
  assert.deepEqual(payload.defaultHostnames, [...DEFAULT_HOSTNAMES]);
  assert.equal(payload.status.mode, 'electron-only');
  assert.equal(payload.status.target, 'electron');
  assert.deepEqual(payload.status.pending, []);
  assert.equal('toolCompatibility' in payload.status, false);
  const status = await handlers.status(request('status'));
  assert.deepEqual(await status.json(), payload.status);
  assert.deepEqual(calls, { saves: 0, configured: 0, namingConfigured: 0, status: 2 });
});

test('settings saves use revisions, force Electron and configure without initiating polling', async () => {
  const { handlers, calls, store } = fixture();
  const response = await handlers.settings(request('settings', 'POST', { revision: 4, settings: { ...DEFAULT_SETTINGS, enabled: false, browserTarget: 'chrome-existing' } }, { origin: 'https://host.example', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json; charset=utf-8' }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.settings.browserTarget, 'electron');
  assert.equal(payload.settings.enabled, false);
  assert.equal(payload.revision, 5);
  assert.equal(payload.status.mode, 'disabled');
  assert.deepEqual(calls, { saves: 1, configured: 1, namingConfigured: 1, status: 1 });
  const stale = await handlers.settings(request('settings', 'POST', { revision: 4, settings: DEFAULT_SETTINGS }));
  assert.equal(stale.status, 409);
  assert.equal(store.revision, 5);
  assert.equal(calls.configured, 1);
});

test('unsupported methods and invalid or cross-origin settings requests never reach save', async () => {
  const { handlers, calls } = fixture();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) assert.equal((await handlers.status(request('status', method))).status, 405);
  for (const method of ['PUT', 'PATCH', 'DELETE', 'HEAD']) assert.equal((await handlers.settings(request('settings', method))).status, 405);
  const body = { revision: 4, settings: DEFAULT_SETTINGS };
  for (const headers of [{ origin: 'https://other.example' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }]) {
    assert.equal((await handlers.settings(request('settings', 'POST', body, headers))).status, 403);
  }
  for (const contentType of ['text/plain', 'application/json-invalid']) assert.equal((await handlers.settings(request('settings', 'POST', body, { 'content-type': contentType }))).status, 415);
  for (const value of [null, [], {}, { settings: {} }, { revision: -1, settings: {} }, { revision: 1.5, settings: {} }, { revision: 4 }, { revision: 4, settings: null }, { revision: 4, settings: [] }, { revision: 4, settings: false }]) {
    assert.equal((await handlers.settings(request('settings', 'POST', JSON.stringify(value)))).status, 400);
  }
  assert.equal((await handlers.settings(request('settings', 'POST', ' '.repeat(256001)))).status, 413);
  const malformed = await handlers.settings(request('settings', 'POST', '{"private-example":"do-not-reflect"'));
  assert.equal(malformed.status, 400);
  assert.doesNotMatch(await malformed.text(), /private-example|do-not-reflect/);
  assert.deepEqual(calls, { saves: 0, configured: 0, namingConfigured: 0, status: 0 });
});

test('settings availability gates every handler without exposing the underlying storage detail', async () => {
  const error = Object.assign(new Error('private-storage-example'), { code: 'SETTINGS_UNAVAILABLE' });
  const ready = Promise.reject(error);
  const { handlers, calls } = fixture(ready);
  for (const path of ['settings', 'status']) {
    const response = await handlers[path](request(path));
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /private-storage-example/);
  }
  assert.deepEqual(calls, { saves: 0, configured: 0, namingConfigured: 0, status: 0 });
});
