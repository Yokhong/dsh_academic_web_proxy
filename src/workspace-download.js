import { constants } from 'node:fs';
import { lstat, realpath, mkdir, open, link, unlink, rmdir } from 'node:fs/promises';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { normalizeAutoDownloadFolder } from './settings.js';
import { buildPaperFilename } from './filename.js';
import { parsePdfIdentityBytes } from './pdf-identity.js';
import { matchPaper } from './download-monitor.js';

const LIMITS = Object.freeze({ lifetimeMs: 12_000, stableMs: 2000, intervalMs: 200, maxBytes: 64 * 1024 * 1024, entries: 1000, candidates: 8 });
const leases = new Map();
const leaseKey = path => process.platform === 'win32' ? path.toLowerCase() : path;
const text = value => typeof value === 'string' ? value.normalize('NFKC').trim().slice(0, 4096) : '';
const inode = stat => `${stat.dev}:${stat.ino}`;
const signature = stat => `${inode(stat)}:${stat.mode}:${stat.nlink}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
const regular = stat => stat?.isFile() && !stat.isSymbolicLink() && stat.nlink === 1n;
const within = (parent, path) => { const offset = relative(parent, path); return !isAbsolute(offset) && offset !== '..' && !offset.startsWith(`..${sep}`); };
const temporaryTarget = name => /\.pdf\.(?:crdownload|part)$/i.test(name) ? name.replace(/\.(?:crdownload|part)$/i, '') : null;
const localPath = path => typeof path === 'string' && path.length <= 4096 && isAbsolute(path) && !/[\u0000-\u001f]/u.test(path) && !/^[\\/]{2}/u.test(path);
const failure = status => { const error = new Error(status); error.status = status; throw error; };
const safeName = name => name && !name.startsWith('.') && Buffer.byteLength(name, 'utf8') <= 200
  && !/[<>:"/\\|?*\p{Cc}\p{Cf}\p{Cs}]/u.test(name) && !/[ .]$/u.test(name)
  && !/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|COM[0-9]|LPT[0-9])(?:\.|$)/iu.test(name);

async function inspectDirectory(path, pinned) {
  const absolute = resolve(path);
  const root = parse(absolute).root;
  let current = root;
  for (const part of ['', ...relative(root, absolute).split(sep).filter(Boolean)]) {
    if (part) current = join(current, part);
    const stat = await lstat(current, { bigint: true });
    if (!stat.isDirectory() || stat.isSymbolicLink()) failure('unsafe-path');
    const previous = pinned.get(current);
    if (previous && previous !== inode(stat)) failure('directory-changed');
    pinned.set(current, inode(stat));
  }
  if (resolve(await realpath(absolute)) !== absolute) failure('unsafe-path');
}

function taskServices(exec) {
  const agent = exec?.agent;
  const session = agent?.session;
  const scope = agent?.ctx;
  if (typeof agent?.id !== 'string' || !agent.id || session?.id !== agent.id
      || typeof scope?.get !== 'function' || typeof scope?.fiber?.assertActive !== 'function'
      || typeof exec.signal?.throwIfAborted !== 'function') failure('task-unavailable');
  const directory = scope.get('workingDirectory');
  const policy = scope.get('sandboxPolicy');
  const filesystem = scope.get('fs');
  if (typeof directory?.ensure !== 'function' || typeof directory?.get !== 'function'
      || typeof policy?.resolve !== 'function' || typeof filesystem?.resolve !== 'function'
      || typeof filesystem?.processPathFromHostPath !== 'function' || typeof filesystem?.processPath !== 'function'
      || typeof filesystem?.contains !== 'function' || typeof filesystem?.listDir !== 'function'
      || typeof filesystem?.readBytes !== 'function') failure('services-unavailable');
  return { agent, session, scope, directory, policy, filesystem };
}

export async function prepareWorkspaceDownload(ctx, exec, settings, metadata, options = {}) {
  void ctx;
  const managed = options.managedElectron === true;
  const lifetimeMs = managed ? 30_000 : LIMITS.lifetimeMs;
  let receipt = { status: 'unavailable', saved: false, method: managed ? 'managed-staging' : 'local-observation', nativeDownloadConfirmed: false };
  let ready = false;
  let collection;
  let timer;
  let cancelled = false;
  let expired = false;
  let stagingDirectory;
  let stagingIdentity;
  let stagingRemoved = false;
  let cleanupManaged;
  let cleanupPromise;
  let cleanupRequested = false;
  let cleanupSignal;
  let admitted = false;
  const managedFiles = new Map();
  const controller = new AbortController();
  const acquired = [];
  const owner = Symbol('workspace-download');
  const now = options.now ?? (() => performance.now());
  const wait = options.wait ?? ((milliseconds, signal) => sleep(milliseconds, undefined, { signal }));
  const started = now();
  const pinned = new Map();
  const release = () => {
    clearTimeout(timer);
    for (const directory of acquired) if (leases.get(directory) === owner) leases.delete(directory);
    ready = false;
  };
  const finish = (status, extra = {}) => (receipt = { ...receipt, status, ...extra });
  const cancel = () => {
    if (!ready) return;
    cancelled = true;
    controller.abort();
    if (!collection) { finish('cancelled'); release(); }
  };
  const handle = { get ready() { return ready; }, get receipt() { return { ...receipt }; }, cancel,
    collect: () => collection ?? Promise.resolve({ ...receipt }) };
  if (managed) {
    Object.defineProperty(handle, 'stagingDirectory', { get: () => stagingDirectory });
    handle.admit = async () => false;
    handle.cleanup = () => cleanupPromise ??= (async () => {
      cleanupRequested = true;
      cancel();
      await collection;
      if (!stagingDirectory) return true;
      const cleaned = await cleanupManaged?.() === true;
      if (!cleaned) finish(receipt.status, { cleanupRequired: true });
      return cleaned;
    })();
  }
  try {
    if (settings?.enabled !== true || settings.autoDownloadEnabled === false) failure('disabled');
    const folder = normalizeAutoDownloadFolder(settings?.autoDownloadFolder ?? 'download_reference');
    const paper = Object.fromEntries(['title', 'author', 'year', 'venue', 'platform', 'doi'].map(key => [key, text(metadata?.[key])]));
    paper.doi = paper.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase();
    if (!/^10\.\d{4,9}\/[^\s]+$/u.test(paper.doi)) paper.doi = '';
    if (!matchPaper(paper, [paper])) failure('insufficient-metadata');
    const services = taskServices(exec);
    const { agent, session, scope, directory, policy, filesystem } = services;
    const agentId = agent.id;
    const taskSignal = exec.signal;
    const signal = AbortSignal.any([exec.signal, controller.signal]);
    timer = setTimeout(() => {
      expired = true;
      controller.abort();
      if (!collection) { finish('expired'); release(); }
    }, Math.max(1, lifetimeMs - (now() - started)));
    timer.unref?.();
    let workspace;
    let policyKey;
    const check = (cleanup = false) => {
      if (!cleanup && (cancelled || cleanupRequested || exec.signal.aborted || options.isCurrent && options.isCurrent() !== true)) failure('cancelled');
      if (!cleanup && (expired || now() - started >= lifetimeMs)) failure('expired');
      if (!cleanup) signal.throwIfAborted();
      else cleanupSignal?.throwIfAborted();
      scope.fiber.assertActive();
      if (exec.agent !== agent || agent.session !== session || agent.id !== agentId || session.id !== agentId || agent.ctx !== scope || exec.signal !== taskSignal
          || scope.get('workingDirectory') !== directory || scope.get('sandboxPolicy') !== policy
          || scope.get('fs') !== filesystem) failure('task-changed');
      if (workspace !== undefined && directory.get(session) !== workspace) failure('workspace-changed');
      if (policyKey !== undefined) {
        const current = policy.resolve({ session });
        if (JSON.stringify([current?.mode, current?.workspaceRoot && resolve(current.workspaceRoot), current?.sessionId]) !== policyKey) failure('policy-changed');
      }
    };
    check();
    workspace = await directory.ensure(agent, signal);
    check();
    if (!localPath(workspace) || resolve(workspace) !== workspace) failure('workspace-unavailable');
    const destination = resolve(workspace, ...folder.split('/'));
    if (!within(workspace, destination) || workspace === destination) failure('unsafe-path');
    const sourceSetting = managed ? '' : settings?.downloadDirectory ?? '';
    if (typeof sourceSetting !== 'string' || sourceSetting && !localPath(sourceSetting)) failure('unsafe-source');
    let source = sourceSetting ? resolve(sourceSetting) : destination;
    const directories = managed ? [] : [...new Set([destination, source])];
    const policySnapshot = policy.resolve({ session });
    if (!['workspace-write', 'danger-full-access'].includes(policySnapshot?.mode)) failure('policy-denied');
    if (policySnapshot.sessionId !== session.id || !localPath(policySnapshot.workspaceRoot)) failure('policy-unavailable');
    policyKey = JSON.stringify([policySnapshot.mode, resolve(policySnapshot.workspaceRoot), policySnapshot.sessionId]);
    const mapped = async (path, cleanup = false) => {
      check(cleanup);
      if (filesystem.processPathFromHostPath(path) !== path) failure('nonlocal-filesystem');
      const target = await filesystem.resolve(path, { cwd: workspace, ...(cleanup ? { signal: cleanupSignal } : { signal }) });
      check(cleanup);
      if (filesystem.processPath(target) !== path) failure('unsafe-path');
      return target;
    };
    const entriesOf = async (path, cleanup = false) => {
      const entries = await filesystem.listDir(await mapped(path, cleanup), cleanup ? cleanupSignal ?? new AbortController().signal : signal);
      check(cleanup);
      if (!Array.isArray(entries) || entries.length > LIMITS.entries) failure('directory-too-large');
      if (entries.some(entry => typeof entry?.name !== 'string' || !entry.name || entry.name === '.'
          || entry.name === '..' || /[\\/\u0000]/u.test(entry.name))) failure('unsafe-path');
      return entries;
    };
    const readApproved = async candidate => {
      const bytes = await filesystem.readBytes(await mapped(candidate.path), signal, LIMITS.maxBytes);
      check();
      if (!(bytes instanceof Uint8Array) || bytes.length !== Number(candidate.stat.size) || bytes.length > LIMITS.maxBytes) failure('file-changed');
      return Buffer.from(bytes);
    };
    const authorize = async (cleanup = false) => {
      check(cleanup);
      if (directory.get(session) !== workspace) failure('workspace-changed');
      const current = policy.resolve({ session });
      if (JSON.stringify([current?.mode, current?.workspaceRoot && resolve(current.workspaceRoot), current?.sessionId]) !== policyKey) failure('policy-changed');
      const workspaceTarget = await mapped(workspace, cleanup);
      const destinationTarget = await mapped(destination, cleanup);
      if (filesystem.contains(workspaceTarget, destinationTarget) !== true) failure('policy-denied');
      if (current.mode === 'workspace-write') {
        const rootTarget = await mapped(resolve(current.workspaceRoot), cleanup);
        if (filesystem.contains(rootTarget, workspaceTarget) !== true) failure('policy-denied');
      }
      check(cleanup);
    };
    const guard = async (cleanup = false) => {
      await authorize(cleanup);
      for (const [path, expected] of pinned) {
        const stat = await lstat(path, { bigint: true });
        if (!stat.isDirectory() || stat.isSymbolicLink() || inode(stat) !== expected) failure('directory-changed');
      }
      check(cleanup);
    };
    await authorize();
    await inspectDirectory(workspace, pinned);
    if (source !== destination) { await mapped(source); await inspectDirectory(source, pinned); }
    const leaseDirectories = managed ? [destination] : directories;
    for (const path of leaseDirectories) if (leases.has(leaseKey(path))) failure('busy');
    for (const path of leaseDirectories) { leases.set(leaseKey(path), owner); acquired.push(leaseKey(path)); }
    let current = workspace;
    for (const part of folder.split('/')) {
      current = join(current, part);
      await guard();
      try { await mkdir(current, { mode: 0o700 }); }
      catch (error) { if (error?.code !== 'EEXIST') throw error; }
      await inspectDirectory(current, pinned);
      check();
    }
    if (managed) {
      cleanupManaged = async () => {
        if (stagingRemoved) return true;
        if (!stagingIdentity) return false;
        cleanupSignal ??= AbortSignal.timeout(5000);
        try {
          await guard(true);
          const directoryStat = await lstat(stagingDirectory, { bigint: true });
          if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || inode(directoryStat) !== stagingIdentity) return false;
          const entries = await entriesOf(stagingDirectory, true);
          if (entries.some(entry => !['document.pdf', 'document.pdf.crdownload'].includes(entry.name))) return false;
          const known = [];
          for (const entry of entries) {
            const path = join(stagingDirectory, entry.name);
            const stat = await lstat(path, { bigint: true });
            if (!regular(stat) || stat.size > BigInt(LIMITS.maxBytes) || resolve(await realpath(path)) !== path) return false;
            if (managedFiles.has(entry.name) && managedFiles.get(entry.name) !== inode(stat)) return false;
            managedFiles.set(entry.name, inode(stat));
            known.push({ path, fingerprint: signature(stat) });
          }
          await guard(true);
          for (const entry of known) {
            await guard(true);
            const stat = await lstat(entry.path, { bigint: true });
            if (!regular(stat) || signature(stat) !== entry.fingerprint || resolve(await realpath(entry.path)) !== entry.path) return false;
            check(true);
            await unlink(entry.path);
          }
          if ((await entriesOf(stagingDirectory, true)).length) return false;
          await guard(true);
          check(true);
          await rmdir(stagingDirectory);
          stagingRemoved = true;
          return true;
        } catch { return false; }
      };
      const proposedDirectory = join(destination, `.academic-electron-${randomUUID()}`);
      await mapped(proposedDirectory);
      await guard();
      await mkdir(proposedDirectory, { mode: 0o700 });
      stagingDirectory = proposedDirectory;
      const created = await lstat(stagingDirectory, { bigint: true });
      if (!created.isDirectory() || created.isSymbolicLink()) failure('unsafe-path');
      stagingIdentity = inode(created);
      await inspectDirectory(stagingDirectory, pinned);
      source = stagingDirectory;
      directories.push(source);
      leases.set(leaseKey(source), owner);
      acquired.push(leaseKey(source));
      handle.admit = async () => {
        admitted = false;
        if (!ready || collection || cleanupRequested) return false;
        try {
          await guard();
          if ((await entriesOf(stagingDirectory)).length) return false;
          await guard();
          admitted = true;
          return true;
        } catch { return false; }
      };
    }
    const baselines = new Map();
    const baselineInodes = new Set();
    for (const path of directories) {
      await guard();
      const entries = await entriesOf(path);
      const names = new Set(entries.map(entry => entry.name));
      for (const entry of entries) {
        const target = temporaryTarget(entry.name);
        if (target) names.add(target);
        if (/\.pdf(?:\.(?:crdownload|part))?$/i.test(entry.name)) {
          const stat = await lstat(join(path, entry.name), { bigint: true }).catch(() => null);
          if (stat) baselineInodes.add(inode(stat));
        }
      }
      baselines.set(path, names);
    }
    await guard();
    receipt = { ...receipt, status: 'prepared', destinationDirectory: folder, sourceMode: managed ? 'managed-electron' : source === destination ? 'workspace' : 'configured-directory' };
    ready = true;
    const observed = new Map();
    const rejected = new Set();
    const observe = async () => {
      await guard();
      const candidates = [];
      const observation = [];
      let unsettled = false;
      let totalBytes = 0n;
      for (const path of directories) {
        const entries = await entriesOf(path);
        if (managed && entries.some(entry => !['document.pdf', 'document.pdf.crdownload'].includes(entry.name))) failure('unexpected-staging');
        const names = new Set(entries.map(entry => entry.name));
        for (const entry of entries) {
          if (managed) {
            const stat = await lstat(join(path, entry.name), { bigint: true });
            if (!regular(stat) || stat.size > BigInt(LIMITS.maxBytes)) failure('unsafe-staging');
            if (managedFiles.has(entry.name) && managedFiles.get(entry.name) !== inode(stat)) failure('file-changed');
            managedFiles.set(entry.name, inode(stat));
          }
          if (baselines.get(path).has(entry.name) || entry.name.startsWith('.')) continue;
          if (temporaryTarget(entry.name)) { unsettled = true; observation.push([path, entry.name, 'temporary']); continue; }
          if (!/\.pdf$/i.test(entry.name) || !safeName(entry.name)) continue;
          const file = join(path, entry.name);
          const stat = await lstat(file, { bigint: true }).catch(() => null);
          if (!regular(stat) || stat.size < 16n || stat.size > BigInt(LIMITS.maxBytes) || baselineInodes.has(inode(stat))) continue;
          totalBytes += stat.size;
          if (candidates.length >= LIMITS.candidates || totalBytes > BigInt(LIMITS.maxBytes * 2)) failure('too-many-files');
          const fingerprint = signature(stat);
          observation.push([path, entry.name, fingerprint]);
          if (names.has(`${entry.name}.crdownload`) || names.has(`${entry.name}.part`)) { unsettled = true; continue; }
          candidates.push({ path: file, name: entry.name, stat, fingerprint });
        }
      }
      check();
      return { candidates, unsettled, signature: JSON.stringify(observation.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))) };
    };
    const unchanged = async candidate => {
      await guard();
      const stat = await lstat(candidate.path, { bigint: true });
      if (!regular(stat) || signature(stat) !== candidate.fingerprint || resolve(await realpath(candidate.path)) !== candidate.path) failure('file-changed');
      check();
    };
    const copy = async (candidate, observation) => {
      let sourceHandle;
      let stagedHandle;
      let stagedPath;
      let stagedIdentity;
      let publishedPath;
      const cleanup = async path => {
        if (!path || !stagedIdentity) return;
        try {
          await guard(true);
          const stat = await lstat(path, { bigint: true });
          if (stat.isFile() && !stat.isSymbolicLink() && inode(stat) === stagedIdentity) await unlink(path);
          else finish(receipt.status, { cleanupRequired: true });
        } catch (error) { if (error?.code !== 'ENOENT') finish(receipt.status, { cleanupRequired: true }); }
      };
      try {
        await unchanged(candidate);
        sourceHandle = await open(candidate.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
        if (signature(await sourceHandle.stat({ bigint: true })) !== candidate.fingerprint) failure('file-changed');
        const bytes = await readApproved(candidate);
        if (createHash('sha256').update(bytes).digest('hex') !== candidate.sha256) failure('file-changed');
        if (signature(await sourceHandle.stat({ bigint: true })) !== candidate.fingerprint) failure('file-changed');
        await unchanged(candidate);
        if ((await observe()).signature !== observation.signature) failure('files-changed');
        let originalName = candidate.name;
        if (managed && typeof options.suggestedName === 'function') {
          let suggested;
          try { suggested = options.suggestedName(); } catch {}
          if (typeof suggested === 'string' && /\.pdf$/i.test(suggested) && safeName(suggested)) originalName = suggested.normalize('NFC');
        }
        const naming = settings.renameEnabled ? buildPaperFilename(paper, settings.namingFields) : { filename: originalName, missingFields: [] };
        if (!naming.filename && safeName(originalName)) naming.filename = originalName;
        if (!naming.filename || !safeName(naming.filename)) failure('missing-filename');
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const details = { saved: true, bytes: bytes.length, sha256, identityVerified: true, originalPreserved: !managed, missingFields: naming.missingFields };
        if (join(destination, naming.filename) === candidate.path) {
          await unchanged(candidate);
          return finish('saved', { ...details, filename: naming.filename, relativePath: `${folder}/${naming.filename}`, disposition: 'already-in-workspace' });
        }
        await guard();
        stagedPath = join(destination, `.academic-copy-${randomUUID()}.tmp`);
        stagedHandle = await open(stagedPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
        stagedIdentity = inode(await stagedHandle.stat({ bigint: true }));
        for (let offset = 0; offset < bytes.length;) {
          await guard();
          const written = await stagedHandle.write(bytes, offset, Math.min(1024 * 1024, bytes.length - offset), offset);
          if (!written.bytesWritten) failure('copy-failed');
          offset += written.bytesWritten;
        }
        await stagedHandle.sync();
        const stagedStat = await stagedHandle.stat({ bigint: true });
        if (!regular(stagedStat) || inode(stagedStat) !== stagedIdentity || stagedStat.size !== BigInt(bytes.length)) failure('file-changed');
        await stagedHandle.close(); stagedHandle = undefined;
        await unchanged(candidate);
        if ((await observe()).signature !== observation.signature) failure('files-changed');
        const stem = naming.filename.slice(0, -4);
        for (let suffix = 0; suffix <= 99; suffix++) {
          const filename = `${stem}${suffix ? ` (${suffix})` : ''}.pdf`;
          const target = join(destination, filename);
          await guard();
          const stagedEntry = await lstat(stagedPath, { bigint: true });
          if (!regular(stagedEntry) || signature(stagedEntry) !== signature(stagedStat)) failure('file-changed');
          check();
          try { await link(stagedPath, target); publishedPath = target; }
          catch (error) { if (error?.code === 'EEXIST') continue; throw error; }
          await unchanged(candidate);
          const output = await lstat(target, { bigint: true });
          if (!output.isFile() || output.isSymbolicLink() || inode(output) !== stagedIdentity || output.size !== BigInt(bytes.length)) failure('file-changed');
          const stagedNow = await lstat(stagedPath, { bigint: true });
          const publishedNow = await lstat(target, { bigint: true });
          if (stagedNow.isSymbolicLink() || publishedNow.isSymbolicLink() || inode(stagedNow) !== stagedIdentity
              || inode(publishedNow) !== stagedIdentity || stagedNow.nlink !== 2n || publishedNow.nlink !== 2n
              || stagedNow.size !== BigInt(bytes.length) || publishedNow.size !== BigInt(bytes.length)) failure('file-changed');
          check();
          await unlink(stagedPath); stagedPath = undefined;
          await unchanged(candidate);
          const finalOutput = await lstat(target, { bigint: true });
          if (!regular(finalOutput) || inode(finalOutput) !== stagedIdentity || finalOutput.size !== BigInt(bytes.length)
              || finalOutput.mtimeNs !== publishedNow.mtimeNs) failure('file-changed');
          const verified = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
          try {
            if (signature(finalOutput) !== signature(await verified.stat({ bigint: true }))) failure('file-changed');
            const digest = createHash('sha256');
            const chunk = Buffer.alloc(Math.min(1024 * 1024, bytes.length));
            for (let offset = 0; offset < bytes.length;) {
              check();
              const read = await verified.read(chunk, 0, Math.min(chunk.length, bytes.length - offset), offset);
              if (!read.bytesRead) failure('file-changed');
              digest.update(chunk.subarray(0, read.bytesRead));
              offset += read.bytesRead;
            }
            if (digest.digest('hex') !== sha256 || signature(finalOutput) !== signature(await verified.stat({ bigint: true }))) failure('file-changed');
          } finally { await verified.close(); }
          await unchanged(candidate);
          if (signature(finalOutput) !== signature(await lstat(target, { bigint: true }))) failure('file-changed');
          check();
          publishedPath = undefined;
          return finish('saved', { ...details, filename, relativePath: `${folder}/${filename}`, disposition: 'copied' });
        }
        failure('name-conflict');
      } finally {
        await stagedHandle?.close().catch(() => {});
        await sourceHandle?.close().catch(() => {});
        await cleanup(publishedPath);
        await cleanup(stagedPath);
      }
    };
    handle.collect = () => {
      if (collection) return collection;
      if (!ready) return Promise.resolve({ ...receipt });
      collection = (async () => {
        try {
          if (managed && !admitted) failure('not-admitted');
          for (;;) {
            const observation = await observe();
            const matches = [];
            let unsettled = observation.unsettled;
            for (const candidate of observation.candidates) {
              const previous = observed.get(candidate.path);
              if (!previous || previous.fingerprint !== candidate.fingerprint) observed.set(candidate.path, { fingerprint: candidate.fingerprint, since: now() });
              if (now() - observed.get(candidate.path).since < LIMITS.stableMs) { unsettled = true; continue; }
              const key = `${candidate.path}:${candidate.fingerprint}`;
              if (rejected.has(key)) continue;
              try {
                await unchanged(candidate);
                const approved = await readApproved(candidate);
                 const identity = await parsePdfIdentityBytes(approved, { maxBytes: LIMITS.maxBytes });
                await unchanged(candidate);
                if (matchPaper(identity, [paper])) matches.push({ ...candidate, sha256: createHash('sha256').update(approved).digest('hex') });
                else rejected.add(key);
              } catch (error) {
                if (error?.code?.startsWith('PDF_')) rejected.add(key);
                else throw error;
              }
            }
            if (matches.length > 1) failure('ambiguous');
            if (matches.length === 1 && !unsettled) return await copy(matches[0], observation);
             if (now() - started + LIMITS.intervalMs >= lifetimeMs) return finish('not-saved', { reason: 'No unique new stable matching PDF was observed; a viewer alone is not a saved file.' });
            await wait(LIMITS.intervalMs, signal);
            check();
          }
        } catch (error) {
          return finish(cancelled || exec.signal.aborted ? 'cancelled' : expired ? 'not-saved' : error.status ?? 'collection-unavailable');
        } finally { release(); }
      })();
      return collection;
    };
  } catch (error) {
    finish(exec?.signal?.aborted ? 'cancelled' : error.status ?? 'unavailable');
    if (managed && stagingDirectory && await cleanupManaged?.() !== true) finish(receipt.status, { cleanupRequired: true });
    release();
  }
  return handle;
}
