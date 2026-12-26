import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, realpath, readdir, open, link, unlink } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildPaperFilename } from './filename.js';
import { matchPaper } from './download-monitor.js';
import { identifyPdfBytes } from './pdf-identity.js';

const cap = 64 * 1024 * 1024;
const signature = stat => `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
const stamp = stat => `${stat.dev}:${stat.ino}`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const within = (root, child) => { const rel = path.relative(root, child); return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep); };
const identicalPath = (left, right) => typeof left === 'string' && typeof right === 'string' && path.isAbsolute(left) && path.isAbsolute(right) && path.relative(left, right) === '';
const reject = () => { throw new Error('workspace-not-verified'); };
const unsaved = reason => ({ saved: false, status: 'manual-save', reason });
export function validFolder(folder) {
  if (typeof folder !== 'string' || folder.length > 360 || !folder.trim() || folder !== folder.trim()) return false;
  const parts = folder.split(/[\\/]/u);
  return parts.length <= 12 && parts.every(part => part && part.length <= 120 && !part.startsWith('.') && !/[ .]$/u.test(part)
    && !/[<>:"|?*\p{Cc}\p{Cf}]/u.test(part) && !/^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com\d|lpt\d)(?:\.|$)/iu.test(part.normalize('NFKC')));
}

async function directory(pathname) {
  if (!path.isAbsolute(pathname) || /^[\\/]{2}/u.test(pathname) || !identicalPath(await realpath(pathname), pathname)) reject();
  for (let part = pathname;; part = path.dirname(part)) {
    const stat = await lstat(part);
    if (!stat.isDirectory() || stat.isSymbolicLink()) reject();
    if (path.dirname(part) === part) break;
  }
  return stamp(await lstat(pathname, { bigint: true }));
}

export async function prepareWorkspaceSave(ctx, exec, settings, paper, current, timing = {}) {
  const { agent } = exec, session = agent?.session;
  let signal = exec.signal;
  const backend = ctx.fs;
  let root, destination, source, rootMark, destMark, sourceMark;
  const check = () => {
    signal.throwIfAborted(); agent?.ctx?.fiber?.assertActive?.();
    const policy = ctx.sandboxPolicy?.resolve({ session });
    if (!session?.id || session !== agent.session || !current() || policy?.sessionId !== session.id || !['workspace-write', 'danger-full-access'].includes(policy.mode)
        || !identicalPath(ctx.workingDirectory?.get(session), root) || !within(policy.workspaceRoot, root) || !identicalPath(backend?.processPathFromHostPath(root), root)) reject();
  };
  const mapped = async (file, base, mustContain = true) => {
    check();
    if (!identicalPath(backend.processPathFromHostPath(file), file)) reject();
    const target = await backend.resolve(file, { signal });
    if (!identicalPath(backend.processPath(target), file) || mustContain && !backend.contains(await backend.resolve(base, { signal }), target)) reject();
    check(); return target;
  };
  const locations = async (targetOnly = false) => {
    check();
    if (rootMark !== await directory(root) || destMark !== await directory(destination)) reject();
    await mapped(destination, root);
    if (!targetOnly) { if (sourceMark !== await directory(source)) reject(); await mapped(source, source); }
    check();
  };
  const entries = async base => {
    const names = await readdir(base);
    if (names.length > 10000) reject();
    return names;
  };
  try {
    if (!settings.enabled || !settings.autoDownloadEnabled || !validFolder(settings.autoDownloadFolder) || !paper?.articleEvidence || !backend?.readBytes) reject();
    root = await ctx.workingDirectory.ensure(agent, signal); check(); rootMark = await directory(root);
    destination = root;
    for (const component of settings.autoDownloadFolder.split(/[\\/]/u)) {
      const parent = destination, mark = await directory(parent);
      destination = path.join(parent, component);
      await mapped(destination, root); check();
      if (mark !== await directory(parent)) reject();
      try { await mkdir(destination, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      await directory(destination);
    }
    source = settings.downloadDirectory || destination;
    destMark = await directory(destination); sourceMark = await directory(source);
    await locations();
    const folders = identicalPath(source, destination) ? [destination] : [destination, source];
    const prior = new Map();
    for (const base of folders) {
      const names = await entries(base);
      prior.set(base, new Set(names.flatMap(name => [name.toLowerCase(), name.replace(/\.(?:crdownload|part)$/iu, '').toLowerCase()])));
    }
    async function candidate(targetOnly) {
      await locations(targetOnly); const fresh = []; let partial = false;
      for (const base of targetOnly ? [destination] : folders) {
        const names = await entries(base), lower = new Set(names.map(name => name.toLowerCase()));
        if (names.some(name => /\.pdf\.(?:crdownload|part)$/iu.test(name) && !prior.get(base).has(name.toLowerCase()) && !prior.get(base).has(name.replace(/\.(?:crdownload|part)$/iu, '').toLowerCase()))) partial = true;
        for (const name of names) {
          const key = name.toLowerCase();
          if (!key.endsWith('.pdf') || name.startsWith('.') || prior.get(base).has(key)) continue;
          if (lower.has(key + '.crdownload') || lower.has(key + '.part')) return { partial: true };
          const file = path.join(base, name), stat = await lstat(file, { bigint: true });
          if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n) reject();
          if (stat.size > BigInt(cap)) throw new Error('pdf-too-large');
          if (stat.size < 16n) return { partial: true };
          fresh.push({ base, name, file, sig: signature(stat) });
        }
      }
      if (fresh.length > 1) throw new Error('ambiguous-new-files');
      return { item: fresh[0], partial };
    }
    async function publish(item, bytes, targetOnly) {
      const digest = hash(bytes);
      const targetResult = async (out, sig) => {
        await locations(targetOnly); const before = await lstat(out, { bigint: true });
        if (!before.isFile() || before.nlink !== 1n || sig !== signature(before)) reject();
        const confirmed = await backend.readBytes(await mapped(out, destination), signal, cap);
        await locations(targetOnly);
        if (hash(confirmed) !== digest || signature(await lstat(out, { bigint: true })) !== sig) reject();
        check(); return { status: 'saved', saved: true, relativePath: path.relative(root, out).split(path.sep).join('/'), bytes: bytes.length, sha256: digest };
      };
      if (item.base === destination) return targetResult(item.file, item.sig);
      if (targetOnly) reject();
      const original = buildPaperFilename({ title: item.name.slice(0, -4) }, ['title']).filename || 'article.pdf';
      const preferred = (settings.renameEnabled && buildPaperFilename(paper, settings.namingFields).filename) || original;
      const temp = path.join(destination, `.paper-${randomUUID()}.tmp`);
      await mapped(temp, destination); await locations(); check();
      const handle = await open(temp, 'wx', 0o600);
      const owned = stamp(await handle.stat({ bigint: true })); let staged = true;
      const removeStage = async () => {
        if (destMark !== await directory(destination) || stamp(await lstat(temp, { bigint: true })) !== owned) reject();
        await unlink(temp); staged = false;
      };
      try {
        check(); await handle.writeFile(bytes); await handle.sync();
        for (let index = 0; index < 1000; index++) {
          const name = index ? `${preferred.slice(0, -4)} (${index}).pdf` : preferred;
          const out = path.join(destination, name); await locations(); await mapped(out, destination);
          if (signature(await lstat(item.file, { bigint: true })) !== item.sig || stamp(await lstat(temp, { bigint: true })) !== owned) reject();
          check();
          try { await link(temp, out); } catch (error) { if (error.code === 'EEXIST') continue; throw error; }
          await removeStage();
          const final = await lstat(out, { bigint: true }); if (stamp(final) !== owned) reject();
          return await targetResult(out, signature(final));
        }
        return unsaved('name-collision');
      } finally { await handle.close(); if (staged) await removeStage().catch(() => {}); }
    }
    let used = false, busy = false, finished = false;
    async function observe(next, targetOnly) {
      if (busy || finished || (!targetOnly && used)) return unsaved('already-observed');
      if (next?.agent !== agent || next.agent.session !== session || !next.signal) return unsaved('task-changed');
      busy = true; used = true; signal = next.signal;
      try {
        const start = Date.now(), normal = timing.timeout ?? 13000;
        let deadline = start + (targetOnly ? (timing.confirmTimeout ?? 5500) : normal), last = '', since = 0, unfinished = false;
        while (Date.now() <= deadline) {
          const { item, partial } = await candidate(targetOnly); const token = item && !partial ? `${item.file}\n${item.sig}` : '';
          unfinished = Boolean(item || partial);
          if (!targetOnly && (partial || token && last && token !== last)) deadline = start + Math.max(normal, timing.inProgressTimeout ?? 45000);
          if (token && token === last && Date.now() - since >= (timing.stable ?? 2000)) {
            const raw = await backend.readBytes(await mapped(item.file, item.base), signal, cap), bytes = Buffer.from(raw);
            if (signature(await lstat(item.file, { bigint: true })) !== item.sig) return unsaved('file-changed');
            const identity = await identifyPdfBytes(bytes);
            if (!identity.title && !identity.doi) return unsaved('paper-identity-missing');
            if (!matchPaper(identity, [paper])) return unsaved('paper-not-matched');
            const after = await candidate(targetOnly); if (after.partial || after.item?.file !== item.file || after.item.sig !== item.sig) return unsaved('file-changed');
            const receipt = await publish(item, bytes, targetOnly); finished = receipt.saved === true; return receipt;
          }
          if (token !== last) { last = token; since = Date.now(); }
          await delay(timing.poll ?? 350, undefined, { signal });
        }
        return unsaved(unfinished ? 'pdf-incomplete' : 'no-completed-matching-file');
      } catch (error) {
        signal.throwIfAborted();
        if (error.code === 'PDF_INVALID') return unsaved('pdf-invalid');
        if (error.code === 'PDF_ENCRYPTED') return unsaved('pdf-encrypted');
        return unsaved(['ambiguous-new-files', 'pdf-too-large'].includes(error.message) ? error.message : 'file-not-verified');
      }
      finally { busy = false; }
    }
    return { ready: true, collect: () => observe(exec, false), recheck: next => observe(next, true) };
  } catch { signal.throwIfAborted(); return { ready: false, ...unsaved('workspace-or-download-folder-unavailable') }; }
}
