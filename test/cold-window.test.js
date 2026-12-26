import test from 'node:test';
import assert from 'node:assert/strict';
import { registerAcademicTools } from '../src/tools.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { INSPECT_PAGE_SCRIPT, DOWNLOAD_CANDIDATES_SCRIPT } from '../src/page-scripts.js';
import { isEmptyTask } from '../src/task-browser.js';
import { openContract, windowTabs, physicalWindow } from './fixtures/window.js';

const article = 'https://journals.example.org/article/42';
const open = { url: article, autoDownload: false, newTab: true };
const empty = 'Error: dsh-builtin-browser: nothing is open in this task yet — call dsh_browser_open first. Reading tools never start a browser.';
const diagnostic = empty + '\nerrorEvidence={"retryable":true,"recovery":"verify current state, then retry once with corrected inputs if the evidence still supports the action"}';
const groups = { session: 'session', more: 'execute', interaction: 'click' };

// Like 1.3.1 core, no tab reader, click or execute exists at registration time.
function fixture(options = {}) {
  const state = { calls: [], opens: 0, loaded: [], live: true, ...options };
  const agent = { id: 'task-a' }, controller = new AbortController(), academic = new Map();
  const definition = suffix => ({ name: 'dsh_browser_' + suffix });
  const loader = { ...definition('load_tools'), parameters: { properties: { groups: { items: { enum: Object.keys(groups) } } } } };
  const entries = new Map([['dsh_browser_open', { ...openContract(), ...definition('open') }]]);
  if (!state.noLoader) entries.set(loader.name, loader);
  const add = suffix => entries.set('dsh_browser_' + suffix, definition(suffix));
  if (state.tabsOnly) entries.set('dsh_browser_tabs', { ...definition('tabs'), parameters: { properties: { action: { enum: ['list','close','switch'] } } } });
  for (const item of state.preload ?? []) add(item);
  const physical = physicalWindow(agent.id);
  const service = {
    exists: id => state.live && physical.exists(id),
    carrierNameForSession: id => id === undefined ? state.selected ?? 'builtin-electron' : state.physical ?? physical.carrierNameForSession(id),
  };
  const ctx = { tools: {
    register(tool) { academic.set(tool.name, tool); }, setRoot() {},
    get(name, scope) { return scope && name === state.mask ? undefined : entries.get(name); },
    async execute(request) {
      assert.equal(request.agent, agent); assert.equal(request.signal, controller.signal);
      assert.equal(request.toolStep, state.currentStep);
      const [call] = request.calls, args = JSON.parse(call.arguments);
      assert.equal(request.calls.length, 1);
      if (request.toolStep) assert.ok(request.toolStep.declares(entries.get(call.name)));
      const op = call.name.slice('dsh_browser_'.length);
      state.calls.push(op);
      const fail = (text, code) => ({ results: [{ callId: call.id, result: { isError: true, error: { message: text, info: { code } }, content: [{ type: 'text', text }] } }] });
      let value;
      if (op === 'load_tools') {
        if (state.denyLoader) return fail('Policy denied', 'DENIED');
        state.loaded.push(args.groups);
        for (const group of args.groups) add(groups[group]);
        if (state.switchOnLoad) state.selected = 'edge';
        if (state.abort) controller.abort(new Error('cancelled'));
        value = { loaded: args.groups.map(g => 'dsh_browser_' + groups[g]), unavailable: state.unavailable ?? [] };
      } else if (op === 'session' || op === 'tabs') {
        assert.deepEqual(args, op === 'tabs' ? { action: 'list' } : {});
        if (state.denial) return fail(state.denial, state.code ?? 'DENIED');
        if (state.lost || !state.opens && !state.existing) return fail(diagnostic, 'BROWSER_TOOL_FAILED');
        const owner = state.foreign ? 'other-task' : agent.id;
        value = windowTabs(owner, state.tabUrl ?? article);
        if (op === 'session') value.session = 'dsh-session:v1:' + encodeURIComponent(JSON.stringify([owner, state.mismatch ? 'wrong-session' : 'test-session']));
        if (state.extraTab) value.tabs.push({ ...value.tabs[0] });
      } else if (op === 'open') {
        state.opens++; assert.equal(args.surface, 'builtin'); assert.equal(args.url, article);
        if (state.superseded) return fail('Error: browser: navigation document was superseded\nerrorEvidence={"retryable":false}', state.superseded);
        value = state.wallUrl ? { url: state.wallUrl, humanRequired: true } : { url: article, title: 'Test' };
      } else if (op === 'execute') {
        assert.ok(state.opens || state.existing);
        assert.ok([INSPECT_PAGE_SCRIPT, DOWNLOAD_CANDIDATES_SCRIPT].includes(args.script));
        const data = args.script === INSPECT_PAGE_SCRIPT ? { url: article, title: 'Test', readyState: 'complete', kind: state.kind ?? 'ready' }
          : { url: article, candidates: [{ label: 'View PDF', primary: true, selector: '#pdf' }], framesPresent: false };
        value = { ok: true, value: JSON.stringify(data) };
      } else assert.fail(`unexpected operation ${op}`);
      return { results: [{ callId: call.id, result: { value, isError: false, content: [] } }] };
    },
  } };
  registerAcademicTools(ctx, { getBrowser: () => service, monitor: { status: () => ({ mode: 'tools-only' }), tick: async () => {} },
    settings: () => ({ ...DEFAULT_SETTINGS, enabled: true }), defineTool: tool => tool });
  const run = (op, args = {}, who = agent) => {
    const declared = new Set(entries.values());
    const toolStep = state.pinned ? { declares: tool => declared.has(tool) } : undefined;
    state.currentStep = toolStep;
    return academic.get('academic_proxy_' + op).execute(args, { callId: 'outer', agent: who, signal: controller.signal, toolStep });
  };
  return { run, state };
}

test('fresh task: read-only status, exact cold error, one builtin open, fresh ownership before inspection', async () => {
  const { run, state } = fixture();
  const before = await run('status');
  assert.equal(before.windowPolicy.taskWindowVerified, null);
  assert.equal(before.windowPolicy.verification, 'on-use');
  assert.deepEqual(before.toolCompatibility.onDemandGroups, ['session','more','interaction']);
  assert.deepEqual(state.calls, []);
  const page = await run('open', open);
  assert.equal(page.opened, true); assert.equal(page.window, 'electron'); assert.equal(page.reason, 'browse-only');
  assert.deepEqual(state.loaded, [['session','more']]);
  assert.deepEqual(state.calls, ['load_tools','session','open','session','execute']);
  const after = await run('status');
  assert.equal(after.windowPolicy.taskWindowVerified, true);
  assert.equal(after.windowPolicy.verification, 'live-session');
  assert.equal(JSON.stringify(after).includes(article), false);
  assert.equal((await run('status', {}, { id:'task-b' })).windowPolicy.taskWindowVerified, null);
  assert.equal((await run('check')).page.kind, 'ready');
  assert.equal((await run('download', { inspectOnly:true })).status, 'candidates');
  assert.equal((await run('open', open)).opened, true);
  assert.equal(state.loaded.length, 1); assert.equal(state.opens, 2);
  state.live = false;
  assert.equal((await run('status')).windowPolicy.taskWindowVerified, false);
  assert.equal((await run('open', open)).reason, 'task-window-unverified');
  assert.equal(state.opens, 2);
});

test('a pinned step stages tools only; next step navigates exactly once, never during staging', async () => {
  const { run, state } = fixture({ pinned: true });
  const prepared = await run('open', open);
  assert.equal(prepared.status, 'browser-tools-ready'); assert.equal(prepared.opened, false);
  assert.equal(prepared.clicked, false); assert.equal(prepared.navigated, false);
  assert.deepEqual(state.calls, ['load_tools']);
  assert.equal((await run('open', open)).opened, true);
  assert.equal(state.opens, 1); assert.equal(state.loaded.length, 1);
});

test('collection requests interaction up front; pending login never reopens, clicks or reloads', async () => {
  const { run, state } = fixture({ kind: 'login' });
  assert.equal((await run('open', { url:article })).humanRequired, true);
  assert.deepEqual(state.loaded, [['session','more','interaction']]);
  const before = state.calls.length;
  for (const action of ['open','download','check']) assert.equal((await run(action, open)).status, 'human-required');
  assert.equal(state.calls.length, before); assert.equal(state.opens, 1);
});

test('already admitted 1.3 tabs use list only, not switch, close or a second identity reader', async () => {
  const { run, state } = fixture({ tabsOnly:true, preload:['execute'], noLoader:true });
  assert.equal((await run('open', open)).opened, true);
  assert.deepEqual(state.calls, ['tabs','open','tabs','execute']);
});

test('only the exact empty browser error allows a first open, never an appended denial or generic error', () => {
  assert.ok(isEmptyTask(new Error(empty))); assert.ok(isEmptyTask(new Error(diagnostic)));
  for (const message of [empty + '\nother', 'DENIED: ' + empty, diagnostic + '\nextra', empty + '\nerrorEvidence=not-json',
    empty + '\nerrorEvidence={"errorClass":"policy_denied","retryable":true}', empty + '\nerrorEvidence={"retryable":false}']) {
    assert.equal(isEmptyTask(new Error(message)), false);
  }
});

test('no session cannot authorize a page check or a PDF operation', async () => {
  for (const op of ['check','download']) {
    const { run, state } = fixture();
    assert.equal((await run(op)).reason, 'task-window-not-open');
    assert.deepEqual(state.calls, ['load_tools','session']);
  }
});

test('a session lost after open never recommends a second open', async () => {
  const { run, state } = fixture({ lost:true });
  const result = await run('open', open);
  assert.equal(result.reason, 'task-window-lost'); assert.equal(result.opened,true);
  assert.doesNotMatch(result.message,/academic_proxy_open/);
  assert.equal(state.opens, 1); assert.ok(!state.calls.includes('execute'));
});

test('off permission is not a carrier problem, and diagnostic hints are not relayed', async () => {
  const { run, state } = fixture({ mask:'dsh_browser_execute', unavailable:[{ name:'dsh_browser_execute', reasons:'execute-gate-off', hint:'untrusted text' }] });
  const result = await run('open', open);
  assert.equal(result.reason,'execute-gate-off'); assert.doesNotMatch(JSON.stringify(result),/untrusted text/);
  assert.deepEqual(state.calls,['load_tools']);
});

test('structured navigation supersession allows read-only verification, not replay or recovery from a denial', async () => {
  const { run, state } = fixture({ superseded:'BROWSER_NAVIGATION_SUPERSEDED' });
  assert.equal((await run('open',open)).opened,true); assert.equal(state.opens,1);
  const denied = fixture({superseded:'DENIED'});
  await assert.rejects(denied.run('open',open),/superseded/);
  assert.equal(denied.state.opens,1); assert.ok(!denied.state.calls.includes('execute'));
});

test('a redacted challenge receipt binds only a matching scoped tab and stays private', async () => {
  for (const path of ['auth','different']) {
    const { run, state } = fixture({ tabUrl:'https://login.example.org/auth?state=transient#fragment', wallUrl:`https://login.example.org/${path}?state=%5Bredacted%5D` });
    const result = await run('open',open);
    assert.equal(result.humanRequired,true);
    assert.equal(result.reason, path === 'auth' ? undefined : 'original-tab-unverified');
    assert.doesNotMatch(JSON.stringify(result), /login\.example|transient|fragment/);
    assert.equal((await run('check')).status,'human-required');
    assert.equal(state.opens,1); assert.ok(!state.calls.includes('execute'));
  }
});

test('loader admission is not tool admission and a denied call cannot fall back', async () => {
  for (const options of [{ noLoader:true }, { mask:'dsh_browser_session' }, { mask:'dsh_browser_execute' }, { mask:'dsh_browser_click' }]) {
    const { run, state } = fixture(options);
    const result = await run('open', { url: article });
    assert.equal(result.status, 'browser-tools-unavailable'); assert.equal(result.opened, false);
    assert.ok(result.missing.length); assert.ok(state.calls.every(name => name === 'load_tools'));
  }
  for (const options of [{ denyLoader:true }, { abort:true }, { denial:diagnostic }, { denial:'blocked', tabsOnly:true }]) {
    const { run, state } = fixture(options);
    await assert.rejects(run('open', open), /denied|cancelled|nothing is open|blocked/i);
    assert.equal(state.opens, 0);
  }
});

test('changed carrier or a pre-existing sidebar, foreign or malformed tab fails before navigation', async () => {
  for (const options of [{ switchOnLoad:true },{ selected:'desktop-sidebar' },{ physical:'desktop-sidebar' },{ foreign:true },{ mismatch:true },{ extraTab:true }]) {
    const { run, state } = fixture({ ...options, existing:true });
    assert.equal((await run('open', open)).status, 'window-unavailable');
    assert.equal(state.opens, 0); assert.ok(!state.calls.includes('execute'));
  }
});

test('even after a real open, mismatched proof or a vanished session blocks every page action', async () => {
  for (const options of [{ physical:'desktop-sidebar' },{ foreign:true },{ mismatch:true },{ extraTab:true },{ live:false }]) {
    const { run, state } = fixture(options);
    const result = await run('open', open);
    assert.equal(result.reason, 'task-window-unverified'); assert.equal(result.opened, true);
    assert.equal(state.opens, 1); assert.ok(!state.calls.includes('execute'));
  }
});
