import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutoCollector } from '../src/auto-collect.js';

const page = { kind: 'ready', url: 'https://publisher.example/article', readyState: 'complete' };
const identity = { prefix: 'academic-native', sessionId: 'session-one', tabId: 'tab-one', url: page.url };
const metadata = { pageUrl: page.url, doi: '10.9999/synthetic', title: 'A synthetic article for collection', articleEvidence: true };
const choice = { selector: '#main', label: 'Download Article PDF', primaryArticlePdf: true, automatic: true };
const found = { url: page.url, truncated: false, ambiguous: false, automaticSelector: '#main', candidates: [choice] };

function fixture(overrides = {}) {
  const trace = [], config = { enabled: true, autoDownloadEnabled: true };
  const exec = { agent: { id: 'synthetic-task' }, signal: new AbortController().signal };
  const rules = { originalHostname: () => 'publisher.example', decide: () => ({ action: 'skip' }) };
  const handle = { ready: true, stagingDirectory: 'synthetic-private-staging', async admit() { return true; }, async cleanup() { trace.push('cleanup'); return true; }, cancel() { trace.push('cancel'); }, async collect() { trace.push('receipt'); return { status: 'saved', saved: true, identityVerified: true, bytes: 512, sha256: 'a'.repeat(64), relativePath: 'download_reference/document.pdf' }; } };
  const transfer = { async arm() { trace.push('arm'); return true; }, async completed() { trace.push('native-done'); return true; }, async cancel() { trace.push('stop'); return true; } };
  const deps = { ctx: {}, settings: () => config, monitor: {}, gate: { pending: () => null, block: async () => ({ status: 'human-required', humanRequired: true }) },
    identify: async () => identity, inspect: async () => page,
    readArticle: async () => metadata, listControls: async () => found,
    prepareSave: async (_ctx, _exec, _config, _metadata, options) => { assert.equal(options.managedElectron, true); trace.push('prepare'); return handle; }, prepareTransfer: async () => transfer, click: async () => { trace.push('click'); return { clicked: true }; }, ...overrides };
  const collect = createAutoCollector(deps);
  return { config, trace, handle, transfer, exec, deps, run: (current = page, doi = '') => collect(exec, current, rules, doi) };
}

test('auto click is one-shot per task/article and requires a separate receipt', async () => {
  const setup = fixture();
  assert.equal((await setup.run()).saved, true);
  assert.deepEqual(setup.trace, ['prepare', 'arm', 'click', 'native-done', 'receipt', 'stop', 'cancel', 'cleanup']);
  assert.equal((await setup.run()).reason, 'already-attempted-no-replay');
  const preview = fixture();
  preview.handle.collect = async () => ({ status: 'expired', saved: false });
  const result = await preview.run();
  assert.equal(result.clicked, true);
  assert.equal(result.saved, false);
  assert.equal((await preview.run()).reason, 'already-attempted-no-replay');
});

test('off, insufficient evidence, ambiguous/frame/truncated controls and unknown workspace never click', async () => {
  const disabled = fixture(); disabled.config.autoDownloadEnabled = false;
  assert.equal((await disabled.run()).status, 'disabled');
  const mismatched = fixture(); assert.equal((await mismatched.run(page, '10.9999/different')).reason, 'article-identity-not-confirmed');
  for (const variant of [{ ambiguous: true }, { truncated: true }, { automaticSelector: null }, { candidates: [{ ...choice, frame: 'nested' }] }, { candidates: [choice, { ...choice, selector: '#other' }] }]) {
    const setup = fixture({ listControls: async () => ({ ...found, ...variant }) });
    assert.equal((await setup.run()).reason, 'no-unique-primary-pdf');
    assert.deepEqual(setup.trace, []);
  }
  const denied = fixture({ prepareSave: async () => ({ ready: false, receipt: { status: 'policy-denied' } }) });
  assert.equal((await denied.run()).receipt.status, 'policy-denied');
  assert.deepEqual(denied.trace, []);
});

test('late challenge or same-URL tab change blocks the prepared click', async () => {
  let invocations = 0;
  const challenge = fixture({ inspect: async () => ++invocations === 2 ? { ...page, kind: 'challenge' } : page });
  assert.equal((await challenge.run()).humanRequired, true);
  assert.deepEqual(challenge.trace, ['prepare', 'cancel', 'cleanup']);
  let identities = 0;
  const swapped = fixture({ identify: async () => ++identities === 2 ? { ...identity, tabId: 'other-tab' } : identity });
  assert.equal((await swapped.run()).reason, 'control-or-tab-changed');
  assert.deepEqual(swapped.trace, ['prepare', 'cancel', 'cleanup']);
});

test('a wall reached by the real PDF click stops without collecting or replaying', async () => {
  let inspections = 0;
  const setup = fixture({ inspect: async () => ++inspections === 3 ? { ...page, kind: 'challenge' } : page });
  assert.equal((await setup.run()).humanRequired, true);
  assert.deepEqual(setup.trace, ['prepare', 'arm', 'click', 'stop', 'cancel', 'cleanup']);
  assert.equal((await setup.run()).reason, 'already-attempted-no-replay');
});

test('native completion, workspace admission and byte evidence are independently necessary', async () => {
  const refused = fixture(); refused.handle.admit = async () => false;
  assert.equal((await refused.run()).saved, false); assert.equal(refused.trace.includes('click'), false);
  const viewer = fixture(); viewer.transfer.completed = async () => false;
  assert.equal((await viewer.run()).reason, 'native-download-not-confirmed'); assert.equal(viewer.trace.includes('receipt'), false);
  const noProof = fixture(); noProof.handle.collect = async () => ({ status: 'saved', saved: true });
  const result = await noProof.run(); assert.equal(result.saved, false); assert.equal(result.receipt.nativeDownloadConfirmed, true); assert.equal(result.receipt.saved, false);
});

test('an unconfirmed writer stop never removes its private namespace', async () => {
  const setup = fixture(); setup.transfer.cancel = async () => { throw Error('unconfirmed'); };
  const result = await setup.run(); assert.equal(result.cleanupRequired, true); assert.equal(setup.trace.includes('cleanup'), false);
});
