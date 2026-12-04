import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElectronRuntimeResolver } from '../src/electron-runtime.js';

const testRoot = process.env.ACADEMIC_RUNTIME_TEST_ROOT ? resolve(process.env.ACADEMIC_RUNTIME_TEST_ROOT)
  : fileURLToPath(new URL('./tmp/electron-runtime/', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const owner = hash('synthetic-owner');
const code = suffix => ({ code: `ELECTRON_RUNTIME_${suffix}` });
async function fixture(context) {
  await mkdir(testRoot, { recursive: true });
  const root = await mkdtemp(join(testRoot, 'runtime-'));
  context.after(async () => { assert.equal(dirname(root), resolve(testRoot)); assert.ok(root.startsWith(join(resolve(testRoot), 'runtime-'))); await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 20 }); });
  const assets = join(root, 'assets'), cache = join(root, 'cache'); await mkdir(assets);
  const archive = Buffer.from('SYNTHETIC-ARCHIVE-BYTES-NOT-AN-ELECTRON-BINARY');
  const contents = new Map([['electron.exe', Buffer.from('MZ synthetic executable never launched')], ['version', Buffer.from('45.6.1')],
    ['LICENSE', Buffer.from('synthetic license')], ['LICENSES.chromium.html', Buffer.from('synthetic notice')], ['locales/en-US.pak', Buffer.from('synthetic resource')]]);
  const manifest = { format: 1, electronVersion: '45.6.1', platform: 'win32', arch: 'x64', executable: 'electron.exe',
    archive: { bytes: archive.length, sha256: hash(archive) },
    parts: [{ file: 'archive.part01', bytes: archive.length, sha256: hash(archive) }],
    files: [...contents].map(([path, content]) => ({ path, bytes: content.length, sha256: hash(content) })) };
  await writeFile(join(assets, 'archive.part01'), archive);
  let manifestBytes, calls = 0;
  const writeManifest = async () => { manifestBytes = Buffer.from(JSON.stringify(manifest)); await writeFile(join(assets, 'electron-win32-x64.json'), manifestBytes); };
  await writeManifest();
  const extract = async (path, options) => {
    calls++; assert.deepEqual(await readFile(path), archive); assert.ok(isAbsolute(options.dir));
    for (const [name, content] of contents) { await mkdir(dirname(join(options.dir, name)), { recursive: true }); await writeFile(join(options.dir, name), content, { flag: 'wx' }); }
  };
  const make = overrides => createElectronRuntimeResolver({ runtimeDirectory: assets, cacheDirectory: cache, manifestSha256: hash(manifestBytes), archiveSha256: hash(archive), platform: 'win32', arch: 'x64', owner, extract, ...overrides });
  const clean = async () => { const names = await readdir(cache).catch(() => []); assert.ok(!names.some(name => name.endsWith('.lock') || name.includes('-stage-'))); };
  return { root, assets, cache, archive, contents, manifest, writeManifest, make, clean, extract, calls: () => calls };
}

test('unsupported platform and architecture fail before creating a cache', async context => {
  const current = await fixture(context);
  for (const options of [{ platform: 'linux' }, { platform: 'darwin' }, { arch: 'arm64' }, { arch: 'ia32' }]) await assert.rejects(current.make(options)(), code('UNSUPPORTED'));
  await assert.rejects(lstat(current.cache), { code: 'ENOENT' }); assert.equal(current.calls(), 0);
});
test('pre-cancelled resolution has no filesystem or extractor side effect', async context => {
  const current = await fixture(context), controller = new AbortController(); controller.abort();
  await assert.rejects(current.make()({ signal: controller.signal }), code('CANCELLED'));
  await assert.rejects(lstat(current.cache), { code: 'ENOENT' }); assert.equal(current.calls(), 0);
});
test('fresh verified content is atomically published and returns one absolute executable', async context => {
  const current = await fixture(context), path = await current.make()();
  assert.ok(isAbsolute(path)); assert.equal(dirname(dirname(path)), current.cache);
  assert.equal(await readFile(path, 'utf8'), current.contents.get('electron.exe').toString());
  assert.equal(current.calls(), 1); await current.clean();
});
test('complete existing cache is rehashed without extracting again', async context => {
  const current = await fixture(context), resolver = current.make(), first = await resolver();
  assert.equal(await resolver(), first); assert.equal(current.calls(), 1); await current.clean();
});
test('unrelated runtime paths, mirrors and overrides never select an executable', async context => {
  const current = await fixture(context);
  const keys = ['ELECTRON_PATH', 'ELECTRON_OVERRIDE_DIST_PATH', 'ELECTRON_MIRROR', 'ELECTRON_INSTALL_ARCH', 'npm_config_electron_mirror', 'npm_config_electron_custom_dir'];
  const original = keys.map(key => [key, process.env[key]]);
  try { for (const key of keys) process.env[key] = join(current.root, 'not-a-runtime'); const path = await current.make()(); assert.equal(dirname(dirname(path)), current.cache); }
  finally { for (const [key, value] of original) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
  assert.equal(current.calls(), 1);
});
test('missing manifest fails explicitly and never chooses another runtime', async context => {
  const current = await fixture(context); await unlink(join(current.assets, 'electron-win32-x64.json'));
  await assert.rejects(current.make()(), code('ASSET_MISSING')); assert.equal(current.calls(), 0);
});
test('changed manifest digest is rejected before cache creation', async context => {
  const current = await fixture(context), resolver = current.make();
  await writeFile(join(current.assets, 'electron-win32-x64.json'), '[]');
  await assert.rejects(resolver(), code('INTEGRITY')); await assert.rejects(lstat(current.cache), { code: 'ENOENT' });
});
test('missing and changed archive parts never reach the extractor', async context => {
  const current = await fixture(context), resolver = current.make();
  await unlink(join(current.assets, 'archive.part01')); await assert.rejects(resolver(), code('ASSET_MISSING')); await current.clean();
  await writeFile(join(current.assets, 'archive.part01'), Buffer.alloc(current.archive.length));
  await assert.rejects(resolver(), code('INTEGRITY')); assert.equal(current.calls(), 0); await current.clean();
});
test('a separately trusted part digest cannot defeat the complete archive digest', async context => {
  const current = await fixture(context), changed = Buffer.alloc(current.archive.length, 1);
  await writeFile(join(current.assets, 'archive.part01'), changed); current.manifest.parts[0].sha256 = hash(changed); await current.writeManifest();
  await assert.rejects(current.make()(), code('INTEGRITY')); assert.equal(current.calls(), 0); await current.clean();
});
test('manifest traversal and case-alias entries are rejected despite a test pin', async context => {
  const current = await fixture(context);
  current.manifest.files.push({ path: '../escape.exe', bytes: 0, sha256: hash('') }); await current.writeManifest();
  await assert.rejects(current.make()(), code('INTEGRITY'));
  current.manifest.files.pop(); current.manifest.files.push({ ...current.manifest.files[0], path: 'ELECTRON.EXE' }); await current.writeManifest();
  await assert.rejects(current.make()(), code('INTEGRITY')); assert.equal(current.calls(), 0);
});
test('an existing unowned or differently owned cache is never adopted', async context => {
  const current = await fixture(context); await mkdir(current.cache);
  await assert.rejects(current.make()(), code('CACHE_UNAVAILABLE'));
  await writeFile(join(current.cache, '.owner.json'), `${JSON.stringify({ format: 1, owner: hash('other-owner') })}\n`);
  await assert.rejects(current.make()(), code('CACHE_UNAVAILABLE')); assert.equal(current.calls(), 0);
});
test('a cache directory junction is rejected without modifying its target', async context => {
  const current = await fixture(context), outside = join(current.root, 'outside'); await mkdir(outside);
  await symlink(outside, current.cache, process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(await realpath(current.cache), current.cache);
  await assert.rejects(current.make()(), code('CACHE_UNAVAILABLE')); assert.deepEqual(await readdir(outside), []);
});
test('a runtime asset-directory junction is rejected', async context => {
  const current = await fixture(context), alias = join(current.root, 'asset-alias');
  await symlink(current.assets, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(await realpath(alias), alias);
  await assert.rejects(current.make({ runtimeDirectory: alias })(), code('CACHE_UNAVAILABLE')); assert.equal(current.calls(), 0);
});
test('changed executable and auxiliary resources invalidate all cached content', async context => {
  for (const name of ['electron.exe', 'locales/en-US.pak']) {
    const current = await fixture(context), resolver = current.make(), path = await resolver();
    const target = join(dirname(path), name); await writeFile(target, Buffer.alloc(current.contents.get(name).length));
    await assert.rejects(resolver(), code('INTEGRITY')); assert.equal(current.calls(), 1); await current.clean();
  }
});
test('hardlinked cached files are rejected even when their bytes are authentic', async context => {
  const current = await fixture(context), resolver = current.make(), path = await resolver(), other = join(current.root, 'outside-copy');
  await writeFile(other, await readFile(path)); await unlink(path); await link(other, path);
  await assert.rejects(resolver(), code('INTEGRITY')); assert.deepEqual(await readFile(other), current.contents.get('electron.exe')); await current.clean();
});
test('unexpected files and directories invalidate a previously valid cache', async context => {
  const current = await fixture(context), resolver = current.make(), path = await resolver();
  await writeFile(join(dirname(path), 'unexpected.dll'), 'unexpected'); await assert.rejects(resolver(), code('INTEGRITY'));
  await unlink(join(dirname(path), 'unexpected.dll')); await mkdir(join(dirname(path), 'unlisted')); await assert.rejects(resolver(), code('INTEGRITY')); await current.clean();
});
test('a missing cached file fails closed without extracting over existing files', async context => {
  const current = await fixture(context), resolver = current.make(), path = await resolver(); await unlink(join(dirname(path), 'LICENSE'));
  await assert.rejects(resolver(), code('INTEGRITY')); assert.equal(current.calls(), 1); await current.clean();
});
test('extractor failure is sanitized and leaves neither stage nor lock', async context => {
  const current = await fixture(context);
  await assert.rejects(current.make({ extract: async () => { throw new Error(join(current.root, 'private-path')); } })(), error => error.code === 'ELECTRON_RUNTIME_EXTRACTION_FAILED' && !error.message.includes(current.root));
  await current.clean(); assert.deepEqual((await readdir(current.cache)), ['.owner.json']);
});
test('native binding override and WASI fallback are rejected before loading the extractor', async context => {
  const current = await fixture(context);
  for (const key of ['NAPI_RS_NATIVE_LIBRARY_PATH', 'NAPI_RS_FORCE_WASI']) {
    const prior = process.env[key];
    try { process.env[key] = join(current.root, 'must-not-load'); await assert.rejects(current.make({ extract: undefined })(), code('EXTRACTOR_UNAVAILABLE')); }
    finally { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; }
    await current.clean();
  }
  assert.equal(current.calls(), 0);
});
test('wrong extraction content cannot publish a runtime', async context => {
  const current = await fixture(context);
  await assert.rejects(current.make({ extract: async (archive, options) => { await current.extract(archive, options); await writeFile(join(options.dir, 'electron.exe'), 'wrong'); } })(), code('INTEGRITY'));
  await current.clean(); assert.deepEqual((await readdir(current.cache)), ['.owner.json']);
});
test('cancellation during native extraction drains before cleanup and never returns a path', async context => {
  const current = await fixture(context), controller = new AbortController(); let finish, entered;
  const started = new Promise(done => { entered = done; }), pending = new Promise(done => { finish = done; });
  const resolver = current.make({ extract: async (archive, options) => { entered(); await pending; await current.extract(archive, options); } });
  let settled = false; const operation = resolver({ signal: controller.signal }).finally(() => { settled = true; });
  const rejection = assert.rejects(operation, code('CANCELLED'));
  await started; controller.abort(); await new Promise(done => setImmediate(done)); assert.equal(settled, false);
  finish(); await rejection; await current.clean(); assert.deepEqual(await readdir(current.cache), ['.owner.json']);
});
test('concurrent preparations fail busy rather than sharing a cancellable action', async context => {
  const current = await fixture(context); let finish, entered;
  const started = new Promise(done => { entered = done; }), pending = new Promise(done => { finish = done; });
  const resolver = current.make({ extract: async (archive, options) => { entered(); await pending; await current.extract(archive, options); } });
  const operation = resolver(); await started;
  await assert.rejects(resolver(), code('BUSY')); await assert.rejects(current.make()(), code('BUSY'));
  finish(); await operation; await current.clean();
});
test('a cached version file must match both its digest and the pinned Electron version', async context => {
  const current = await fixture(context); current.contents.set('version', Buffer.from('45.6.0'));
  const entry = current.manifest.files.find(file => file.path === 'version'); entry.sha256 = hash('45.6.0'); await current.writeManifest();
  await assert.rejects(current.make()(), code('INTEGRITY')); await current.clean();
});
test('shipped runtime parts reproduce the pinned official archive and retain complete license copies', async () => {
  const directory = fileURLToPath(new URL('../runtime/', import.meta.url));
  const raw = await readFile(join(directory, 'electron-win32-x64.json'));
  assert.equal(hash(raw), 'd7d70cbddadc461ad0709327092b8d91cb1085d0bf52e5bfd4e1327b97517482');
  const manifest = JSON.parse(raw), combined = createHash('sha256'); let bytes = 0;
  assert.equal(manifest.electronVersion, '45.6.1'); assert.equal(manifest.parts.length, 7); assert.equal(manifest.files.length, 73);
  for (const part of manifest.parts) {
    const content = await readFile(join(directory, part.file));
    assert.equal(content.length, part.bytes); assert.ok(content.length < 25000000); assert.equal(hash(content), part.sha256);
    combined.update(content); bytes += content.length;
  }
  assert.equal(bytes, 158652403); assert.equal(combined.digest('hex'), 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d');
  for (const [original, copy] of [['LICENSE', 'LICENSE.electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']]) {
    const entry = manifest.files.find(file => file.path === original), content = await readFile(join(directory, copy));
    assert.equal(content.length, entry.bytes); assert.equal(hash(content), entry.sha256);
  }
  assert.equal(hash(await readFile(join(directory, 'SHASUMS256.txt'))), manifest.provenance.shasumsSha256);
});
