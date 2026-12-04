import { readFile, readdir, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--blank-window'), 'Unknown check mode');
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
assert.equal(manifest.name, 'dsh-academic-web-proxy');
assert.equal(manifest.version, '0.3.0');
const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
assert.equal(lock.version, manifest.version);
assert.equal(lock.packages[''].version, manifest.version);
assert.deepEqual(lock.packages[''].dependencies, manifest.dependencies);
assert.deepEqual(lock.packages[''].peerDependencies, manifest.peerDependencies);
assert.equal(manifest.engines.node, '>=22.19');
assert.equal(manifest.engines.dsh, '>=0.2.0-rc.2 <0.3.0 || 0.2.1-rc.2 || 0.2.2-rc.5');
assert.equal(manifest.peerDependencies['@deepseek-ai/dsh-scope'], manifest.engines.dsh);
assert.equal(manifest.peerDependencies['@deepseek-ai/dsh-tools'], manifest.engines.dsh);
assert.equal(manifest.peerDependencies['@deepseek-ai/dsh-system-prompt'], manifest.engines.dsh);
assert.deepEqual(lock.packages[''].engines, manifest.engines);
assert.equal(Object.hasOwn(manifest.peerDependencies, 'dsh-builtin-browser'), false);
for (const module of ['auto-collect', 'human-gate', 'workspace-download', 'dispatch', 'first-party-tools', 'academic-target', 'electron-host', 'electron-runtime']) await access(join(root, `src/${module}.js`));
assert.equal(manifest.dependencies['@electron-internal/extract-zip'], '1.0.1');
assert.equal(manifest.dependencies['pdf-lib'], '1.17.1');
assert.ok(manifest.keywords.includes('dsh-plugin'));
assert.equal(manifest.publishConfig.access, 'public');
assert.equal(manifest.repository.url, 'git+https://github.com/Yokhong/dsh_academic_web_proxy.git');
assert.equal(manifest.dsh.manifestVersion, 1);
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
for (const path of [manifest.main, manifest.exports['./client'], manifest.dsh.bundle.patch, 'README.md', 'README.en.md', 'LICENSE', 'NOTICE', 'docs/GUIDE.md', 'docs/PRIVACY.md', 'docs/UPGRADING.md', 'docs/COMPATIBILITY.md', 'docs/RELEASING.md', 'docs/VALIDATION.md', 'electron/page-action.js', 'electron/main.cjs', 'runtime/LICENSE.electron.txt', 'runtime/LICENSES.chromium.html', 'src/filename.js']) await access(resolve(root, path));
const runtime = JSON.parse(await readFile(join(root, 'runtime/electron-win32-x64.json'), 'utf8'));
assert.deepEqual([runtime.electronVersion, runtime.platform, runtime.arch, runtime.parts.length], ['45.6.1', 'win32', 'x64', 7]);
const archive = createHash('sha256');
for (const [index, part] of runtime.parts.entries()) {
  assert.equal(part.file, `electron-v45.6.1-win32-x64.zip.part${String(index + 1).padStart(2, '0')}`);
  const bytes = await readFile(join(root, 'runtime', part.file));
  assert.ok(bytes.length < 25_000_000);
  assert.equal(bytes.length, part.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), part.sha256);
  archive.update(bytes);
}
assert.equal(archive.digest('hex'), 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d');
const { DEFAULT_SETTINGS } = await import('../src/settings.js');
assert.equal(DEFAULT_SETTINGS.renameEnabled, false);
assert.equal(DEFAULT_SETTINGS.downloadDirectory, '');
assert.equal(DEFAULT_SETTINGS.autoDownloadEnabled, true);
assert.equal(DEFAULT_SETTINGS.autoDownloadFolder, 'download_reference');
assert.equal(DEFAULT_SETTINGS.allowSkipBlockedPage, false);
assert.equal(DEFAULT_SETTINGS.language, 'zh-CN');
assert.equal(DEFAULT_SETTINGS.browserTarget, 'electron');
assert.deepEqual(DEFAULT_SETTINGS.namingFields, ['title', 'year', 'platform']);
const patch = await readFile(join(root, 'cordis.patch.yml'), 'utf8');
assert.match(patch, /name: dsh-academic-web-proxy\s*$/m);
assert.doesNotMatch(patch, /name: dsh-builtin-browser/);
const files = [join(root, 'client.js')];
for (const area of ['src','electron']) for (const file of await readdir(join(root, area))) if (/\.[cm]?js$/.test(file)) files.push(join(root, area, file));
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `Syntax check failed: ${file}`);
}
console.log(`Checked manifest, bundle and ${files.length} JavaScript files.`);

async function checkBlankWindow() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('ELECTRON_RUNTIME_UNSUPPORTED');
  const { createElectronRuntimeResolver } = await import('../src/electron-runtime.js');
  const { createElectronHost } = await import('../src/electron-host.js');
  const host = createElectronHost({ resolveRuntime: createElectronRuntimeResolver({ cacheDirectory: join(root, '.cache', 'blank-window-runtime') }) });
  const id = randomUUID(), controller = new AbortController(), effects = [];
  const exec = { agent: { id, session: { id }, ctx: {
    fiber: { assertActive() { controller.signal.throwIfAborted(); } },
    effect(setup) { const dispose = setup(); effects.push(dispose); return dispose; }
  } }, signal: controller.signal };
  const interrupt = () => controller.abort();
  process.once('SIGINT', interrupt);
  try {
    const state = await host.ensure(exec, 'electron');
    if (state.status !== 'connected') throw new Error(state.code ?? 'ELECTRON_WINDOW_NOT_READY');
    const isOriginalBlank = async () => {
      const identity = await host.act(exec, 'electron', 'identity', {});
      return identity.sessionId === state.sessionId && identity.empty === true && identity.url === null;
    };
    if (!await isOriginalBlank()) throw new Error('ELECTRON_BLANK_WINDOW_NOT_CONFIRMED');
    console.log('Task IPC is ready. The blank window will close in five seconds; no site will be opened.');
    await delay(5000, undefined, { signal: controller.signal });
    if (!await isOriginalBlank()) throw new Error('ELECTRON_BLANK_WINDOW_NOT_CONFIRMED');
  } finally {
    process.removeListener('SIGINT', interrupt);
    controller.abort();
    await host.dispose();
    for (const dispose of effects.reverse()) dispose();
  }
}

if (args.length) {
  try {
    await checkBlankWindow();
    console.log('PASS: the bundled process returned the same blank task-window identity. This is not a login or download test.');
  } catch (error) {
    const code = String(error?.code ?? error?.message ?? '');
    console.error(`Blank window check failed: ${/^ELECTRON_[A-Z_]{1,80}$/.test(code) ? code : 'WINDOW_NOT_CONFIRMED'}. No browser fallback or retry.`);
    process.exitCode = 1;
  }
}
