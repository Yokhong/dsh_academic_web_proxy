import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, SettingsStore, normalizeAutoDownloadFolder, validateSettings } from '../src/settings.js';
import { createHandlers } from '../src/routes.js';

const root = fileURLToPath(new URL('./tmp/', import.meta.url));
async function fixture(t) {
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'settings-'));
  t.after(async () => {
    const target = resolve(directory), rel = relative(root, target);
    assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel));
    await rm(target, { recursive: true, force: true });
  });
  return { directory, filePath: join(directory, 'settings.json') };
}
const login = 'https://login.example.edu/login?qurl=%u';

test('version 0.1 settings migrate safely to disabled naming and an independent language', async context => {
  const { filePath } = await fixture(context);
  const legacy = { enabled: true, useDefaultHostnames: true, customHostnames: [], loginUrlScheme: login, proxiedUrlScheme: '' };
  await writeFile(filePath, JSON.stringify({ version: 1, revision: 7, settings: legacy }));
  const store = new SettingsStore({ filePath });
  const migrated = await store.load();
  assert.equal(migrated.language, 'zh-CN');
  assert.equal(migrated.renameEnabled, false);
  assert.equal(migrated.downloadDirectory, '');
  assert.equal(migrated.autoDownloadEnabled, true);
  assert.equal(migrated.autoDownloadFolder, 'download_reference');
  assert.equal(migrated.allowSkipBlockedPage, false);
  assert.equal(migrated.browserTarget, 'electron');
  assert.deepEqual(migrated.namingFields, ['title', 'year', 'platform']);
  assert.equal(migrated.loginUrlScheme, login);
  migrated.namingFields.push('author');
  assert.deepEqual(store.get().namingFields, ['title', 'year', 'platform']);
  for (const language of ['zh-CN', 'zh-TW', 'en-US']) {
    const saved = await store.save({ ...store.get(), language, namingFields: ['platform', 'author', 'title'] });
    assert.deepEqual(saved.settings.namingFields, ['title', 'author', 'platform']);
    assert.equal((await new SettingsStore({ filePath }).load()).language, language);
  }
});

test('version 0.2 settings retain language, naming choices and revision without rewriting', async context => {
  const { filePath, directory } = await fixture(context);
  const legacy = {
    enabled: true, useDefaultHostnames: false,
    customHostnames: ['journals.example.org'], loginUrlScheme: login,
    proxiedUrlScheme: 'https://%h.proxy.example.edu/%p', language: 'zh-TW',
    renameEnabled: true, namingFields: ['author', 'year', 'venue'], downloadDirectory: directory,
  };
  const original = JSON.stringify({ version: 1, revision: 12, settings: legacy });
  await writeFile(filePath, original);
  const store = new SettingsStore({ filePath });
  assert.deepEqual(await store.load(), { ...DEFAULT_SETTINGS, ...legacy });
  assert.equal(store.revision, 12);
  assert.equal(await readFile(filePath, 'utf8'), original);
  const saved = await store.save({ ...store.get(), language: 'en-US' }, { revision: 12 });
  assert.equal(saved.revision, 13);
  assert.deepEqual(await new SettingsStore({ filePath }).load(), { ...DEFAULT_SETTINGS, ...legacy, language: 'en-US' });
});

test('workspace collection defaults persist without creating a destination folder', async context => {
  const { filePath, directory } = await fixture(context);
  const store = new SettingsStore({ filePath });
  await store.load();
  assert.equal(store.get().autoDownloadEnabled, true);
  assert.equal(store.get().autoDownloadFolder, 'download_reference');
  assert.equal(store.get().allowSkipBlockedPage, false);
  assert.deepEqual(await readdir(directory), []);
  const preferences = { autoDownloadEnabled: false, autoDownloadFolder: 'papers\\2026', allowSkipBlockedPage: true };
  await store.save({ ...store.get(), ...preferences }, { revision: 0 });
  const persisted = JSON.parse(await readFile(filePath, 'utf8'));
  assert.equal(persisted.version, 1);
  assert.equal(persisted.revision, 1);
  assert.equal(persisted.settings.autoDownloadFolder, 'papers/2026');
  assert.equal(persisted.settings.autoDownloadEnabled, false);
  assert.equal(persisted.settings.allowSkipBlockedPage, true);
  assert.deepEqual(await new SettingsStore({ filePath }).load(), persisted.settings);
  assert.deepEqual(await readdir(directory), ['settings.json']);
});

test('every historical browser target migrates to Electron without rewriting the version 1 envelope', async context => {
  const { filePath, directory } = await fixture(context);
  for (const browserTarget of ['dsh', 'sidebar', 'electron', 'edge-existing', 'chrome-existing', 'future-target', '', null, false, 42, [], {}]) {
    const legacy = { ...DEFAULT_SETTINGS, browserTarget, language: 'zh-TW', loginUrlScheme: login,
      customHostnames: ['journals.example.org'], namingFields: ['author', 'venue'], renameEnabled: true,
      downloadDirectory: directory, autoDownloadEnabled: false, autoDownloadFolder: 'papers/reviewed', allowSkipBlockedPage: true };
    const serialized = JSON.stringify({ version: 1, revision: 18, settings: legacy });
    await writeFile(filePath, serialized);
    const store = new SettingsStore({ filePath });
    assert.deepEqual(await store.load(), { ...legacy, browserTarget: 'electron' });
    assert.equal(store.revision, 18);
    assert.equal(await readFile(filePath, 'utf8'), serialized);
    const result = await store.save({ ...store.get(), browserTarget }, { revision: 18 });
    assert.equal(result.settings.browserTarget, 'electron');
    const persisted = JSON.parse(await readFile(filePath, 'utf8'));
    assert.equal(persisted.version, 1);
    assert.equal(persisted.revision, 19);
    assert.deepEqual(persisted.settings, { ...legacy, browserTarget: 'electron' });
  }
});

test('browser target input is never evaluated or allowed to switch the fixed runtime', () => {
  assert.equal(DEFAULT_SETTINGS.browserTarget, 'electron');
  assert.equal(validateSettings({}).browserTarget, 'electron');
  for (const browserTarget of [undefined, Symbol('legacy'), () => { throw new Error('must not execute'); }, { toString() { throw new Error('must not coerce'); } }]) {
    assert.equal(validateSettings({ browserTarget }).browserTarget, 'electron');
  }
  let invoked = false;
  assert.throws(() => validateSettings(Object.defineProperty({}, 'browserTarget', { get() { invoked = true; return 'sidebar'; } })), TypeError);
  assert.equal(invoked, false);
});

test('workspace folder validation accepts only bounded safe relative components', () => {
  for (const [input, expected] of [
    ['download_reference', 'download_reference'], ['papers/2026', 'papers/2026'],
    ['papers\\2026', 'papers/2026'], ['参考文献/工程 2026', '参考文献/工程 2026'],
    ['Cafe\u0301/papers-v2.1', 'Café/papers-v2.1'], ['_papers/-references', '_papers/-references'],
  ]) assert.equal(normalizeAutoDownloadFolder(input), expected);
  for (const input of [
    undefined, null, true, 12, [], {}, '', ' ', '.', '..', '../papers', 'papers/../other',
    './papers', 'papers/.', '.git', 'papers/.hidden', 'papers/..name', 'papers/name..other',
    '/papers', '\\papers', 'C:\\papers', 'C:papers', '//server/share', '\\\\server\\share', '\\\\?\\C:\\papers',
    'papers:stream', 'papers/file:stream', 'papers//more', 'papers/', 'papers\\',
    ' papers', 'papers ', 'papers/ leading', 'papers/trailing ', 'papers.', 'papers/ending.',
    'CON', 'con.txt', 'PrN', 'AUX', 'NUL', 'com1', 'LPT9.pdf', 'COM¹', 'LPT².log', 'NUL .txt', 'COM1  .data',
    'CLOCK$', 'CONIN$', 'CONOUT$', 'https://example.org', '%2e%2e', 'papers?download', 'papers*',
    'papers|other', 'paper<one>', 'paper"one', 'paper\nname', 'paper\0name', 'paper\u202ename',
    'paper\u200bname', 'papers／other', 'papers＼other', 'a'.repeat(241), '中'.repeat(81),
    Array(9).fill('papers').join('/'), Array(3).fill('a'.repeat(180)).join('/'),
  ]) assert.throws(() => normalizeAutoDownloadFolder(input), TypeError, JSON.stringify(input));
  for (const field of ['autoDownloadEnabled', 'allowSkipBlockedPage']) {
    for (const value of [undefined, null, 'true', 1, [], {}]) assert.throws(() => validateSettings({ [field]: value }), TypeError);
  }
});

test('an old client cannot reset saved download preferences by omitting new fields', async context => {
  const { filePath } = await fixture(context);
  const store = new SettingsStore({ filePath });
  const preferences = { autoDownloadEnabled: false, autoDownloadFolder: 'references/reviewed', allowSkipBlockedPage: true, browserTarget: 'electron' };
  await store.save({ ...DEFAULT_SETTINGS, ...preferences, browserTarget: 'edge-existing' });
  const reopened = new SettingsStore({ filePath });
  const oldClient = { language: 'en-US', enabled: false, loginUrlScheme: login };
  const first = await reopened.save(oldClient, { revision: 1 });
  for (const [key, value] of Object.entries(preferences)) assert.equal(first.settings[key], value);
  assert.equal(first.settings.language, 'en-US');
  assert.equal(first.settings.loginUrlScheme, login);
  const second = await reopened.save({ ...first.settings, autoDownloadEnabled: true, autoDownloadFolder: 'download_reference', allowSkipBlockedPage: false }, { revision: 2 });
  assert.equal(second.settings.autoDownloadEnabled, true);
  assert.equal(second.settings.allowSkipBlockedPage, false);
  assert.equal(second.settings.autoDownloadFolder, 'download_reference');
  await assert.rejects(reopened.save(oldClient, { revision: 1 }), { code: 'SETTINGS_REVISION_CONFLICT', statusCode: 409 });
  assert.equal(reopened.revision, 3);
});

test('queued legacy saves merge missing preferences at write time and snapshot supplied values', async context => {
  const { filePath } = await fixture(context);
  const store = new SettingsStore({ filePath });
  const next = { autoDownloadEnabled: false, autoDownloadFolder: 'papers/new', allowSkipBlockedPage: true, browserTarget: 'chrome-existing' };
  const first = store.save(next);
  const oldClient = { language: 'zh-TW' };
  const second = store.save(oldClient);
  next.autoDownloadFolder = 'changed/after-call';
  oldClient.autoDownloadEnabled = true;
  await first;
  const saved = await second;
  assert.equal(saved.settings.autoDownloadFolder, 'papers/new');
  assert.equal(saved.settings.autoDownloadEnabled, false);
  assert.equal(saved.settings.allowSkipBlockedPage, true);
  assert.equal(saved.settings.language, 'zh-TW');
  assert.equal(saved.settings.browserTarget, 'electron');
  assert.equal(saved.revision, 2);
});

test('settings route preserves old-client preferences and rejects unsafe folders without side effects', async context => {
  const { filePath } = await fixture(context);
  const store = new SettingsStore({ filePath });
  await store.save({ ...DEFAULT_SETTINGS, autoDownloadEnabled: false, autoDownloadFolder: 'papers/saved', allowSkipBlockedPage: true });
  let reconfigured = 0;
  const monitor = { status: () => ({ mode: 'electron-only' }), configure: () => reconfigured++ };
  const handlers = createHandlers({ store, monitor, ready: Promise.resolve() });
  const request = body => new Request('https://example.org/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const result = await handlers.settings(request({ revision: 1, settings: { language: 'en-US', browserTarget: 'sidebar' } }));
  assert.equal(result.status, 200);
  const payload = await result.json();
  assert.equal(payload.settings.autoDownloadEnabled, false);
  assert.equal(payload.settings.autoDownloadFolder, 'papers/saved');
  assert.equal(payload.settings.allowSkipBlockedPage, true);
  assert.equal(payload.settings.browserTarget, 'electron');
  assert.equal(reconfigured, 1);
  const before = await readFile(filePath, 'utf8');
  const invalid = await handlers.settings(request({ revision: 2, settings: { autoDownloadFolder: '../escape' } }));
  assert.equal(invalid.status, 400);
  assert.equal(store.revision, 2);
  assert.equal(reconfigured, 1);
  assert.equal(await readFile(filePath, 'utf8'), before);
});

test('new settings reject invalid language, naming fields and nonlocal paths', () => {
  for (const input of [{ language: 'en' }, { renameEnabled: 'true' }, { namingFields: ['doi'] }, { namingFields: ['title', 'title'] }, { namingFields: null }, { downloadDirectory: 'relative/path' }, { downloadDirectory: 'https://example.org/downloads' }, { downloadDirectory: '//server/share' }, { downloadDirectory: 42 }]) {
    assert.throws(() => validateSettings(input));
  }
  assert.deepEqual(validateSettings({ namingFields: [] }).namingFields, []);
  assert.equal(validateSettings({ downloadDirectory: root }).downloadDirectory, root.trim());
});

test('new profiles leave both schemes empty and keep independent host selections', () => {
  assert.equal(DEFAULT_SETTINGS.loginUrlScheme, '');
  assert.equal(DEFAULT_SETTINGS.proxiedUrlScheme, '');
  assert.ok(Object.isFrozen(DEFAULT_SETTINGS.customHostnames));
  const value = validateSettings({ useDefaultHostnames: false, customHostnames: [' EXAMPLE.ORG ', 'example.org.', 'BÜCHER.example'], loginUrlScheme: ` ${login} ` });
  assert.deepEqual(value.customHostnames, ['example.org', 'xn--bcher-kva.example']);
  assert.equal(value.useDefaultHostnames, false);
  assert.equal(value.loginUrlScheme, login);
});

test('invalid fields, getter objects, excess hosts and schemes are rejected', () => {
  for (const value of [null, [], { enabled: 'yes' }, { status: {} }, { customHostnames: ['https://example.org'] }, { customHostnames: Array(1001).fill('example.org') }, { loginUrlScheme: 'javascript:%u' }, { proxiedUrlScheme: '%h/%p' }]) assert.throws(() => validateSettings(value));
  let invoked = false;
  assert.throws(() => validateSettings(Object.defineProperty({}, 'enabled', { get() { invoked = true; return true; } })));
  assert.equal(invoked, false);
});

test('atomic persistence survives reload, returns copies and removes temp files', async t => {
  const { directory, filePath } = await fixture(t);
  const store = new SettingsStore({ filePath });
  await store.load();
  assert.deepEqual(await readdir(directory), []);
  const input = { customHostnames: ['example.org'], loginUrlScheme: login };
  const pending = store.save(input, { revision: 0 });
  input.customHostnames[0] = 'changed.example';
  const saved = await pending;
  saved.settings.customHostnames.length = 0;
  assert.deepEqual(store.get().customHostnames, ['example.org']);
  const restarted = new SettingsStore({ filePath });
  assert.equal((await restarted.load()).loginUrlScheme, login);
  assert.equal(restarted.revision, 1);
  assert.deepEqual(await readdir(directory), ['settings.json']);
  assert.equal(JSON.parse(await readFile(filePath, 'utf8')).version, 1);
});

test('concurrent settings windows cannot silently overwrite each other', async t => {
  const { filePath } = await fixture(t);
  const store = new SettingsStore({ filePath });
  const result = await Promise.allSettled([store.save({ enabled: false }, { revision: 0 }), store.save({}, { revision: 0 })]);
  assert.equal(result[0].status, 'fulfilled');
  assert.equal(result[1].reason.code, 'SETTINGS_REVISION_CONFLICT');
  assert.equal(result[1].reason.statusCode, 409);
  assert.equal(store.get().enabled, false);
  assert.equal((await store.save({}, { revision: 1 })).revision, 2);
});

test('corrupt configuration is preserved and errors do not reveal its contents', async t => {
  const { filePath } = await fixture(t);
  const invalid = '{private-token-and-url';
  await writeFile(filePath, invalid);
  const store = new SettingsStore({ filePath });
  await assert.rejects(store.load(), error => error.code === 'SETTINGS_CORRUPT' && !error.stack.includes(invalid));
  await assert.rejects(store.save({}), { code: 'SETTINGS_CORRUPT' });
  assert.equal(await readFile(filePath, 'utf8'), invalid);
  await writeFile(filePath, JSON.stringify({ version: 1, revision: 6, settings: DEFAULT_SETTINGS }));
  await store.load();
  assert.equal((await store.save({}, { revision: 6 })).revision, 7);
});

test('concurrent readers always see a complete JSON document', async t => {
  const { filePath } = await fixture(t);
  const store = new SettingsStore({ filePath });
  await store.save({});
  const writer = Promise.all(Array.from({ length: 15 }, (_, index) => store.save({ enabled: index % 2 === 0 })));
  const reader = (async () => { for (let n = 0; n < 30; n++) assert.equal(JSON.parse(await readFile(filePath, 'utf8')).version, 1); })();
  await Promise.all([writer, reader]);
  assert.equal(store.revision, 16);
});

test('save before load uses persisted revision and cannot overflow it', async t => {
  const { filePath } = await fixture(t);
  await writeFile(filePath, JSON.stringify({ version: 1, revision: Number.MAX_SAFE_INTEGER, settings: DEFAULT_SETTINGS }));
  const store = new SettingsStore({ filePath });
  await assert.rejects(store.save({}, { revision: 0 }), { code: 'SETTINGS_REVISION_CONFLICT' });
  await assert.rejects(store.save({}), { code: 'SETTINGS_REVISION_EXHAUSTED' });
});
