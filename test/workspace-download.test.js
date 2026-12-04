import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, rmdir, writeFile, readFile, readdir, rename, symlink, link, lstat, unlink, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { prepareWorkspaceDownload } from '../src/workspace-download.js';

const testRoot = fileURLToPath(new URL('./tmp/', import.meta.url));
const paper = { title: 'Safe synthetic research collection study', author: 'Example Author', doi: '10.1234/workspace-test', year: '2026', platform: 'Example' };
async function pdf(metadata = paper) {
  const document = await PDFDocument.create();
  document.addPage();
  if (metadata.title) document.setTitle(metadata.title);
  if (metadata.author) document.setAuthor(metadata.author);
  if (metadata.doi) document.setSubject(`doi:${metadata.doi}`);
  return Buffer.from(await document.save());
}
async function fixture(context, overrides = {}) {
  await mkdir(testRoot, { recursive: true });
  const root = await mkdtemp(join(testRoot, 'workspace-collection-'));
  const workspace = join(root, 'work');
  const staging = join(root, 'explicit-source');
  await mkdir(workspace); await mkdir(staging);
  let clock = 0;
  const state = { active: true, current: true, mode: 'workspace-write', cwd: workspace, root: workspace, policyId: 'task-a', resolveHook: null, waitHook: null, policyCalls: [] };
  const controller = new AbortController();
  const session = { id: 'task-a', header: { cwd: workspace } };
  const services = {
    workingDirectory: { ensure: async (agent, signal) => { assert.equal(agent.session, session); signal.throwIfAborted(); return state.cwd; }, get: current => { assert.equal(current, session); return state.cwd; } },
    sandboxPolicy: { resolve: request => { state.policyCalls.push(request); return { mode: state.mode, workspaceRoot: state.root, sessionId: state.policyId }; } },
    fs: {
      processPathFromHostPath: path => path,
      resolve: async (path, options) => { await state.resolveHook?.(path, options); return { path }; },
      processPath: target => target.path,
      contains: (parent, child) => { const offset = relative(parent.path, child.path); return offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset); },
      listDir: async (target, signal) => { signal.throwIfAborted(); return (await readdir(target.path)).map(name => ({ name })); },
      readBytes: async (target, signal, maxBytes) => { signal.throwIfAborted(); const bytes = await readFile(target.path); assert.ok(bytes.length <= maxBytes); return bytes; },
    },
  };
  const agent = { id: 'task-a', session, ctx: { get: name => services[name], fiber: { assertActive: () => { if (!state.active) throw new Error('disposed'); } } } };
  const exec = { agent, signal: controller.signal };
  const settings = { enabled: true, autoDownloadFolder: 'download_reference', downloadDirectory: staging, renameEnabled: false, namingFields: ['title', 'year', 'platform'], ...overrides };
  const handles = [];
  const junctions = [];
  const options = { now: () => clock, isCurrent: () => state.current,
    wait: async (milliseconds, signal) => { signal.throwIfAborted(); clock += milliseconds; await state.waitHook?.(clock); } };
  const prepare = async (metadata = paper, extra = {}) => {
    const handle = await prepareWorkspaceDownload({}, exec, settings, metadata, { ...options, ...extra });
    handles.push(handle); return handle;
  };
  context.after(async () => {
    for (const handle of handles) { handle.cancel(); await handle.collect(); }
    const offset = relative(testRoot, root);
    assert.ok(offset && offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset));
    for (const path of junctions) {
      const offset = relative(root, path);
      assert.ok(offset && offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset));
      if (process.platform === 'win32') await rmdir(path);
      else if ((await lstat(path)).isSymbolicLink()) await unlink(path);
    }
    await rm(root, { recursive: true, force: true });
  });
  return { root, workspace, staging, destination: join(workspace, 'download_reference'), settings, state, exec, services, controller, prepare, junctions, advance: amount => { clock += amount; },
    async save(name = 'paper.pdf', metadata = paper, target = staging) { const bytes = await pdf(metadata); await writeFile(join(target, name), bytes); return bytes; } };
}

test('copies a unique stable identity-matched PDF without changing its source', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  assert.equal(handle.ready, true);
  assert.equal(handle.receipt.status, 'prepared');
  const bytes = await environment.save();
  const sourceBefore = await lstat(join(environment.staging, 'paper.pdf'));
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.disposition, 'copied');
  assert.equal(receipt.nativeDownloadConfirmed, false);
  assert.equal(receipt.identityVerified, true);
  assert.equal(receipt.originalPreserved, true);
  assert.equal(receipt.relativePath, 'download_reference/paper.pdf');
  assert.match(receipt.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(await readFile(join(environment.destination, 'paper.pdf')), bytes);
  assert.deepEqual(await readFile(join(environment.staging, 'paper.pdf')), bytes);
  assert.equal((await lstat(join(environment.staging, 'paper.pdf'))).mtimeMs, sourceBefore.mtimeMs);
  assert.deepEqual(await readdir(environment.destination), ['paper.pdf']);
  assert.ok(environment.state.policyCalls.every(request => request.session === environment.exec.agent.session && !('mode' in request)));
  assert.doesNotMatch(JSON.stringify(receipt), /explicit-source|workspace-collection-/);
});

test('without configured staging observes only the explicit workspace destination', async context => {
  const environment = await fixture(context, { downloadDirectory: '' });
  const handle = await environment.prepare();
  assert.equal(handle.receipt.sourceMode, 'workspace');
  const bytes = await environment.save('locally-saved.pdf', paper, environment.destination);
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.disposition, 'already-in-workspace');
  assert.deepEqual(await readFile(join(environment.destination, 'locally-saved.pdf')), bytes);
  assert.deepEqual(await readdir(environment.destination), ['locally-saved.pdf']);
});

test('missing staging never guesses another local folder', async context => {
  const environment = await fixture(context, { downloadDirectory: '' });
  const handle = await environment.prepare();
  await environment.save();
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'not-saved');
  assert.equal(receipt.saved, false);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('pre-click files, replaced baseline names and renamed baseline inodes remain excluded', async context => {
  const environment = await fixture(context);
  await environment.save('old.pdf');
  await environment.save('in-progress.pdf.crdownload');
  const handle = await environment.prepare();
  await rename(join(environment.staging, 'old.pdf'), join(environment.staging, 'new-name.pdf'));
  await environment.save('old.pdf');
  await rename(join(environment.staging, 'in-progress.pdf.crdownload'), join(environment.staging, 'in-progress.pdf'));
  assert.equal((await handle.collect()).status, 'not-saved');
  assert.deepEqual(await readdir(environment.destination), []);
});

test('a temporary file must disappear and its final PDF must become stable', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save('paper.pdf.crdownload');
  environment.state.waitHook = async clock => {
    if (clock === 400) await rename(join(environment.staging, 'paper.pdf.crdownload'), join(environment.staging, 'paper.pdf'));
  };
  assert.equal((await handle.collect()).status, 'saved');
});

test('stale partial and mismatched PDFs never become saved receipts', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await writeFile(join(environment.staging, 'partial.pdf'), '%PDF-1.7\ntruncated not a document');
  await environment.save('other.pdf', { ...paper, doi: '10.1234/other' });
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'not-saved');
  assert.equal(receipt.saved, false);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('multiple identity-matching new PDFs are ambiguous even if their bytes match', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save('first.pdf'); await environment.save('second.pdf');
  assert.equal((await handle.collect()).status, 'ambiguous');
  assert.deepEqual(await readdir(environment.destination), []);
});

test('selected naming fields affect only the new copy and collisions never overwrite', async context => {
  const environment = await fixture(context, { renameEnabled: true });
  await mkdir(environment.destination);
  const filename = `${paper.title}_2026_Example.pdf`;
  await writeFile(join(environment.destination, filename), 'existing original');
  const handle = await environment.prepare();
  const bytes = await environment.save();
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.filename, `${paper.title}_2026_Example (1).pdf`);
  assert.equal(await readFile(join(environment.destination, filename), 'utf8'), 'existing original');
  assert.deepEqual(await readFile(join(environment.staging, 'paper.pdf')), bytes);
});

test('same-source concurrent tasks cannot collect the same local download', async context => {
  const environment = await fixture(context);
  const first = await environment.prepare();
  const second = await environment.prepare();
  assert.equal(first.ready, true);
  assert.equal(second.ready, false);
  assert.equal(second.receipt.status, 'busy');
  first.cancel();
  const third = await environment.prepare();
  assert.equal(third.ready, true);
});

test('collect is one-shot and concurrent callers share the same result', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  const first = handle.collect();
  assert.equal(handle.collect(), first);
  assert.equal((await first).status, 'saved');
  assert.deepEqual(await readdir(environment.destination), ['paper.pdf']);
});

test('read-only, missing task services and mismatched sessions fail before directory creation', async context => {
  for (const mode of ['read-only', 'unknown', 'missing', 'mismatched']) {
    const environment = await fixture(context);
    if (mode === 'missing') delete environment.services.sandboxPolicy;
    else if (mode === 'mismatched') environment.state.policyId = 'another-task';
    else environment.state.mode = mode;
    const handle = await environment.prepare();
    assert.equal(handle.ready, false, mode);
    assert.equal(handle.receipt.saved, false);
    assert.deepEqual(await readdir(environment.workspace), []);
  }
});

test('missing cancellation and local filesystem mapping fail closed', async context => {
  const environment = await fixture(context);
  const signal = environment.exec.signal;
  delete environment.exec.signal;
  assert.equal((await environment.prepare()).receipt.status, 'task-unavailable');
  environment.exec.signal = signal;
  environment.services.fs.processPathFromHostPath = () => undefined;
  assert.equal((await environment.prepare()).receipt.status, 'nonlocal-filesystem');
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('unsafe relative destinations cannot leave the working directory', async context => {
  const environment = await fixture(context);
  for (const folder of ['../escape', '/absolute', 'C:\\outside', '\\\\server\\share', 'refs/../../outside', 'refs/name:stream', '.hidden']) {
    environment.settings.autoDownloadFolder = folder;
    const handle = await environment.prepare();
    assert.equal(handle.ready, false, folder);
    assert.equal(handle.receipt.saved, false);
  }
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('symlinked destination ancestors and explicit sources are rejected', async context => {
  const environment = await fixture(context);
  await symlink(environment.staging, environment.destination, process.platform === 'win32' ? 'junction' : 'dir');
  environment.junctions.push(environment.destination);
  assert.equal((await environment.prepare()).ready, false);
  environment.settings.autoDownloadFolder = 'another';
  environment.settings.downloadDirectory = environment.destination;
  assert.equal((await environment.prepare()).ready, false);
});

test('hardlinked new files are ignored while originals remain', async context => {
  const environment = await fixture(context);
  await environment.save('original.pdf', paper, environment.workspace);
  const handle = await environment.prepare();
  await link(join(environment.workspace, 'original.pdf'), join(environment.staging, 'hardlinked.pdf'));
  assert.equal((await handle.collect()).status, 'not-saved');
  assert.deepEqual(await readdir(environment.destination), []);
  assert.ok((await lstat(join(environment.workspace, 'original.pdf'))).isFile());
});

test('cancellation or changed settings during observation stops without copying', async context => {
  for (const kind of ['signal', 'settings', 'workspace', 'policy', 'task', 'disposed']) {
    const environment = await fixture(context);
    const handle = await environment.prepare();
    await environment.save();
    environment.state.waitHook = async () => {
      if (kind === 'signal') environment.controller.abort();
      if (kind === 'settings') environment.state.current = false;
      if (kind === 'workspace') environment.state.cwd = environment.staging;
      if (kind === 'policy') environment.state.mode = 'read-only';
      if (kind === 'task') environment.exec.agent = { ...environment.exec.agent, id: 'task-b' };
      if (kind === 'disposed') environment.state.active = false;
    };
    const receipt = await handle.collect();
    assert.equal(receipt.saved, false, kind);
    assert.deepEqual(await readdir(environment.destination), [], kind);
    assert.ok((await lstat(join(environment.staging, 'paper.pdf'))).isFile());
  }
});

test('directory replacement during observation fails closed', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  let swapped = false;
  environment.state.waitHook = async () => {
    if (swapped) return;
    swapped = true;
    await rename(environment.destination, `${environment.destination}-old`);
    await mkdir(environment.destination);
  };
  assert.equal((await handle.collect()).status, 'directory-changed');
  assert.deepEqual(await readdir(environment.destination), []);
});

test('changing source bytes resets stability before parsing or copying', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  environment.state.waitHook = async clock => {
    if (clock === 1800) await environment.save('paper.pdf', { ...paper, title: 'A completely different synthetic article' });
  };
  assert.equal((await handle.collect()).status, 'not-saved');
  assert.deepEqual(await readdir(environment.destination), []);
});

test('missing meaningful identity refuses preparation and never creates a destination', async context => {
  const environment = await fixture(context);
  for (const metadata of [{}, { title: 'Introduction' }, { title: 'short' }, { doi: 'not-a-doi' }]) {
    const handle = await environment.prepare(metadata);
    assert.equal(handle.ready, false);
    assert.equal(handle.receipt.status, 'insufficient-metadata');
  }
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('viewer-only preparation expires without claiming a local save', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  assert.equal(handle.ready, true);
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'not-saved');
  assert.equal(receipt.saved, false);
  assert.equal(handle.ready, false);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('policy revoked during an awaited capability read prevents the next filesystem mutation', async context => {
  const environment = await fixture(context);
  let calls = 0;
  environment.state.resolveHook = async () => { if (++calls === 2) environment.state.mode = 'read-only'; };
  const handle = await environment.prepare();
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.status, 'policy-changed');
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('cancellation while staging cleans only the owned temporary file', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  const bytes = await environment.save();
  environment.state.resolveHook = async () => {
    if ((await readdir(environment.destination)).some(name => name.startsWith('.academic-copy-'))) environment.controller.abort();
  };
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'cancelled');
  assert.deepEqual(await readdir(environment.destination), []);
  assert.deepEqual(await readFile(join(environment.staging, 'paper.pdf')), bytes);
});

test('revoked policy during staging retains residue rather than deleting without permission', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  environment.state.resolveHook = async () => {
    if ((await readdir(environment.destination)).some(name => name.startsWith('.academic-copy-'))) environment.state.mode = 'read-only';
  };
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'policy-changed');
  assert.equal(receipt.saved, false);
  assert.equal(receipt.cleanupRequired, true);
  const names = await readdir(environment.destination);
  assert.equal(names.length, 1);
  assert.match(names[0], /^\.academic-copy-.*\.tmp$/);
});

test('too many new candidates fail without parsing or copying any file', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  for (let index = 0; index < 9; index++) await environment.save(`paper-${index}.pdf`);
  assert.equal((await handle.collect()).status, 'too-many-files');
  assert.deepEqual(await readdir(environment.destination), []);
});

test('a delayed native click cannot start collection after the fixed lifetime', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  environment.advance(12_001);
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'expired');
  assert.equal(receipt.saved, false);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('a replaced staging entry is never published or removed as if owned', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  const bytes = await environment.save();
  let replaced = '';
  environment.state.resolveHook = async () => {
    if (replaced) return;
    const name = (await readdir(environment.destination)).find(name => name.startsWith('.academic-copy-'));
    if (!name) return;
    const path = join(environment.destination, name);
    if (!(await lstat(path)).size) return;
    replaced = path;
    await rename(path, `${path}.owned`);
    await writeFile(path, 'foreign replacement');
  };
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'file-changed');
  assert.equal(receipt.saved, false);
  assert.equal(receipt.cleanupRequired, true);
  assert.equal(await readFile(replaced, 'utf8'), 'foreign replacement');
  assert.deepEqual(await readFile(join(environment.staging, 'paper.pdf')), bytes);
  assert.equal((await readdir(environment.destination)).some(name => /\.pdf$/i.test(name)), false);
});

test('an explicitly disabled automatic collection never creates directories', async context => {
  const environment = await fixture(context, { autoDownloadEnabled: false });
  const handle = await environment.prepare();
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.status, 'disabled');
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('a filesystem listing refusal has no direct filesystem fallback', async context => {
  const environment = await fixture(context);
  let calls = 0;
  environment.services.fs.listDir = async () => { calls++; throw new Error('synthetic read denied'); };
  const handle = await environment.prepare();
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.saved, false);
  assert.equal(calls, 1);
  assert.deepEqual(await readdir(environment.staging), []);
});

test('a filesystem binary read refusal never falls back to a Node content read or copy', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  await environment.save();
  let calls = 0;
  environment.services.fs.readBytes = async () => { calls++; throw new Error('synthetic content denied'); };
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'collection-unavailable');
  assert.equal(receipt.saved, false);
  assert.equal(calls, 1);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('workspace collection verifies the exact bytes admitted by the task, not a separate path read', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare();
  const selected = await environment.save();
  environment.services.fs.readBytes = async () => Buffer.alloc(selected.length);
  assert.equal((await handle.collect()).saved, false);
  assert.deepEqual(await readdir(environment.destination), []);
  assert.deepEqual(await readFile(join(environment.staging, 'paper.pdf')), selected);
});

test('missing filesystem binary-read support refuses collection rather than using Node directly', async context => {
  const environment = await fixture(context);
  delete environment.services.fs.readBytes;
  assert.equal((await environment.prepare()).receipt.status, 'services-unavailable');
  assert.deepEqual(await readdir(environment.workspace), []);
});

test('empty naming selection preserves the safe original basename without adding fields', async context => {
  const environment = await fixture(context, { renameEnabled: true, namingFields: [] });
  const handle = await environment.prepare();
  await environment.save('original.pdf');
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.filename, 'original.pdf');
  assert.deepEqual(receipt.missingFields, []);
});

test('all selected metadata missing preserves the safe original and records missing fields', async context => {
  const environment = await fixture(context, { renameEnabled: true, namingFields: ['venue'] });
  const handle = await environment.prepare();
  await environment.save('original.pdf');
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.filename, 'original.pdf');
  assert.deepEqual(receipt.missingFields, ['venue']);
});

test('managed preparation owns a private workspace directory without exposing its absolute path', async context => {
  const environment = await fixture(context, { downloadDirectory: 'not-a-local-path' });
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(handle.ready, true);
  assert.equal(dirname(handle.stagingDirectory), environment.destination);
  assert.match(basename(handle.stagingDirectory), /^\.academic-electron-[a-f0-9-]{36}$/);
  assert.equal(Object.getOwnPropertyDescriptor(handle, 'stagingDirectory').enumerable, false);
  assert.equal(handle.receipt.sourceMode, 'managed-electron');
  assert.equal(handle.receipt.method, 'managed-staging');
  assert.equal(handle.receipt.nativeDownloadConfirmed, false);
  assert.doesNotMatch(JSON.stringify(handle), /workspace-collection-|academic-electron-/);
  assert.deepEqual(await readdir(handle.stagingDirectory), []);
  if (process.platform !== 'win32') assert.equal((await lstat(handle.stagingDirectory)).mode & 0o777, 0o700);
  assert.equal(await handle.admit(), true);
  assert.equal(await handle.cleanup(), true);
  assert.equal(await handle.cleanup(), true);
  assert.equal(await handle.admit(), false);
  assert.deepEqual(await readdir(environment.destination), []);
});

test('managed collection copies only its admitted document and reports a temporary original honestly', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  await environment.save('unrelated.pdf', paper, environment.destination);
  await environment.save('outside.pdf');
  const bytes = await environment.save('document.pdf', paper, handle.stagingDirectory);
  const receipt = await handle.collect();
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.saved, true);
  assert.equal(receipt.originalPreserved, false);
  assert.equal(receipt.nativeDownloadConfirmed, false);
  assert.equal(receipt.identityVerified, true);
  assert.equal(receipt.relativePath, 'download_reference/document.pdf');
  assert.deepEqual(await readFile(join(environment.destination, 'document.pdf')), bytes);
  assert.deepEqual(await readFile(join(handle.stagingDirectory, 'document.pdf')), bytes);
  assert.equal(await handle.cleanup(), true);
  assert.deepEqual((await readdir(environment.destination)).sort(), ['document.pdf', 'unrelated.pdf']);
  assert.deepEqual(await readdir(environment.staging), ['outside.pdf']);
});

test('managed mode never lists or collects configured or other workspace downloads', async context => {
  const environment = await fixture(context);
  const listed = [];
  const original = environment.services.fs.listDir;
  environment.services.fs.listDir = async (...args) => { listed.push(args[0].path); return original(...args); };
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  await environment.save('document.pdf');
  await environment.save('document.pdf', paper, environment.destination);
  assert.equal((await handle.collect()).status, 'not-saved');
  assert.ok(listed.every(path => path === handle.stagingDirectory));
  assert.equal(await handle.cleanup(), true);
  assert.deepEqual(await readdir(environment.destination), ['document.pdf']);
});

test('managed collection cannot skip empty staging admission or silently adopt preexisting files', async context => {
  for (const admit of [false, true]) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    await environment.save('document.pdf', paper, handle.stagingDirectory);
    if (admit) assert.equal(await handle.admit(), false);
    const receipt = await handle.collect();
    assert.equal(receipt.status, 'not-admitted');
    assert.equal(receipt.saved, false);
    assert.equal(await handle.cleanup(), true);
    assert.deepEqual(await readdir(environment.destination), []);
  }
});

test('managed filenames use a safe suggestion with collision protection and no added naming fields', async context => {
  const environment = await fixture(context, { renameEnabled: false, namingFields: ['title'] });
  await mkdir(environment.destination);
  await writeFile(join(environment.destination, '原始 Paper.pdf'), 'existing');
  const handle = await environment.prepare(paper, { managedElectron: true, suggestedName: () => '原始 Paper.pdf' });
  assert.equal(await handle.admit(), true);
  await environment.save('document.pdf', paper, handle.stagingDirectory);
  const receipt = await handle.collect();
  assert.equal(receipt.filename, '原始 Paper (1).pdf');
  assert.deepEqual(receipt.missingFields, []);
  assert.equal(await readFile(join(environment.destination, '原始 Paper.pdf'), 'utf8'), 'existing');
  assert.equal(await handle.cleanup(), true);
});

test('unsafe or absent native filename suggestions fall back to the fixed PDF basename', async context => {
  for (const suggested of ['../escape.pdf', 'C:\\private.pdf', 'bad.exe', '.hidden.pdf', 'CON.pdf', {}, undefined]) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true, suggestedName: () => suggested });
    assert.equal(await handle.admit(), true);
    await environment.save('document.pdf', paper, handle.stagingDirectory);
    assert.equal((await handle.collect()).filename, 'document.pdf');
    assert.equal(await handle.cleanup(), true);
  }
});

test('managed renaming uses selected metadata while an empty selection keeps the safe suggestion', async context => {
  for (const fields of [['title', 'year'], []]) {
    const environment = await fixture(context, { renameEnabled: true, namingFields: fields });
    const handle = await environment.prepare(paper, { managedElectron: true, suggestedName: () => 'download.pdf' });
    assert.equal(await handle.admit(), true);
    await environment.save('document.pdf', paper, handle.stagingDirectory);
    assert.equal((await handle.collect()).filename, fields.length ? `${paper.title}_2026.pdf` : 'download.pdf');
    assert.equal(await handle.cleanup(), true);
  }
});

test('managed staging rejects unknown names and refuses to remove any neighboring content', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  const bytes = await environment.save('document.pdf', paper, handle.stagingDirectory);
  await writeFile(join(handle.stagingDirectory, 'unrelated.txt'), 'foreign');
  assert.equal((await handle.collect()).status, 'unexpected-staging');
  assert.equal(await handle.cleanup(), false);
  assert.equal(handle.receipt.cleanupRequired, true);
  assert.deepEqual(await readFile(join(handle.stagingDirectory, 'document.pdf')), bytes);
  assert.equal(await readFile(join(handle.stagingDirectory, 'unrelated.txt'), 'utf8'), 'foreign');
});

test('managed temporary files are collected only after disappearance and can be cleaned after cancellation', async context => {
  for (const complete of [true, false]) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    assert.equal(await handle.admit(), true);
    await environment.save('document.pdf.crdownload', paper, handle.stagingDirectory);
    if (complete) {
      environment.state.waitHook = async clock => {
        if (clock === 400) await rename(join(handle.stagingDirectory, 'document.pdf.crdownload'), join(handle.stagingDirectory, 'document.pdf'));
      };
      assert.equal((await handle.collect()).status, 'saved');
    } else handle.cancel();
    assert.equal(await handle.cleanup(), true);
    assert.equal((await readdir(environment.destination)).some(name => name.startsWith('.academic-electron-')), false);
  }
});

test('managed mismatched or invalid PDFs never become saved files', async context => {
  for (const content of ['invalid', 'contradictory']) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    assert.equal(await handle.admit(), true);
    if (content === 'invalid') await writeFile(join(handle.stagingDirectory, 'document.pdf'), '%PDF-1.7\ninvalid synthetic bytes');
    else await environment.save('document.pdf', { ...paper, doi: '10.1234/another-paper' }, handle.stagingDirectory);
    const receipt = await handle.collect();
    assert.equal(receipt.status, 'not-saved');
    assert.equal(receipt.saved, false);
    assert.equal(await handle.cleanup(), true);
    assert.deepEqual(await readdir(environment.destination), []);
  }
});

test('managed cleanup refuses hardlinks and preserves the original file', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  const bytes = await environment.save('owned-original.pdf', paper, environment.workspace);
  await link(join(environment.workspace, 'owned-original.pdf'), join(handle.stagingDirectory, 'document.pdf'));
  assert.equal((await handle.collect()).status, 'unsafe-staging');
  assert.equal(await handle.cleanup(), false);
  assert.deepEqual(await readFile(join(environment.workspace, 'owned-original.pdf')), bytes);
  assert.equal((await lstat(join(handle.stagingDirectory, 'document.pdf'))).nlink, 2);
});

test('managed cleanup does not unlink a replacement for the observed native document', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  await environment.save('document.pdf', paper, handle.stagingDirectory);
  assert.equal((await handle.collect()).status, 'saved');
  await rename(join(handle.stagingDirectory, 'document.pdf'), join(environment.workspace, 'native-original.pdf'));
  await writeFile(join(handle.stagingDirectory, 'document.pdf'), 'foreign replacement');
  assert.equal(await handle.cleanup(), false);
  assert.equal(await readFile(join(handle.stagingDirectory, 'document.pdf'), 'utf8'), 'foreign replacement');
  assert.ok((await lstat(join(environment.workspace, 'native-original.pdf'))).isFile());
});

test('managed admission and cleanup reject changed permission, task, service and workspace identities', async context => {
  for (const kind of ['policy', 'task', 'session', 'context', 'signal', 'filesystem', 'workspace', 'disposed']) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    if (kind === 'policy') environment.state.mode = 'read-only';
    if (kind === 'task') { environment.exec.agent.id = 'changed'; environment.exec.agent.session.id = 'changed'; environment.state.policyId = 'changed'; }
    if (kind === 'session') environment.exec.agent.session = { id: environment.exec.agent.id };
    if (kind === 'context') environment.exec.agent.ctx = { ...environment.exec.agent.ctx };
    if (kind === 'signal') environment.exec.signal = new AbortController().signal;
    if (kind === 'filesystem') environment.services.fs = { ...environment.services.fs };
    if (kind === 'workspace') environment.state.cwd = environment.staging;
    if (kind === 'disposed') environment.state.active = false;
    assert.equal(await handle.admit(), false, kind);
    assert.equal(await handle.cleanup(), false, kind);
    assert.ok((await lstat(handle.stagingDirectory)).isDirectory(), kind);
  }
});

test('replacing the managed staging directory or its parent never authorizes another inode', async context => {
  for (const parent of [false, true]) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    const selected = parent ? environment.destination : handle.stagingDirectory;
    await rename(selected, `${selected}.owned`);
    await mkdir(selected);
    if (parent) await mkdir(handle.stagingDirectory);
    await writeFile(join(handle.stagingDirectory, 'foreign.txt'), 'foreign');
    assert.equal(await handle.admit(), false);
    assert.equal(await handle.cleanup(), false);
    assert.equal(await readFile(join(handle.stagingDirectory, 'foreign.txt'), 'utf8'), 'foreign');
  }
});

test('a managed directory replaced by a symlink is neither read nor removed', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  await rename(handle.stagingDirectory, `${handle.stagingDirectory}.owned`);
  await symlink(environment.staging, handle.stagingDirectory, process.platform === 'win32' ? 'junction' : 'dir');
  environment.junctions.push(handle.stagingDirectory);
  await environment.save('document.pdf');
  assert.equal(await handle.admit(), false);
  assert.equal(await handle.cleanup(), false);
  assert.equal(await realpath(handle.stagingDirectory), await realpath(environment.staging));
  assert.deepEqual(await readdir(environment.staging), ['document.pdf']);
});

test('managed prepare failure reclaims only its verified empty private directory', async context => {
  const environment = await fixture(context);
  const original = environment.services.fs.listDir;
  let failed = false;
  environment.services.fs.listDir = async (...args) => {
    if (!failed) { failed = true; throw new Error('synthetic one-shot list failure'); }
    return original(...args);
  };
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.saved, false);
  assert.equal(handle.receipt.cleanupRequired, undefined);
  assert.deepEqual(await readdir(environment.destination), []);
  assert.equal(await handle.cleanup(), true);
});

test('permission revoked after private staging creation leaves it untouched for manual cleanup', async context => {
  const environment = await fixture(context);
  const original = environment.services.fs.listDir;
  environment.services.fs.listDir = async (...args) => {
    const entries = await original(...args);
    environment.state.mode = 'read-only';
    return entries;
  };
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.cleanupRequired, true);
  assert.ok((await lstat(handle.stagingDirectory)).isDirectory());
  assert.equal(await handle.cleanup(), false);
});

test('managed collection and cleanup preserve scoped filesystem refusals without fallback', async context => {
  const environment = await fixture(context);
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(await handle.admit(), true);
  const bytes = await environment.save('document.pdf', paper, handle.stagingDirectory);
  environment.services.fs.readBytes = async () => { throw new Error('synthetic binary denial'); };
  assert.equal((await handle.collect()).status, 'collection-unavailable');
  environment.services.fs.listDir = async () => { throw new Error('synthetic listing denial'); };
  assert.equal(await handle.cleanup(), false);
  assert.deepEqual(await readFile(join(handle.stagingDirectory, 'document.pdf')), bytes);
  assert.equal((await readdir(environment.destination)).filter(name => /\.pdf$/i.test(name)).length, 0);
});

test('managed preparations serialize the shared destination and cleanup is idempotent', async context => {
  const environment = await fixture(context);
  const first = await environment.prepare(paper, { managedElectron: true });
  const second = await environment.prepare(paper, { managedElectron: true });
  assert.equal(second.receipt.status, 'busy');
  assert.equal(second.stagingDirectory, undefined);
  assert.equal(await first.admit(), true);
  await environment.save('document.pdf', paper, first.stagingDirectory);
  const collecting = first.collect();
  const cleaning = first.cleanup();
  assert.equal(first.cleanup(), cleaning);
  assert.equal(await cleaning, true);
  assert.equal((await collecting).saved, false);
  const third = await environment.prepare(paper, { managedElectron: true });
  assert.equal(third.ready, true);
  assert.notEqual(third.stagingDirectory, first.stagingDirectory);
  assert.equal(await third.cleanup(), true);
});

test('managed lifetime permits native waiting but refuses late admission after its fixed deadline', async context => {
  for (const elapsed of [12_001, 30_001]) {
    const environment = await fixture(context);
    const handle = await environment.prepare(paper, { managedElectron: true });
    environment.advance(elapsed);
    assert.equal(await handle.admit(), elapsed < 30_000);
    if (elapsed < 30_000) {
      await environment.save('document.pdf', paper, handle.stagingDirectory);
      assert.equal((await handle.collect()).status, 'saved');
    }
    assert.equal(await handle.cleanup(), true);
  }
});

test('managed read-only preparation creates no destination or private transaction directory', async context => {
  const environment = await fixture(context);
  environment.state.mode = 'read-only';
  const handle = await environment.prepare(paper, { managedElectron: true });
  assert.equal(handle.ready, false);
  assert.equal(handle.receipt.status, 'policy-denied');
  assert.equal(handle.stagingDirectory, undefined);
  assert.equal(await handle.admit(), false);
  assert.equal(await handle.cleanup(), true);
  assert.deepEqual(await readdir(environment.workspace), []);
});
