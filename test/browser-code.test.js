import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { codeArguments, readCodeReceipt, BrowserCodeFailure } from '../src/browser-code.js';
import { registerAcademicTools } from '../src/tools.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { INSPECT_PAGE_SCRIPT, DOWNLOAD_CANDIDATES_SCRIPT } from '../src/page-scripts.js';
import { openContract, physicalWindow, windowTabs } from './fixtures/window.js';

const url = 'https://www.nature.com/articles/example-paper';
const title = 'A sample article for testing browser tools';
const empty = 'dsh-builtin-browser: nothing is open in this task yet — call dsh_browser_open first. Reading tools never start a browser.';
const challenge = 'the page is blocked by human-verification; inspect or request takeover instead of continuing automation';
const control = { label: 'Download PDF', primary: true, selector: '#paper', score: 7, frame: null };

// Exercise the exact emitted expression. The browser catalog, not the cell,
// records the operation and its success/failure in the host-side trace.
async function cell(code, action) {
  const trace = [];
  const tools = new Proxy({}, { get: (_, tool) => async args => {
    const entry = { tool, status: 'ok' };
    trace.push(entry);
    try { return await action(tool.slice('dsh_browser_'.length), JSON.parse(JSON.stringify(args))); }
    catch (error) {
      Object.assign(entry, { status: 'error', error: error.message });
      throw Object.assign(error, { name: 'ToolCallError' });
    }
  } });
  const output = await vm.runInNewContext(`(async () => ${code})()`, { tools }, { timeout: 1500 });
  return { ok: true, output: JSON.stringify(output), calls: trace.length, trace, images: [] };
}

function fixture(options = {}) {
  const state = { opens: 0, clicks: 0, collected: 0, actions: [], ...options };
  const agent = { id: 'task-a' }, signal = new AbortController().signal, toolSet = {};
  const entries = new Map(), academic = new Map();
  function define(suffix, properties) {
    const name = 'dsh_browser_' + suffix;
    entries.set(name, { name, parameters: { properties } });
  }
  define('open', openContract().parameters.properties);
  define('code', { code: { type: 'string' } });
  if (state.ptc) define('tabs', { action: { enum: ['list', 'close'] } });
  if (state.mask) define(state.mask, {});
  const step = { declares: tool => tool.name !== state.frozen && entries.get(tool.name) === tool };
  const service = physicalWindow(agent.id);
  const action = (op, args) => {
    state.actions.push(op);
    if (op === 'session' || op === 'tabs') {
      assert.deepEqual(args, op === 'tabs' ? { action: 'list' } : {});
      if (!state.opens && !state.existing) throw Object.assign(new Error(state.error ?? empty + '\nerrorEvidence={"retryable":true}'), { code: state.code ?? 'BROWSER_TOOL_FAILED' });
      const owner = state.foreign ? 'other-task' : agent.id;
      const list = windowTabs(owner, url, 'test-session', state.changed ? 'next' : 'original');
      list.session = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([owner, state.mismatch ? 'other' : 'test-session']));
      list.tabs.push({ active: false, id: 'unrelated', url: 'https://example.org/unrelated' });
      return list;
    }
    if (op === 'open') {
      assert.equal(args.surface, 'builtin'); assert.equal(args.url, url);
      state.opens++; return { url };
    }
    if (op === 'click') {
      state.clicks++; assert.deepEqual(args.target, { by: 'css', value: control.selector });
      if (state.wallOnClick) throw new Error(challenge);
      return { clicked: true };
    }
    assert.equal(op, 'execute');
    if (state.denied) throw new Error('denied: private diagnostic');
    let data;
    if (args.script === INSPECT_PAGE_SCRIPT) data = { url, kind: state.kind ?? 'ready', title, readyState: 'complete' };
    else if (args.script === DOWNLOAD_CANDIDATES_SCRIPT) {
      if (state.changeAfterScan) state.changed = true;
      data = { url, candidates: [control], framesPresent: false, truncated: false };
    } else if (args.script.includes('extractPaperMetadata')) data = { title, pageUrl: url, articleEvidence: true, doi: '10.1234/example' };
    else assert.fail('unexpected page script');
    return { ok: true, value: JSON.stringify(data) };
  };
  const ctx = { tools: {
    register(tool) { academic.set(tool.name, tool); }, setRoot() {},
    get(name, scope, set) { return set && name === 'dsh_browser_' + state.mask ? undefined : entries.get(name); },
    async execute(request) {
      assert.equal(request.agent, agent); assert.equal(request.signal, signal);
      assert.equal(request.toolStep, step); assert.equal(request.toolSet, toolSet);
      assert.equal(request.calls.length, 1);
      const [call] = request.calls, args = JSON.parse(call.arguments);
      assert.ok(step.declares(entries.get(call.name)));
      const value = call.name === 'dsh_browser_code' ? await cell(args.code, action) : action(call.name.slice(12), args);
      if (state.timeout && value.trace?.[0]?.tool === 'dsh_browser_click') value.output += '\n[cell is still running]';
      return { results: [{ callId: call.id, result: { value, isError: false, content: [] } }] };
    },
  } };
  registerAcademicTools(ctx, { getBrowser: () => service, settings: () => DEFAULT_SETTINGS, defineTool: tool => tool,
    getDependency: async () => state.dependency ?? { installed: true, version: '2.0.0', compatible: true },
    monitor: { tick: async () => {}, status: () => ({ mode: 'tools-only' }) },
    prepareSave: async () => ({ ready: true, async collect() {
      state.collected++;
      return { saved: true, status: 'saved', relativePath: 'download_reference/example.pdf', bytes: 512, sha256: '1'.repeat(64) };
    } }),
  });
  const run = (name, args = {}) => academic.get('academic_proxy_' + name).execute(args, { callId: 'outer', agent, signal, toolSet, toolStep: step });
  return { run, state };
}

test('dual: no warm-up, one direct open, verified read-only page and controls', async () => {
  const { run, state } = fixture();
  const before = await run('status');
  assert.equal(before.browserDependency.state, 'supported');
  assert.equal(before.browserNotice, undefined);
  assert.equal(before.toolCompatibility.transport, 'dual');
  assert.deepEqual(before.toolCompatibility.viaCode, ['session', 'execute', 'click']);
  assert.equal(before.windowPolicy.verification, 'on-use'); assert.deepEqual(state.actions, []);
  const emptyTab = await run('check');
  assert.equal(emptyTab.reason, 'task-window-not-open');
  assert.equal(emptyTab.browserNotice, undefined);
  assert.equal((await run('open', { url, autoDownload: false })).reason, 'browse-only');
  assert.deepEqual(state.actions, ['session', 'session', 'open', 'session', 'execute']);
  assert.equal((await run('status')).windowPolicy.verification, 'live-session');
  assert.equal((await run('check')).page.title, title);
  assert.deepEqual((await run('download', { inspectOnly: true })).candidates, [control]);
  assert.equal(state.opens, 1); assert.equal(state.clicks, 0);
});

test('dual PTC: use the admitted read-only tabs entry instead of a session cell', async () => {
  const { run, state } = fixture({ ptc: true, existing: true });
  assert.equal((await run('check')).page.title, title);
  assert.deepEqual(state.actions, ['tabs', 'execute']);
});

test('dual: freeze or mask stops before dispatch, with no fallback to code', async () => {
  for (const mask of ['session', 'execute', 'click', 'tabs', 'load_tools', 'code']) {
    const { run, state } = fixture({ mask });
    const unavailable = await run('open', { url });
    assert.equal(unavailable.status, 'browser-tools-unavailable');
    assert.match(unavailable.browserNotice, /v2\.0\.0.*任务权限/);
    assert.deepEqual(state.actions, []);
  }
  const { run, state } = fixture({ frozen: 'dsh_browser_code' });
  assert.equal((await run('open', { url })).status, 'browser-tools-ready');
  assert.deepEqual(state.actions, []);
});

test('dual: foreign session, inconsistent handle and changed tab never authorize a click', async () => {
  for (const options of [{ foreign: true }, { mismatch: true }, { changeAfterScan: true }]) {
    const { run, state } = fixture({ existing: true, ...options });
    assert.equal((await run('download')).saved, false); assert.equal(state.clicks, 0);
  }
});

test('dual: denied or malformed diagnostics do not leak, navigate or retry', async () => {
  for (const options of [{ code: 'DENIED', error: empty }, { error: 'private diagnostic' }, { error: empty + '\ninvalid' }, { existing: true, denied: true }]) {
    const { run, state } = fixture(options);
    const result = await run(options.denied ? 'check' : 'open', { url });
    assert.equal(result.status, 'browser-operation-unverified');
    assert.match(result.browserNotice, /v2\.0\.0.*版本在支持范围内/);
    assert.doesNotMatch(JSON.stringify(result), /private diagnostic/);
    assert.equal(state.opens, 0); assert.equal(state.clicks, 0);
  }
});

test('dual: a verified file, not a click, completes collection exactly once', async () => {
  const { run, state } = fixture();
  assert.equal((await run('open', { url })).saved, true);
  assert.equal((await run('download')).reason, 'already-attempted');
  assert.equal(state.clicks, 1); assert.equal(state.collected, 1);
});

test('dual: stop on a late challenge or uncertain click and block later actions', async () => {
  for (const options of [{ wallOnClick: true }, { timeout: true }, { kind: 'login' }]) {
    const { run, state } = fixture(options);
    const result = await run('open', { url });
    assert.equal(result.humanRequired, true); assert.equal(result.saved, false);
    assert.equal(result.status, options.timeout ? 'awaiting-manual-save' : 'human-required');
    const count = state.actions.length;
    state.dependency = { installed: true, version: '1.0.0', compatible: false };
    const held = await run('download');
    assert.equal(held.humanRequired, true);
    assert.equal(held.status, result.status);
    assert.equal(state.actions.length, count); assert.equal(state.collected, 0);
    assert.equal(state.clicks, options.kind ? 0 : 1);
  }
});

test('dual: discard other tabs and keep selector and script text as data', async () => {
  const sample = 'a[title="x"]\n` ${notABinding} \\';
  for (const [op, args] of [['session', {}], ['execute', { script: sample }], ['click', { target: { by: 'css', value: sample } }]]) {
    const result = await cell(codeArguments(op, args).code, (actual, input) => {
      assert.equal(actual, op); assert.deepEqual(input, args);
      if (op === 'session') return { session: 's', tabs: [{ active: false, url: 'not-shared' }, { active: true, id: 't', url }] };
      return op === 'click' ? { clicked: true } : { ok: true, value: 'example' };
    });
    assert.doesNotMatch(result.output, /not-shared/); assert.ok(readCodeReceipt(op, result));
  }
  assert.throws(() => codeArguments('open', { url }));
});

test('dual: reject extra, interrupted, mismatched, truncated or mixed cell results', () => {
  const entry = { tool: 'dsh_browser_click', status: 'ok' };
  const result = { ok: true, output: '{"clicked":true}', trace: [entry], calls: 1 };
  for (const change of [{ ok: false }, { calls: 0 }, { trace: [entry, entry] }, { trace: [{ ...entry, status: 'interrupted' }] },
    { trace: [{ ...entry, tool: 'dsh_browser_execute' }] }, { output: 'null' }, { output: '{"clicked":"true"}' },
    { output: result.output + '\n[output truncated]' }, { output: result.output + ' '.repeat(12000) }]) {
    assert.throws(() => readCodeReceipt('click', { ...result, ...change }), BrowserCodeFailure);
  }
});
