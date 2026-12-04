import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm, rmdir } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '45.6.1';
const ARCHIVE_SHA256 = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d';
const MANIFEST_SHA256 = 'd7d70cbddadc461ad0709327092b8d91cb1085d0bf52e5bfd4e1327b97517482';
const ASSETS = fileURLToPath(new URL('../runtime/', import.meta.url));
const errors = Object.freeze({
  UNSUPPORTED: 'The bundled Electron runtime supports Windows x64 only.',
  CANCELLED: 'Electron runtime preparation was cancelled.',
  ASSET_MISSING: 'The bundled Electron runtime assets are incomplete.',
  INTEGRITY: 'The bundled Electron runtime failed integrity verification.',
  CACHE_UNAVAILABLE: 'The private Electron runtime cache is unavailable or unsafe.',
  BUSY: 'Another Electron runtime preparation is in progress.',
  EXTRACTOR_UNAVAILABLE: 'The exact bundled-runtime extractor could not be loaded.',
  EXTRACTION_FAILED: 'The verified Electron archive could not be extracted.',
});
const failure = key => Object.assign(new Error(errors[key]), { code: `ELECTRON_RUNTIME_${key}` });
const requireValue = (value, key = 'INTEGRITY') => { if (!value) throw failure(key); };
const checkSignal = signal => { if (signal?.aborted) throw failure('CANCELLED'); };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const canonical = value => process.platform === 'win32' ? resolve(value).toLowerCase() : resolve(value);
const samePath = (left, right) => canonical(left) === canonical(right);
const sameFile = (left, right) => ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs', 'nlink'].every(key => left[key] === right[key]);
const isInside = (root, target) => { const part = relative(root, target); return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part); };
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const safeRelative = value => typeof value === 'string' && value.length > 0 && value.length < 240
  && !/[\\:\x00-\x1f\x7f]/u.test(value) && !value.startsWith('/')
  && value.split('/').every(part => part && part !== '.' && part !== '..' && !/[. ]$/u.test(part)
    && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(part));

async function directoryChain(directory, create = false) {
  requireValue(isAbsolute(directory) && !/^[\\/]{2}/u.test(directory), 'CACHE_UNAVAILABLE');
  const absolute = resolve(directory), root = parse(absolute).root;
  let current = root, created = false;
  for (const segment of ['', ...relative(root, absolute).split(sep).filter(Boolean)]) {
    if (segment) current = join(current, segment);
    let info;
    try { info = await lstat(current); }
    catch (error) {
      if (error.code !== 'ENOENT' || !create) throw failure('CACHE_UNAVAILABLE');
      try { await mkdir(current, { mode: 0o700 }); created = samePath(current, absolute); }
      catch (error) { if (error.code !== 'EEXIST') throw failure('CACHE_UNAVAILABLE'); }
      info = await lstat(current);
    }
    requireValue(info.isDirectory() && !info.isSymbolicLink() && samePath(await realpath(current), current), 'CACHE_UNAVAILABLE');
  }
  return created;
}

async function checkedFile(path, { size, expected, signal, singleLink = true, content = false, sink, missing = 'INTEGRITY' } = {}) {
  checkSignal(signal);
  let handle;
  try {
    const before = await lstat(path);
    requireValue(before.isFile() && !before.isSymbolicLink() && (!singleLink || before.nlink === 1));
    requireValue(samePath(await realpath(path), path));
    if (size !== undefined) requireValue(before.size === size);
    handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    requireValue(sameFile(before, await handle.stat()));
    const hash = createHash('sha256'), chunks = [], buffer = Buffer.alloc(1024 * 1024);
    let position = 0;
    while (position < before.size) {
      checkSignal(signal);
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, before.size - position), position);
      requireValue(bytesRead > 0);
      const chunk = buffer.subarray(0, bytesRead); hash.update(chunk);
      if (content) chunks.push(Buffer.from(chunk));
      if (sink) await sink(chunk);
      position += bytesRead;
    }
    requireValue(sameFile(before, await handle.stat()) && sameFile(before, await lstat(path)));
    const actual = hash.digest('hex');
    if (expected) requireValue(actual === expected);
    checkSignal(signal);
    return content ? Buffer.concat(chunks) : actual;
  } catch (error) {
    if (error.code?.startsWith('ELECTRON_RUNTIME_')) throw error;
    throw failure(error.code === 'ENOENT' ? missing : 'INTEGRITY');
  } finally { await handle?.close(); }
}

async function readManifest(runtimeDirectory, expectedHash, archiveHash, signal) {
  await directoryChain(runtimeDirectory);
  const file = join(runtimeDirectory, 'electron-win32-x64.json');
  let info;
  try { info = await lstat(file); } catch { throw failure('ASSET_MISSING'); }
  requireValue(info.size > 0 && info.size <= 1024 * 1024);
  const bytes = await checkedFile(file, { size: info.size, expected: expectedHash, signal, content: true, singleLink: false, missing: 'ASSET_MISSING' });
  let manifest;
  try { manifest = JSON.parse(bytes); } catch { throw failure('INTEGRITY'); }
  requireValue(manifest.format === 1 && manifest.electronVersion === VERSION && manifest.platform === 'win32' && manifest.arch === 'x64' && manifest.executable === 'electron.exe');
  requireValue(manifest.archive?.sha256 === archiveHash && Number.isSafeInteger(manifest.archive.bytes) && manifest.archive.bytes > 0 && manifest.archive.bytes < 250 * 1024 * 1024);
  requireValue(Array.isArray(manifest.parts) && manifest.parts.length > 0 && manifest.parts.length <= 16);
  requireValue(Array.isArray(manifest.files) && manifest.files.length > 0 && manifest.files.length <= 2000);
  const parts = new Set(), files = new Set();
  for (const part of manifest.parts) {
    requireValue(safeRelative(part.file) && !part.file.includes('/') && !parts.has(part.file.toLowerCase()) && digest(part.sha256));
    requireValue(Number.isSafeInteger(part.bytes) && part.bytes > 0 && part.bytes < 25000000); parts.add(part.file.toLowerCase());
  }
  requireValue(manifest.parts.reduce((total, part) => total + part.bytes, 0) === manifest.archive.bytes);
  for (const file of manifest.files) {
    requireValue(safeRelative(file.path) && digest(file.sha256) && !files.has(file.path.toLowerCase()));
    requireValue(Number.isSafeInteger(file.bytes) && file.bytes >= 0 && file.bytes <= 700 * 1024 * 1024); files.add(file.path.toLowerCase());
  }
  requireValue(['electron.exe', 'version', 'LICENSE', 'LICENSES.chromium.html'].every(name => files.has(name.toLowerCase())));
  requireValue(manifest.files.reduce((total, file) => total + file.bytes, 0) < 1024 * 1024 * 1024);
  return manifest;
}

async function validateTree(directory, manifest, signal) {
  await directoryChain(directory);
  const expected = new Map(manifest.files.map(file => [file.path, file]));
  const directories = new Set();
  for (const name of expected.keys()) { const components = name.split('/'); for (let index = 1; index < components.length; index++) directories.add(components.slice(0, index).join('/')); }
  const visit = async current => {
    checkSignal(signal);
    for (const name of await readdir(current)) {
      const target = join(current, name), key = relative(directory, target).split(sep).join('/');
      requireValue(isInside(directory, target));
      const info = await lstat(target); requireValue(!info.isSymbolicLink());
      if (info.isDirectory()) { requireValue(directories.delete(key)); await directoryChain(target); await visit(target); }
      else {
        const file = expected.get(key); requireValue(file && info.isFile() && info.nlink === 1);
        await checkedFile(target, { size: file.bytes, expected: file.sha256, signal }); expected.delete(key);
      }
    }
  };
  await visit(directory); requireValue(expected.size === 0 && directories.size === 0);
  requireValue((await readFile(join(directory, 'version'), 'utf8')).trim() === VERSION);
  checkSignal(signal);
  return join(directory, manifest.executable);
}

async function ensureCache(directory, owner, signal) {
  const created = await directoryChain(directory, true);
  const marker = join(directory, '.owner.json');
  const expected = Buffer.from(`${JSON.stringify({ format: 1, owner })}\n`);
  if (created) {
    let handle;
    try { handle = await open(marker, 'wx', 0o600); await handle.writeFile(expected); await handle.sync(); }
    catch { throw failure('CACHE_UNAVAILABLE'); }
    finally { await handle?.close(); }
  }
  try { await checkedFile(marker, { size: expected.length, expected: sha256(expected), signal }); }
  catch (error) { if (error.code === 'ELECTRON_RUNTIME_CANCELLED') throw error; throw failure('CACHE_UNAVAILABLE'); }
  if (process.platform !== 'win32') {
    const info = await lstat(directory); requireValue(info.uid === process.getuid?.() && (info.mode & 0o077) === 0, 'CACHE_UNAVAILABLE');
  }
}

async function removeStage(stage, info, cache) {
  if (!stage) return;
  requireValue(dirname(stage) === cache && isInside(cache, stage), 'CACHE_UNAVAILABLE');
  await directoryChain(cache);
  const actual = await lstat(stage);
  requireValue(actual.isDirectory() && !actual.isSymbolicLink() && actual.ino === info.ino && actual.dev === info.dev, 'CACHE_UNAVAILABLE');
  await rm(stage, { recursive: true, force: true, maxRetries: 0 });
}

export function createElectronRuntimeResolver({ runtimeDirectory = ASSETS, cacheDirectory, manifestSha256 = MANIFEST_SHA256,
  archiveSha256 = ARCHIVE_SHA256, platform = process.platform, arch = process.arch, owner, extract } = {}) {
  let busy = false;
  return async function resolveRuntime({ signal } = {}) {
    if (platform !== 'win32' || arch !== 'x64') throw failure('UNSUPPORTED');
    checkSignal(signal); if (busy) throw failure('BUSY'); busy = true;
    let stage, stageInfo, lock, lockInfo, cache;
    try {
      const account = userInfo();
      cache = resolve(cacheDirectory ?? join(account.homedir, 'AppData', 'Local', 'dsh-academic-web-proxy', 'electron-runtime'));
      const principal = owner ?? sha256(JSON.stringify([account.uid, account.username, account.homedir]));
      requireValue(digest(principal) && digest(manifestSha256) && digest(archiveSha256), 'CACHE_UNAVAILABLE');
      const manifest = await readManifest(resolve(runtimeDirectory), manifestSha256, archiveSha256, signal);
      await ensureCache(cache, principal, signal); checkSignal(signal);
      const directoryName = `${VERSION}-win32-x64-${archiveSha256.slice(0, 16)}`;
      const destination = join(cache, directoryName);
      lock = join(cache, `.${directoryName}.lock`);
      try { await mkdir(lock, { mode: 0o700 }); }
      catch (error) { lock = undefined; throw failure(error.code === 'EEXIST' ? 'BUSY' : 'CACHE_UNAVAILABLE'); }
      lockInfo = await lstat(lock); await directoryChain(lock);
      let exists = false;
      try { await lstat(destination); exists = true; } catch (error) { if (error.code !== 'ENOENT') throw failure('CACHE_UNAVAILABLE'); }
      if (exists) return await validateTree(destination, manifest, signal);
      stage = await mkdtemp(join(cache, `.${directoryName}-stage-`)); stageInfo = await lstat(stage);
      await directoryChain(stage); checkSignal(signal);
      const archivePath = join(stage, 'archive.zip'), content = join(stage, 'content');
      const target = await open(archivePath, 'wx', 0o600), combined = createHash('sha256');
      let position = 0;
      try {
        for (const part of manifest.parts) {
          await checkedFile(join(runtimeDirectory, part.file), { size: part.bytes, expected: part.sha256, signal, singleLink: false, missing: 'ASSET_MISSING',
            sink: async chunk => {
              combined.update(chunk);
              let written = 0;
              while (written < chunk.length) { const result = await target.write(chunk, written, chunk.length - written, position); requireValue(result.bytesWritten > 0); written += result.bytesWritten; position += result.bytesWritten; }
            } });
        }
        requireValue(position === manifest.archive.bytes && combined.digest('hex') === manifest.archive.sha256);
        await target.sync();
      } finally { await target.close(); }
      checkSignal(signal);
      let extractor = extract;
      if (!extractor) {
        try {
          requireValue(!process.env.NAPI_RS_NATIVE_LIBRARY_PATH && !process.env.NAPI_RS_FORCE_WASI, 'EXTRACTOR_UNAVAILABLE');
          const moduleUrl = import.meta.resolve('@electron-internal/extract-zip');
          const metadata = JSON.parse(await readFile(join(dirname(fileURLToPath(moduleUrl)), 'package.json'), 'utf8'));
          requireValue(metadata.name === '@electron-internal/extract-zip' && metadata.version === '1.0.1', 'EXTRACTOR_UNAVAILABLE');
          extractor = (await import(moduleUrl)).extract;
        }
        catch { throw failure('EXTRACTOR_UNAVAILABLE'); }
      }
      requireValue(typeof extractor === 'function', 'EXTRACTOR_UNAVAILABLE');
      await mkdir(content, { mode: 0o700 });
      try { await extractor(archivePath, { dir: content }); }
      catch { checkSignal(signal); throw failure('EXTRACTION_FAILED'); }
      checkSignal(signal); await validateTree(content, manifest, signal);
      await directoryChain(cache); await directoryChain(stage); checkSignal(signal);
      await rename(content, destination);
      return await validateTree(destination, manifest, signal);
    } catch (error) {
      if (error.code?.startsWith('ELECTRON_RUNTIME_')) throw error;
      throw failure('CACHE_UNAVAILABLE');
    } finally {
      try { if (stage) await removeStage(stage, stageInfo, cache); }
      catch { throw failure('CACHE_UNAVAILABLE'); }
      finally {
        try {
          if (lock && lockInfo) {
            await directoryChain(cache); const info = await lstat(lock);
            requireValue(info.isDirectory() && !info.isSymbolicLink() && info.ino === lockInfo.ino && info.dev === lockInfo.dev, 'CACHE_UNAVAILABLE');
            await rmdir(lock);
          }
        } catch { throw failure('CACHE_UNAVAILABLE'); }
        finally { busy = false; }
      }
    }
  };
}

const resolver = createElectronRuntimeResolver();
export async function resolveElectronRuntime({ signal } = {}) { return resolver({ signal }); }
