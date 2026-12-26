import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { DEFAULT_SETTINGS, SettingsStore, validateSettings } from '../src/settings.js';
import { prepareWorkspaceSave } from '../src/workspace-save.js';

const parent = fileURLToPath(new URL('./tmp/', import.meta.url));
const paper = { title: 'An illustrative comparison of numerical quadrature methods', doi: '10.1234/quadrature', articleEvidence: true };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(context) {
  await mkdir(parent, { recursive: true }); const root = await mkdtemp(path.join(parent, 'workspace-'));
  context.after(async () => { assert.equal(path.dirname(root), path.resolve(parent)); assert.ok(path.basename(root).startsWith('workspace-')); await rm(root, { recursive: true, force: true }); });
  const session = { id: 'test-session' }, control = new AbortController(), agent = { id: 'test-agent', session, ctx: { fiber: { assertActive() {} } } };
  const exec = { agent, signal: control.signal }, state = { mode: 'workspace-write', current: true };
  const ctx = { workingDirectory: { ensure: async () => root, get: () => root }, sandboxPolicy: { resolve: () => ({ mode: state.mode, sessionId: session.id, workspaceRoot: root }) }, fs: {
    processPathFromHostPath: value => value, resolve: async value => value, processPath: value => value,
    contains: (base, child) => base === child || child.startsWith(base + path.sep),
    async readBytes(file, signal, cap) { signal.throwIfAborted(); const bytes = await readFile(file); assert.ok(bytes.length <= cap); return bytes; },
  } };
  const prepare = (config = {}, timeout = 850, extra = {}) => prepareWorkspaceSave(ctx, exec, { ...DEFAULT_SETTINGS, ...config }, paper, () => state.current, { stable: 2, poll: 4, timeout, inProgressTimeout: timeout, confirmTimeout: 220, ...extra });
  return { root, ctx, state, control, exec, prepare, target: path.join(root, 'download_reference') };
}
async function pdf(metadata = paper) { const doc = await PDFDocument.create(); doc.addPage([100, 100]); doc.setTitle(metadata.title); doc.setSubject(metadata.doi); return Buffer.from(await doc.save()); }

test('slow native transfer completes without a manual prompt when new partial evidence exists', async context => {
  const environment = await fixture(context), bytes = await pdf();
  const handle = await environment.prepare({}, 170, { inProgressTimeout: 2200 });
  const final = path.join(environment.target, 'slow.pdf'), partial = final + '.crdownload';
  await writeFile(partial, bytes); const observing = handle.collect();
  await delay(350); await rename(partial, final); const receipt = await observing;
  assert.equal(receipt.saved, true); assert.equal(receipt.sha256, digest(bytes));
});
test('manual confirmation uses the same pre-click baseline and a fresh task call signal', async context => {
  const environment = await fixture(context), bytes = await pdf(); await mkdir(environment.target);
  await writeFile(path.join(environment.target, 'old.pdf'), bytes);
  const handle = await environment.prepare({}, 90); assert.equal((await handle.collect()).saved, false);
  environment.control.abort(); await writeFile(path.join(environment.target, 'manually-saved.pdf'), bytes);
  const next = { ...environment.exec, signal: new AbortController().signal };
  assert.equal((await handle.recheck({ ...next, agent: { ...next.agent } })).reason, 'task-changed');
  const receipt = await handle.recheck(next); assert.equal(receipt.relativePath, 'download_reference/manually-saved.pdf'); assert.equal(receipt.sha256, digest(bytes));
  assert.equal((await handle.recheck(next)).saved, false);
});
test('after a manual reply only the destination is verified; the optional source is never copied again', async context => {
  const environment = await fixture(context), source = path.join(environment.root, 'incoming'), bytes = await pdf();
  await mkdir(source); const handle = await environment.prepare({ downloadDirectory: source }, 80);
  assert.equal((await handle.collect()).saved, false); await writeFile(path.join(source, 'new.pdf'), bytes);
  assert.equal((await handle.recheck(environment.exec)).saved, false); assert.deepEqual(await readdir(environment.target), []);
  await writeFile(path.join(environment.target, 'other.pdf'), await pdf({ title: 'A completely different synthetic paper', doi: '10.1234/not-ours' }));
  assert.equal((await handle.recheck(environment.exec)).reason, 'paper-not-matched');
});

test('default folder is created on preparation and only stable matching bytes produce a receipt', async context => {
  const environment = await fixture(context), bytes = await pdf();
  const handle = await environment.prepare(); assert.equal(handle.ready, true);
  const file = path.join(environment.target, 'example-paper.pdf'); await writeFile(file, bytes);
  const receipt = await handle.collect(); assert.deepEqual(receipt, { saved: true, status: 'saved', relativePath: 'download_reference/example-paper.pdf', bytes: bytes.length, sha256: digest(bytes) });
  assert.deepEqual(await readFile(file), bytes); assert.equal((await handle.collect()).saved, false);
});
test('missing Info: manual recheck verifies a real new PDF, and a separate source uses the requested name', async context => {
  const doc = await PDFDocument.create({ updateMetadata:false }), page = doc.addPage([700,900]);
  page.drawText(paper.title,{x:40,y:770,size:18});
  page.drawText(`https://doi.org/${paper.doi}`,{x:40,y:825,size:9});
  const data = Buffer.from(await doc.save());
  for (const manual of [true,false]) {
    const env = await fixture(context), source = path.join(env.root,'incoming');
    await mkdir(source);
    const handle = await env.prepare({downloadDirectory:source, renameEnabled:true, namingFields:['title']},160);
    if (manual) assert.equal((await handle.collect()).reason,'no-completed-matching-file');
    await writeFile(path.join(manual ? env.target : source,'new.pdf'),data);
    const receipt = manual ? await handle.recheck(env.exec) : await handle.collect();
    assert.equal(receipt.saved,true); assert.equal(receipt.sha256,digest(data));
    assert.equal(receipt.relativePath,`download_reference/${manual ? 'new' : paper.title}.pdf`);
    assert.deepEqual(await readFile(path.join(env.root,receipt.relativePath)),data);
  }
});

test('save diagnostics distinguish missing, incomplete, invalid and unidentified files', async context => {
  const doc=await PDFDocument.create({updateMetadata:false}); doc.addPage();
  const env=await fixture(context), handle=await env.prepare({},90,{inProgressTimeout:100,confirmTimeout:160});
  const file=path.join(env.target,'new.pdf');
  assert.equal((await handle.collect()).reason,'no-completed-matching-file');
  await writeFile(file,'partial'); assert.equal((await handle.recheck(env.exec)).reason,'pdf-incomplete');
  await writeFile(file,'<html>not a PDF</html>'); assert.equal((await handle.recheck(env.exec)).reason,'pdf-invalid');
  await writeFile(file,await doc.save()); assert.equal((await handle.recheck(env.exec)).reason,'paper-identity-missing');
});
test('a separate selected source is copied once to a custom destination without overwriting or renaming the source', async context => {
  const environment = await fixture(context), bytes = await pdf(), source = path.join(environment.root, 'incoming'), destination = path.join(environment.root, 'library', 'methods');
  await mkdir(source); await mkdir(destination, { recursive: true }); await writeFile(path.join(destination, 'original.pdf'), 'existing');
  const handle = await environment.prepare({ downloadDirectory: source, autoDownloadFolder: 'library/methods' }); assert.equal(handle.ready, true);
  await writeFile(path.join(source, 'original.pdf'), bytes); const result = await handle.collect(); assert.equal(result.relativePath, 'library/methods/original (1).pdf'); assert.equal(result.sha256, digest(bytes));
  assert.equal(String(await readFile(path.join(destination, 'original.pdf'))), 'existing'); assert.deepEqual(await readFile(path.join(source, 'original.pdf')), bytes); assert.deepEqual(await readFile(path.join(environment.root, result.relativePath)), bytes);
});
for (const kind of ['old', 'temporary', 'wrong article', 'ambiguous', 'multiple links', 'cancelled policy', 'wrong scoped bytes', 'HTML']) test(`workspace refuses ${kind} as a saved PDF`, async context => {
  const environment = await fixture(context), bytes = await pdf(); await mkdir(environment.target); const file = path.join(environment.target, 'one.pdf');
  if (kind === 'old') await writeFile(file, bytes);
  const handle = await environment.prepare({}, 100); assert.equal(handle.ready, true);
  if (kind !== 'old') await writeFile(file, kind === 'HTML' ? Buffer.from('<html>not a document</html>') : kind === 'wrong article' ? await pdf({title:'A different illustrative article', doi:'10.1234/other'}) : bytes);
  if (kind === 'temporary') await writeFile(file + '.part', bytes);
  if (kind === 'multiple links') await link(file, path.join(environment.root, 'linked.pdf'));
  if (kind === 'ambiguous') await writeFile(path.join(environment.target, 'two.pdf'), bytes);
  if (kind === 'cancelled policy') environment.state.mode = 'read-only';
  if (kind === 'wrong scoped bytes') environment.ctx.fs.readBytes = async () => Buffer.from('not the approved document');
  assert.equal((await handle.collect()).saved, false); assert.ok((await readdir(environment.target)).includes('one.pdf'));
});
test('read-only policy, disabled collection, missing backend and unsafe folders do not start collection', async context => {
  const environment = await fixture(context);
  for (const folder of ['..', '/absolute', 'bad/../dir', 'a//b', '.hidden', 'con.txt', 'C:abcd']) assert.throws(() => validateSettings({autoDownloadFolder: folder}));
  assert.equal((await environment.prepare({ autoDownloadEnabled: false })).ready, false);
  environment.state.mode = 'read-only'; assert.equal((await environment.prepare()).ready, false);
  environment.state.mode = 'workspace-write'; delete environment.ctx.fs.readBytes; assert.equal((await environment.prepare()).ready, false); assert.deepEqual(await readdir(environment.root), []);
});
test('loading inline preferences is non-mutating; saving keeps the nine baseline keys, even for an older client', async context => {
  const { root } = await fixture(context), filePath = path.join(root, 'settings.json');
  const initial = { version: 1, revision: 13, settings: { ...DEFAULT_SETTINGS, browserTarget: 'sidebar', language: 'en-US', autoDownloadEnabled: false, autoDownloadFolder: 'lab/papers', allowSkipBlockedPage: true } };
  const text = JSON.stringify(initial); await writeFile(filePath, text); const store = new SettingsStore({ filePath });
  assert.equal((await store.load()).autoDownloadEnabled, false); assert.equal(String(await readFile(filePath)), text); assert.deepEqual(await readdir(root), ['settings.json']);
  const oldClient = { enabled: true, useDefaultHostnames: true, customHostnames: [], loginUrlScheme: '', proxiedUrlScheme: '' };
  await store.save(oldClient, { revision: 13 }); const base = JSON.parse(await readFile(filePath));
  assert.equal(base.version, 1); assert.equal(base.revision, 14); assert.equal(Object.keys(base.settings).length, 9); assert.equal(base.settings.language, 'en-US');
  const extra = JSON.parse(await readFile(filePath + '.workspace-v1.json')); assert.deepEqual(extra.active, {autoDownloadEnabled: false, autoDownloadFolder: 'lab/papers', allowSkipBlockedPage: true});
  const reloaded = await new SettingsStore({ filePath }).load(); assert.equal(reloaded.autoDownloadFolder, 'lab/papers'); assert.equal(reloaded.allowSkipBlockedPage, true);
});
